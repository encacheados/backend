# TRACE backend

Backend NestJS del LMS. Por ahora es el walking skeleton: expone `GET /api/hello` y `GET /api/health`. El destino de producción es Cloud Run (GCP).

## Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| [Node.js](https://nodejs.org/) | 22 (la misma de la imagen Docker) | Correr el backend y el CLI de Prisma |
| [Docker](https://docs.docker.com/get-docker/) | 24 o superior | Levantar PostgreSQL local y construir la imagen |
| [Docker Compose](https://docs.docker.com/compose/install/) | v2 (`docker compose`, sin guion) | Orquestar el contenedor de la base de datos |

Para verificar que están instalados:

```bash
node --version
docker --version
docker compose version
```

> En Linux, si `docker` pide `sudo`, agrega tu usuario al grupo `docker` (`sudo usermod -aG docker $USER`) y vuelve a iniciar sesión.

## Correr local

```bash
npm install        # instala dependencias y genera package-lock.json: súbanlo al repo
cp .env.example .env
npm run db:up      # levanta PostgreSQL en Docker
npm run db:migrate # aplica las migraciones y genera el cliente de Prisma
SEED_ADMIN_PASSWORD='demo12345' SEED_USER_PASSWORD='demo12345' npm run db:seed   # datos demo
npm run start:dev  # http://localhost:8080/api/hello
npm test
```

## Tests

Hay tests unitarios, de integración y e2e. Los comandos y cómo agregar uno nuevo están en [test/README.md](test/README.md).
Cada paso de la base de datos se explica en la sección siguiente.

## Multi-tenant (workspaces)

El tenant es el **workspace**. Un usuario puede ser miembro de varios, y cada request trabaja sobre uno solo, que se indica con el header `X-Workspace-Id`. El contrato de la API para quienes la consumen está en [API.md](API.md).

Ninguna ruta lleva el id del workspace en la URL: el header es la única forma de indicarlo. Las rutas nuevas deben seguir esta convención y obtener el id con `@CurrentWorkspace()`.

Cada request pasa por estas piezas, en orden:

| Pieza | Qué hace |
|---|---|
| `TenantMiddleware` | Lee `X-Workspace-Id` y abre el contexto del request |
| `JwtAuthGuard` | Identifica al usuario |
| `TenantGuard` | Comprueba que el usuario sea miembro activo y fija el workspace y su rol |
| `TenantPrisma` | Agrega `workspaceId` a las queries de las tablas con tenant |

Están en [`src/common/tenant/`](src/common/tenant/) y [`src/prisma/tenant-prisma.ts`](src/prisma/tenant-prisma.ts).

**Servicio con datos de un workspace.** Inyecten el cliente con filtro. No hace falta poner `workspaceId` en el `where` ni en el `data`:

```ts
@Injectable()
export class TeamsService {
  constructor(@InjectTenantPrisma() private readonly prisma: TenantPrismaClient) {}

  list() {
    return this.prisma.team.findMany(); // solo los equipos del workspace del request
  }
}
```

**Decoradores:**

| Decorador | Uso |
|---|---|
| `@CurrentWorkspace()` | Parámetro del controller con el id del workspace ya validado |
| `@SkipTenant()` | Ruta con login pero sin workspace, como `/api/me/workspaces` |
| `@Public()` | Ruta sin login. Tampoco pide workspace |
| `@UseGuards(WorkspaceAdminGuard)` | Además de ser miembro, exige rol `admin` |

**Cliente sin filtro.** `PrismaService` no filtra. Úsenlo solo cuando la consulta cruza workspaces a propósito, como la revisión de membresía de `TenantGuard` o el listado de `/api/me/workspaces`.

**Tablas filtradas:** `UserWorkspace`, `Team`, `TeamUser`, `AuditEvent`, `Course` y `CourseAssignment`, que son las que tienen `workspace_id` propio. Si agregan una tabla con `workspace_id`, súmenla a `TENANT_MODELS` en [`tenant-prisma.ts`](src/prisma/tenant-prisma.ts).

**Lo que el filtro no cubre:**

- **`include` y escrituras anidadas.** `user.findUnique({ include: { memberships: true } })` trae las membresías de todos los workspaces. Filtren a mano esos casos.
- **`$queryRaw` y `$executeRaw`.** Agreguen `workspace_id` a mano en el SQL.
- **Tablas que llegan al workspace a través de otra** (`CourseVersion`, `Module`, `Resource`, `Question`, etc.). Filtren por la relación, por ejemplo `where: { course: { workspaceId } }`.
- **Queries fuera del request.** Prisma ejecuta la query recién en el `await`. Si se arma dentro del request y se ejecuta después (en un job, un `setTimeout`, etc.), falla porque ya no hay workspace en el contexto.
- **Workspace distinto en los datos.** Si una escritura trae un `workspaceId` distinto al del request, responde `403`.

## Base de datos local (PostgreSQL + Prisma)

El ORM es [Prisma 7](https://www.prisma.io/docs). Estos son los archivos involucrados:

| Archivo | Qué contiene |
|---|---|
| `prisma/schema.prisma` | Modelos, enums y relaciones: la fuente de verdad del esquema |
| `prisma/migrations/` | Historial de migraciones SQL. **Se commitea**, porque es lo que se aplica en producción |
| `prisma.config.ts` | Configuración del CLI de Prisma, incluida la URL de conexión (`DIRECT_URL`) |
| `docker-compose.yaml` | Contenedor `db` con PostgreSQL 17, la misma versión mayor que en producción |
| `src/generated/prisma/` | Cliente y tipos generados por Prisma. **No se commitea**: se regenera con `npm run db:generate` |

### 1. Configurar las variables de entorno

El `.env` va en la **raíz del repo**, no dentro de `src/`:

```bash
cp .env.example .env
```

El valor por defecto apunta al contenedor de Docker Compose:

```
DATABASE_URL="postgresql://trace:trace@localhost:5432/trace?schema=public"
DIRECT_URL="postgresql://trace:trace@localhost:5432/trace?schema=public"
```

### 2. Levantar PostgreSQL

```bash
npm run db:up          # equivale a: docker compose up -d db
docker compose ps      # el servicio db debe aparecer "running"
```

Los datos quedan en el volumen `pgdata`, así que se mantienen aunque reinicies el contenedor.

> Si el puerto 5432 ya está ocupado, por ejemplo por un Postgres instalado en tu máquina, detén ese servicio o cambia el puerto publicado en `docker-compose.yaml` (`"5433:5432"`) y también en `DATABASE_URL` y `DIRECT_URL`.

### 3. Aplicar las migraciones

```bash
npm run db:migrate     # equivale a: prisma migrate dev
```

Esto aplica todas las migraciones de `prisma/migrations/` sobre la base local y regenera el cliente en `src/generated/prisma/`.

Para comprobar que se aplicaron:

```bash
npx prisma migrate status
docker compose exec db psql -U trace -d trace -c '\dt'   # lista las tablas
```

### 4. Modificar el esquema (crear una migración nueva)

1. Edita `prisma/schema.prisma`.
2. Crea y aplica la migración con un nombre descriptivo:

   ```bash
   npx prisma migrate dev --name agrega_cursos
   ```

3. Revisa el SQL generado en `prisma/migrations/<fecha>_agrega_cursos/migration.sql` y commitéalo junto con el cambio al esquema.

Algunas cosas no se pueden expresar en `schema.prisma`, como los `CHECK` constraints. Para esos casos, crea la migración **sin aplicarla**, agrega el SQL a mano y luego aplícala:

```bash
npx prisma migrate dev --name mi_cambio --create-only
# editar prisma/migrations/<fecha>_mi_cambio/migration.sql
npm run db:migrate
```

La migración `add_check_constraints_for_user_and_relations` es un ejemplo de este caso.

> **Nunca edites una migración que ya está en `main`.** Si necesitas corregir algo, crea una migración nueva.

### 5. Probar la creación de datos

Las claves foráneas son `ON DELETE RESTRICT` y varias son compuestas, así que los registros deben crearse en este orden:

```
Organization → Workspace → User → UserWorkspace (membresía) → Team → TeamUser
                                                            ├─→ AuditEvent
Course → CourseVersion → TeamCourse (equipo + versión, con su plazo)
                       └─→ CourseAssignment (seguimiento de cada persona)
```

- Un `Team` pertenece a un `Workspace`.
- Un `TeamUser` exige que el usuario sea miembro (`UserWorkspace`) del **mismo** workspace del equipo.
- Un `AuditEvent` exige que su autor sea miembro del workspace donde ocurre.
- Un `TeamCourse` registra que un equipo tiene una versión de un curso y su plazo (`dueAt`). La versión debe ser de un curso del mismo workspace del equipo.
- Un `CourseAssignment` es el seguimiento individual (estado, avance, intentos). Hay uno por persona y curso, aunque la persona esté en varios equipos que lo tienen.
- Un colaborador accede a un curso mientras sea miembro activo (`leftAt` vacío) de algún equipo con su `TeamCourse` y tenga su `CourseAssignment`. Salir de un equipo no borra el seguimiento: al volver, lo recupera.
- El estado de cada asignación (`active`, `overdue_read_only`, `revoked`) y los contadores de métricas salen de `src/assignments/assignment-state.ts`. Úsalo en vez de repetir la regla; la tabla está en [API.md](API.md#modelos-compartidos).
- Una asignación se completa solo con `CourseCompletionService.tryComplete(tx, assignmentId)` (`src/progress/course-completion.service.ts`, exportado por `ProgressModule`). Llámalo dentro de la transacción que cambia el avance, con el `tx` de `tenantPrisma.$transaction`, después de completar un módulo o de guardar un intento aprobado. No revisa el acceso (quien llama ya lo hizo), no hace nada si la asignación ya estaba completada y devuelve `true` si queda completada. La regla está en [API.md](API.md#avance-del-colaborador).
- Al completar una asignación, `tryComplete` emite su certificado con `issueCertificate(tx, assignmentId)` (`src/certificates/certificate-issuer.ts`) en la misma transacción. Usa `createMany` con `skipDuplicates`, porque un `create` que choca con el `@unique` de `assignmentId` aborta la transacción en Postgres. Los certificados anteriores a la tabla se crearon con el backfill de la migración `add_certificates`. Ver [API.md](API.md#certificados).

Hay dos formas de probarlo.

**Prisma Studio** (interfaz web para ver y editar datos):

```bash
npm run db:studio      # abre http://localhost:5555
```

**SQL directo**, útil para comprobar que los `CHECK` y las FK rechazan datos inválidos:

```bash
docker compose exec db psql -U trace -d trace
```

```sql
-- Debe fallar: users_email_lowercase_chk exige el email en minúsculas
INSERT INTO users (name, email, rut, pass_hash) VALUES ('Ana', 'Ana@Mail.cl', '11111111-1', 'x');
```

### 6. Reiniciar la base desde cero

```bash
npm run db:reset       # borra todos los datos y vuelve a aplicar todas las migraciones
```

Para eliminar también el contenedor y el volumen:

```bash
npm run db:down        # detiene el contenedor y conserva los datos
docker compose down -v # detiene el contenedor y BORRA el volumen pgdata
```

### Scripts disponibles

| Script | Qué hace |
|---|---|
| `npm run db:up` | Levanta el contenedor de PostgreSQL |
| `npm run db:down` | Detiene el contenedor y conserva los datos |
| `npm run db:migrate` | `prisma migrate dev`: crea y aplica migraciones en local |
| `npm run db:generate` | Regenera el cliente y los tipos en `src/generated/prisma/` |
| `npm run db:reset` | Borra la base local y reaplica todas las migraciones |
| `npm run db:deploy` | `prisma migrate deploy`: solo aplica las migraciones pendientes. Es el comando de CI y producción |
| `npm run db:studio` | Abre Prisma Studio |
| `npm run db:seed` | Crea los datos demo: empresas, workspaces, usuarios, equipos, cursos y asignaciones. Ver [Seed de datos demo](#seed-de-datos-demo) |
| `npm run db:seed:prod` | Corre la seed ya compilada (`dist-seed/`, la genera `npm run build`). Es lo que ejecuta el Job de Cloud Run |

> `migrate dev` y `migrate reset` son **solo para desarrollo local**: pueden borrar datos. En staging y producción se usa únicamente `db:deploy`.

## Seed de datos demo

`npm run db:seed` lee [`prisma/seed-data.json`](prisma/seed-data.json) y crea datos para probar todas las rutas de [API.md](API.md):

| Workspace | Qué trae |
|---|---|
| `Andes - Obras` | 2 instructores, 9 colaboradores (uno inactivo), 3 equipos (uno vacío, uno con alguien que salió y uno con alguien que llegó después de las asignaciones), un colaborador en dos equipos con el mismo curso y plazos distintos, un curso con versión retirada y publicada, uno publicado con borrador nuevo y dos solo en borrador |
| `Andes - Oficina central` | 1 instructor, 4 colaboradores, 2 equipos, 2 cursos publicados, una asignación sin plazo |
| `Pacífico - Bodega` | 1 instructor, 5 colaboradores, 2 equipos, un curso con máximo de intentos (alguien los agotó sin aprobar) y otro publicado con borrador |

Cada colaborador tiene como máximo una asignación por curso. Las asignaciones tienen los estados `pending`, `in_progress` y `completed`, avance por módulo e intentos de evaluación. Los plazos son **relativos al día en que se corre** el seed, así que siempre hay plazos vencidos (cumplidos a tiempo y atrasados), próximos y sin plazo. Cada módulo con archivo recibe un PDF de ejemplo, que se sube con el `STORAGE_DRIVER` configurado.

**Usuarios.** Todos usan `@example.com`, por ejemplo `ana.rojas@example.com` (admin), `pedro.gonzalez@example.com` (instructor) y `jorge.fuentes@example.com` (colaborador). Los admins entran con `SEED_ADMIN_PASSWORD` y el resto con `SEED_USER_PASSWORD`.

**Reglas.**

- Se puede correr varias veces: solo crea lo que falta. Un curso que ya existe no se modifica, aunque haya cambiado en el archivo.
- Valida el archivo completo antes de tocar la base y escribe todo en una transacción. Si falla, no queda nada guardado y se borran los PDF que alcanzó a subir.
- Contra una base que no es local exige `SEED_ALLOW_REMOTE=true` y `SEED_CONFIRM_HOST` con el host de `DIRECT_URL`. Nunca corre con `NODE_ENV=production`.

### Correrlo en producción

La imagen del backend trae la seed compilada (`dist-seed/`), y en producción se corre como el Cloud Run Job `seed`. El Job usa la misma imagen que la API: después de cada deploy, `cd.yml` le actualiza la imagen, pero **no lo ejecuta**.

#### Crear el Job (una sola vez)

Desde Cloud Shell, después de un deploy que ya incluya la seed:

```bash
REGION=southamerica-west1
gcloud services enable secretmanager.googleapis.com

# Imagen y service account con que corre la API (vacío = SA de Compute por defecto)
IMAGE=$(gcloud run services describe backend --region $REGION --format='value(spec.template.spec.containers[0].image)')
RUN_SA=$(gcloud run services describe backend --region $REGION --format='value(spec.template.spec.serviceAccountName)')
[ -z "$RUN_SA" ] && RUN_SA="$(gcloud projects describe $(gcloud config get-value project) --format='value(projectNumber)')-compute@developer.gserviceaccount.com"

# Secrets: el espacio inicial evita que los valores queden en el historial
 printf '%s' '<conexión directa de production>' | gcloud secrets create seed-direct-url --data-file=-
 printf '%s' '<contraseña admins>' | gcloud secrets create seed-admin-password --data-file=-
 printf '%s' '<contraseña usuarios>' | gcloud secrets create seed-user-password --data-file=-
for SECRET in seed-direct-url seed-admin-password seed-user-password; do
  gcloud secrets add-iam-policy-binding $SECRET \
    --member="serviceAccount:$RUN_SA" --role=roles/secretmanager.secretAccessor
done

gcloud run jobs create seed --region $REGION --image "$IMAGE" --service-account "$RUN_SA" \
  --command node --args dist-seed/prisma/seed.js --max-retries 0 --task-timeout 10m \
  --set-env-vars NODE_ENV=seed,STORAGE_DRIVER=gcs,GCS_BUCKET=encacheados-trace-resource,SEED_ALLOW_REMOTE=true,SEED_CONFIRM_HOST=<host de la conexión directa> \
  --set-secrets DIRECT_URL=seed-direct-url:latest,SEED_ADMIN_PASSWORD=seed-admin-password:latest,SEED_USER_PASSWORD=seed-user-password:latest
```

- El nombre del Job tiene que ser `seed`, porque así lo busca el CD.
- `NODE_ENV=seed` reemplaza el `production` de la imagen, que la seed rechaza. `SEED_CONFIRM_HOST` es el host de la conexión directa, sin `-pooler`.
- La service account de la API ya puede escribir en el bucket. Solo le falta el acceso a los secrets.
- Secret Manager cabe en la capa gratuita con tres secrets.

#### Ejecutarlo

1. Anotar la hora en UTC (`date -u +%Y-%m-%dT%H:%M:%SZ`). Es el punto para deshacerlo con la restauración point-in-time de Neon, dentro de la ventana de 6 h.
2. **Cloud Run → Jobs → seed → Ejecutar**, o `gcloud run jobs execute seed --region southamerica-west1 --wait`.
3. En los logs de la ejecución aparece el resumen (**Creado**, **Sin cambios**). Si falló, el mensaje dice por qué y no se guardó nada.
4. Probar con login de un admin (`/dashboard/summary`, `/teams`, `/courses`) y de un colaborador (`/me/assignments`, `/me/courses`).

Se puede volver a ejecutar: solo crea lo que falta. Para cambiar una contraseña o la conexión, agregar una versión nueva del secret (`gcloud secrets versions add <secret> --data-file=-`).

#### Deshacerlo

Restaurar `production` a la hora anotada: en la consola de Neon (**Restore**) o con `NEON_API_KEY=... NEON_PROJECT_ID=... NEON_BRANCH_ID=... .github/scripts/neon.sh restore <hora>`. Se pierde todo lo escrito después de esa hora. Los PDF quedan en el bucket bajo `workspaces/<id>/resources/`.

#### Sin el Job

También se puede correr desde Cloud Shell o desde una máquina con el código, Node 22 y credenciales de GCP con acceso al bucket (`gcloud auth application-default login`):

```bash
DIRECT_URL="<conexión directa de production>" \
SEED_ALLOW_REMOTE=true SEED_CONFIRM_HOST="<host de esa conexión>" \
STORAGE_DRIVER=gcs GCS_BUCKET=encacheados-trace-resource \
SEED_ADMIN_PASSWORD='<contraseña admins>' SEED_USER_PASSWORD='<contraseña usuarios>' \
npm run db:seed
```

## Base de datos compartida en Neon

El proyecto de Neon utiliza dos ramas de base de datos:

- `development`: integración y pruebas compartidas del equipo.
- `production`: entorno productivo. No se aplican cambios manualmente durante el desarrollo.

La base de datos utilizada es `trace_db`. Cada integrante debe acceder a Neon desde su propia cuenta y obtener las conexiones de la rama correspondiente. Las cadenas reales se guardan únicamente en el archivo local `.env` o en el gestor de secretos del entorno; nunca se incluyen en Git.

### Conexiones

Se utilizan dos cadenas de conexión:

```env
# Conexión con pooling utilizada por el backend
DATABASE_URL="postgresql://..."

# Conexión directa utilizada por Prisma CLI y las migraciones
DIRECT_URL="postgresql://..."
```

En Neon, la conexión pooled se reconoce porque el host contiene `-pooler`. `prisma.config.ts` utiliza `DIRECT_URL`, mientras que la aplicación utiliza `DATABASE_URL`.

### Aplicar las migraciones existentes en `development`

Antes de ejecutar los comandos, se debe comprobar en Neon que las conexiones del `.env` correspondan a la rama `development`.

```bash
npm run db:validate
npx prisma migrate status
npm run db:deploy
npx prisma migrate status
npm run db:generate
```

`db:deploy` aplica únicamente las migraciones pendientes que ya se encuentran en `prisma/migrations/`. No crea migraciones nuevas ni reinicia la base de datos.

No se debe ejecutar `db:migrate` ni `db:reset` sobre las ramas compartidas de Neon. `db:migrate` se utiliza para crear migraciones durante el desarrollo local y `db:reset` elimina los datos antes de volver a aplicar todo el historial.

En producción, `DATABASE_URL` y los demás secretos de la aplicación son variables del servicio en Cloud Run. La conexión directa (`DIRECT_URL`) solo la tiene el workflow de deploy, que es el único que migra `production`. Ver [Deploy y rollback](#deploy-y-rollback).

### Recuperar `development`

`development` no tiene rollback automático: la restauración point-in-time de Neon solo funciona en ramas raíz, y `development` cuelga de `production`. Si una migración la rompe:

1. En la consola de Neon, rama `development`: **Reset from parent**. Queda igual que `production`.
2. Aplicar las migraciones contra `development` sin tocar el `.env`:

```bash
DIRECT_URL="<conexión directa de development>" npm run db:deploy
```

## Variables de entorno

| Variable | Para qué | Valor por defecto |
|---|---|---|
| `DATABASE_URL` | Conexión con pooling utilizada por el backend | sin valor; ver `.env.example` |
| `PORT` | Puerto del servidor (Cloud Run lo define solo) | `8080` |
| `CORS_ORIGIN` | Orígenes del frontend permitidos, separados por coma | `http://localhost:5173` |
| `APP_VERSION` | Versión que muestra `/api/hello`. La define el deploy | `dev` |
| `RESTORE_POINT` | Hora (segundos Unix) previa a las migraciones de esa revisión. La define el deploy y la lee Rollback; la app no la usa | sin valor |
| `REQUEST_LOGGING` | `true` registra cada solicitud (método, ruta, status, duración) | apagado |
| `SWAGGER_ENABLED` | `true` publica Swagger UI en `/api/docs` y el contrato OpenAPI en `/api/docs-json` | apagado |
| `DIRECT_URL` | Conexión directa utilizada por Prisma CLI y las migraciones | sin valor; ver `.env.example` |
| `HEALTH_TOKEN` | Token que exige `GET /api/health/db` en el header `X-Health-Token`. Sin valor, el endpoint responde siempre 401 | sin valor |
| `SEED_ADMIN_PASSWORD` | Contraseña inicial de los admins que crea `db:seed` (8 a 72 caracteres) | sin valor; obligatoria para el seed |
| `SEED_USER_PASSWORD` | Contraseña inicial de los instructores y colaboradores que crea `db:seed` (8 a 72 caracteres) | sin valor; obligatoria si el archivo trae `users` |
| `SEED_ALLOW_REMOTE` | `true` permite correr `db:seed` contra una base que no es local | apagado |
| `SEED_CONFIRM_HOST` | Host de `DIRECT_URL`, repetido a mano para confirmar una base remota | sin valor |
| `SEED_DATA_FILE` | Archivo de datos del seed | `prisma/seed-data.json` |
| `STORAGE_DRIVER` | Dónde se guardan los archivos: `gcs` (Cloud Storage) o `local` (disco). En producción tiene que ser `gcs` | `local` |
| `GCS_BUCKET` | Bucket de Cloud Storage. Obligatoria con `STORAGE_DRIVER=gcs` | sin valor |
| `LOCAL_STORAGE_DIR` | Carpeta de los archivos con `STORAGE_DRIVER=local` | `uploads` |
| `PUBLIC_BASE_URL` | URL del backend que se usa para armar los links de subida y descarga con `STORAGE_DRIVER=local` | `http://localhost:8080` |
| `MAIL_DRIVER` | Cómo se envían los correos: `smtp` o `log` (solo los escribe en el log) | `log` |
| `SMTP_HOST` | Servidor SMTP. Obligatoria con `MAIL_DRIVER=smtp` | sin valor |
| `SMTP_PORT` | Puerto SMTP. Con `465` se usa TLS desde el inicio; con otro, STARTTLS | `587` |
| `SMTP_USER` / `SMTP_PASS` | Credenciales SMTP. Sin `SMTP_USER` se conecta sin autenticar | sin valor |
| `MAIL_FROM` | Remitente de los correos. Obligatoria con `MAIL_DRIVER=smtp` | sin valor |
| `REMINDERS_ENABLED` | `true` programa la corrida diaria de recordatorios | apagado |
| `REMINDERS_CRON` | Expresión cron de la corrida. Si es inválida, la app no arranca | `0 9 * * *` |
| `REMINDERS_TIMEZONE` | Zona horaria del cron y de las fechas de los correos | `America/Santiago` |
| `REMINDERS_TOKEN` | Token que exige `POST /api/internal/reminders/run` en el header `X-Reminders-Token`. Sin valor, el endpoint responde siempre 401 | sin valor |

## Almacenamiento de archivos

Los archivos de los módulos se guardan en Cloud Storage. El navegador los sube y los descarga directo del bucket con URLs firmadas; el backend solo autoriza y confirma. El flujo para el frontend está en [`API.md`](API.md#archivo-de-un-módulo).

**En local** no hace falta GCP: sin `STORAGE_DRIVER` se usa el disco (`uploads/`, ignorada por git) y el backend expone `/api/local-storage/:key` para subir y descargar. Ese endpoint responde `404` cuando el driver es `gcs`.

**En producción** (Cloud Run):

| Qué | Valor |
|---|---|
| Bucket | `encacheados-trace-resource`, en `us-central1` (capa gratuita), privado y con acceso uniforme |
| Variables del servicio | `STORAGE_DRIVER=gcs` y `GCS_BUCKET=encacheados-trace-resource` |
| Service account | La de ejecución de Cloud Run, con `Usuario de objetos de Storage` sobre el bucket y `Creador de tokens de cuenta de servicio` sobre sí misma (para firmar URLs sin archivo de clave) |
| API | `IAM Service Account Credentials API` habilitada |

Si falta `STORAGE_DRIVER=gcs` o `GCS_BUCKET`, el backend no arranca en producción (`NODE_ENV=production`).

**CORS del bucket.** El navegador sube con `PUT` directo al bucket, así que el bucket tiene que aceptar los orígenes del frontend. La consola web no tiene pantalla para esto; se hace desde Cloud Shell:

```bash
cat > cors.json <<'EOF'
[
  {
    "origin": ["http://localhost:5173", "https://<url-del-frontend>"],
    "method": ["PUT", "GET"],
    "responseHeader": ["Content-Type"],
    "maxAgeSeconds": 3600
  }
]
EOF
gcloud storage buckets update gs://encacheados-trace-resource --cors-file=cors.json
gcloud storage buckets describe gs://encacheados-trace-resource --format="default(cors_config)"
```

Usa los mismos orígenes que `CORS_ORIGIN`. Si cambia la URL del frontend, hay que repetirlo.

## Recordatorios por correo

Una corrida diaria avisa a cada colaborador de los cursos que vencen en 7 días o menos y en 1 día o menos. No se avisa de cursos que ya vencieron. El estado de cada asignación sale de `resolveTrackingState`, la misma función del dashboard, así que el correo y el dashboard no se contradicen.

**Quién recibe.** Solo miembros activos del workspace, con la asignación sin completar, con al menos un equipo activo que les dé el curso (los revocados no reciben nada) y con plazo. El plazo es el efectivo entre sus equipos, y si el curso llega por dos equipos aparece una sola vez. Un usuario desactivado en un workspace sigue recibiendo los avisos de sus otros workspaces.

**Un correo por persona.** En cada corrida, cada persona recibe como máximo un correo por workspace, con los cursos que todavía no se le avisaron, ordenados por fecha de vencimiento. Con un solo curso, el asunto trae su nombre y su fecha; con varios, la cantidad y la primera fecha. Los workspaces no se mezclan: quien tenga cursos por vencer en dos recibe un correo de cada uno.

**Sin duplicados.** Cada curso avisado queda en `reminder_deliveries`, con una clave única por asignación, tipo de aviso y plazo. Correr la tarea dos veces no repite cursos, y si cambia el plazo se vuelve a avisar. Si el envío falla, se borran las filas de todos los cursos de ese correo y el resumen se reintenta en la próxima corrida.

**Cómo se dispara.**

- Con `REMINDERS_ENABLED=true`, la app programa un cron interno con `REMINDERS_CRON` en `REMINDERS_TIMEZONE`.
- `POST /api/internal/reminders/run` dispara la misma corrida a mano. Exige el header `X-Reminders-Token` con el valor de `REMINDERS_TOKEN`, no aparece en Swagger y responde `{ sent, skipped, failed }`. `sent` y `failed` cuentan correos; `skipped` cuenta los cursos que ya se habían avisado.

**Probarlo en local.** Con `MAIL_DRIVER=log` (el valor por defecto) los correos se escriben en el log y no se envían:

```bash
# .env
REMINDERS_TOKEN="token-local"

npm run start:dev
curl -X POST http://localhost:8080/api/internal/reminders/run -H "X-Reminders-Token: token-local"
```

Para ver el cron sin esperar a las 9:00, usen `REMINDERS_ENABLED=true` y `REMINDERS_CRON="* * * * *"`. Para volver a enviar los mismos avisos, borren las filas de `reminder_deliveries`.


## Probar la imagen Docker

Es la misma imagen que se desplegará en Cloud Run:

```bash
docker build -t trace-backend .
docker run -p 8080:8080 trace-backend
```

La imagen también trae la seed compilada. Para probarla contra la base local (`host.docker.internal` apunta a tu máquina):

```bash
docker run --rm --add-host=host.docker.internal:host-gateway -e NODE_ENV=seed \
  -e DIRECT_URL=postgresql://trace:trace@host.docker.internal:5432/trace \
  -e SEED_ALLOW_REMOTE=true -e SEED_CONFIRM_HOST=host.docker.internal \
  -e SEED_ADMIN_PASSWORD=demo12345 -e SEED_USER_PASSWORD=demo12345 \
  trace-backend node dist-seed/prisma/seed.js
```

Sirve para comprobar que la imagen corre la seed. Los PDF quedan dentro del contenedor y se pierden al terminar, así que las descargas no funcionan en local; para datos locales completos usa `npm run db:seed`.

## CI y revisión de PRs

El CI (`.github/workflows/ci.yml`) corre en cada PR y antes de cada release en `main`. También se puede lanzar a mano desde Actions (Run workflow):

| Job | Qué revisa |
|---|---|
| Semgrep | Análisis estático de seguridad. En PRs solo reporta los hallazgos **nuevos** que trae el PR |
| Trivy | Vulnerabilidades en dependencias (`package-lock.json`). Falla con hallazgos HIGH o CRITICAL. Reporte: artifact `trivy-report` |
| Typecheck | `npm run typecheck` |
| Tests | Tests unitarios (cobertura mínima 75 %) y los tres niveles con cobertura combinada |
| Build | Compila y construye la imagen Docker |
| SonarQube | Calidad de código y cobertura, con un SonarQube temporal dentro del runner (sin servidor externo). Falla si el Quality Gate no da OK. Reportes: artifact `sonarqube-reports` |
| Comentario en el PR | El bot de PR, ver más abajo |

Los scripts de Trivy y SonarQube están en `.github/scripts/`. El resumen de cada uno aparece en la página del run.

### Revisión con IA

`.github/workflows/ai-review.yml` revisa cada PR con Gemini (seguridad, multi-tenancy, capas de NestJS, Prisma y tests) y publica un comentario con el marcador `<!-- gemini-review -->`, que se actualiza en cada push. Necesita el secret de repositorio `GEMINI_API_KEY` (key gratis de Google AI Studio). Sin el secret, el job termina en verde con un aviso. El modelo se cambia con la variable de repositorio `GEMINI_MODEL` (por defecto `gemini-3.5-flash-lite`, disponible en la capa gratis).

### Bot de PR

Al terminar el CI, `github-actions[bot]` publica un comentario en el PR con:

- el estado de cada job,
- los hallazgos nuevos de Semgrep, con link a la línea,
- las vulnerabilidades HIGH o CRITICAL de Trivy y el conteo por severidad,
- el Quality Gate de SonarQube, sus métricas y los issues principales, con link a la línea,
- la cobertura de los tests.

Hay un solo comentario por PR: en cada push se actualiza, no se crea otro. Lo arma `.github/scripts/pr-comment.js`. Si el bot falla, el CI no falla.

### Semgrep

Para correrlo en local, instálalo con [pipx](https://pipx.pypa.io/) (`pipx install semgrep`) y ejecuta:

```bash
semgrep scan --metrics=off \
  --config p/default --config p/typescript --config p/nodejs \
  --config p/jwt --config p/secrets --config p/dockerfile --config p/github-actions
```

Los archivos excluidos están en `.semgrepignore` (tests, migraciones y lo que ignora git).

Si un hallazgo es un falso positivo, silencia **solo esa regla** en la línea anterior y explica por qué:

```js
// `carpeta` sale de una constante, no de input externo.
// nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
const archivo = path.join(__dirname, carpeta);
```

El ID de la regla aparece en el comentario del bot y en la salida de Semgrep.

## Deploy y rollback

### Deploy (`cd.yml`)

Cada push a `main` que pasa el CI se despliega en Cloud Run (servicio `backend`, región `southamerica-west1`):

1. **Versión:** sube el patch del último tag (`vX.Y.Z`).
2. **Imagen:** build y push a Artifact Registry (`cloud-run-source-deploy/backend/backend:vX.Y.Z`).
3. **Migraciones:** guarda la hora actual como punto de restauración y corre `db:deploy` contra `production`.
4. **Revisión sin tráfico:** la despliega con el tag `candidate`.
5. **Smoke test** (`.github/scripts/smoke-test.sh`) contra la URL del `candidate`: `/api/health`, `/api/health/db` y la versión en `/api/hello`.
6. **Tráfico:** solo si el smoke test pasa, la revisión nueva recibe el 100 %.
7. **Job de seed:** si existe el Job `seed`, le cambia la imagen a la versión recién desplegada. No lo ejecuta, y si este paso falla el deploy igual queda hecho. Ver [Correrlo en producción](#correrlo-en-producción).
8. **Release:** se crea el tag y el release en GitHub.

Si falla cualquier paso, el tráfico no se mueve: producción sigue sirviendo la versión anterior y el bot avisa en el PR. Si las migraciones alcanzaron a correr, el aviso lo indica.

### Revert PR o Rollback

| | Revert PR (`revert-pr.yml`) | Rollback (`rollback.yml`) |
|---|---|---|
| Para qué | Sacar un cambio del código de `main` | Recuperar producción ya |
| Qué hace | Crea la rama `revert/pr-N` con el revert y corre el CI | Mueve el tráfico a una versión anterior y opcionalmente restaura la base |
| Después | Al mergearlo, se despliega una versión nueva sin el cambio | Producción queda en la versión anterior hasta el siguiente deploy |

Lo normal es usar los dos: **Rollback** para que producción vuelva a funcionar en minutos y **Revert PR** para que el próximo deploy no traiga de vuelta el problema.

### Cómo lanzar un rollback

**Actions → Rollback → Run workflow**:

- `target`: versión a la que volver (`v0.1.2`) o nombre de una revisión de Cloud Run.
- `restore_db`: además, devuelve la base al momento previo a las migraciones que se deshacen.
- `reason`: queda en el resumen y en las notas del release.

El workflow mueve el tráfico, restaura la base si se pidió, corre el smoke test y marca los releases deshechos como `(rolled back)`.

Para deshacer solo las migraciones de un deploy que falló (producción sigue en la versión anterior), usar como `target` la versión actual con `restore_db` activado.

### Restaurar la base: qué hay que saber

- Usa la restauración point-in-time de Neon (`.github/scripts/neon.sh`). En el plan gratis **solo llega a 6 horas atrás**. Después de eso, el rollback solo puede revertir el código y la base se corrige con una migración nueva.
- **Se pierde lo escrito en producción después del deploy.** El estado previo queda en la rama `production_old_<fecha>` de Neon, desde donde se puede recuperar a mano. El siguiente rollback borra los respaldos viejos y deja solo el más reciente.
- Durante la restauración, Neon corta las conexiones a `production` por unos segundos.
- No crear ramas a partir de `production_old_*` ni restaurar `production` desde otra rama: dejan ramas que no se pueden borrar y el plan gratis permite 10.

### Migraciones compatibles hacia atrás

Rollback mueve primero el tráfico y después (si se pidió) restaura la base, así que la versión anterior tiene que funcionar con el schema nuevo:

- Las migraciones solo **agregan**: tablas, columnas nullable o con default, índices.
- Borrar o renombrar una columna se hace en un release posterior, cuando ningún código desplegado la usa.
- Tampoco se quitan endpoints que el frontend desplegado todavía usa.

### Imágenes guardadas

Artifact Registry conserva solo las **3 imágenes más recientes** (para no salir del espacio gratis). Solo se puede hacer rollback a revisiones cuya imagen sigue guardada: en la práctica, hasta 2 versiones atrás.

### Configuración

Secrets y variables del environment `production` en GitHub:

| Nombre | Tipo | Para qué |
|---|---|---|
| `GCP_SA_KEY` | Secret | Clave JSON de la service account `github-deployer` (Cloud Run Developer, Artifact Registry Writer, Service Account User) |
| `PROD_DIRECT_URL` | Secret | Conexión directa a `production` en Neon, para las migraciones |
| `HEALTH_TOKEN` | Secret | Mismo valor que la variable del servicio en Cloud Run |
| `NEON_API_KEY` | Secret | API key de Neon, para restaurar la base |
| `GCP_PROJECT_ID` | Variable | `encacheados` |
| `NEON_PROJECT_ID` | Variable | Proyecto Trace en Neon |
| `NEON_PROD_BRANCH_ID` | Variable | Rama `production` en Neon |

Las variables de la app (`DATABASE_URL`, `JWT_SECRET`, `HEALTH_TOKEN`, `CORS_ORIGIN`) se configuran en el servicio de Cloud Run y cada deploy las conserva.
