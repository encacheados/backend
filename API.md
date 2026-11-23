# Contrato de la API

Rutas vigentes del backend de TRACE, con lo que reciben, lo que devuelven y los errores que pueden ocurrir.

Este documento explica las reglas de negocio de cada ruta. El contrato también se puede consultar y probar en la [documentación interactiva](#documentación-interactiva), que se genera desde el código.

## Convenciones generales

- **URL base:** todas las rutas cuelgan del prefijo `/api`. En local la URL base es `http://localhost:8080/api`.
- **Formato:** los cuerpos se envían y se reciben en JSON (`Content-Type: application/json`).
- **Campos extra:** el body y la query no admiten campos que no estén documentados. Si llega uno, la API responde `400` (`"property <campo> should not exist"`).
- **CORS:** solo se aceptan los orígenes de la variable `CORS_ORIGIN` (por defecto `http://localhost:5173`).
- **Fechas:** la API las responde en ISO 8601 y UTC (`2026-11-01T16:36:15.771Z`). Quien consume la API las convierte a la zona que quiera mostrar.

### Autenticación

Salvo las rutas marcadas como **pública**, todas exigen un token de acceso en el header:

```
Authorization: Bearer <accessToken>
```

El token se obtiene en `POST /api/auth/login` o `POST /api/auth/signup` y dura **30 minutos**. Identifica al usuario, no al workspace.

### Workspace (multi-tenant)

Las rutas que operan dentro de un workspace lo reciben **solo** por el header `X-Workspace-Id`. Ninguna ruta lleva el id del workspace en la URL:

```
X-Workspace-Id: <uuid del workspace>
```

- El usuario debe ser miembro **activo** del workspace.
- Para cambiar de workspace basta con cambiar el header; no hace falta otro token.
- `GET /api/me/workspaces` entrega los workspaces disponibles para elegir.
- El header se valida en **todas** las rutas, incluso en las públicas: si se envía, tiene que ser un UUID.

### Formato de los errores

Todos los errores tienen esta forma:

```json
{
  "message": "Credenciales inválidas",
  "error": "Unauthorized",
  "statusCode": 401
}
```

En los errores de validación del body o de la query, `message` es un **arreglo** con un mensaje por cada regla que falló:

```json
{
  "message": ["email must be an email", "password should not be empty"],
  "error": "Bad Request",
  "statusCode": 400
}
```

Los mensajes de validación vienen de `class-validator` y están en inglés, salvo los que se indican en cada ruta. Pueden aparecer en cualquier orden.

### Errores comunes

Estos errores pueden ocurrir en cualquier ruta del grupo que se indica y no se repiten más abajo.

**Todas las rutas**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `X-Workspace-Id debe ser un UUID` | Se envió el header `X-Workspace-Id` pero no es un UUID. |
| `404` | `Cannot <MÉTODO> /api/<ruta>` | La ruta no existe. |
| `500` | `Internal server error` | Error no controlado del servidor. |
| `500` | `Error interno al acceder a la base de datos` | Error de base de datos que la ruta no tiene contemplado. |

**Rutas protegidas** (requieren token)

| Código | `message` | Cuándo |
|---|---|---|
| `401` | `Falta el token de acceso` | No viene el header `Authorization` o no usa el esquema `Bearer`. |
| `401` | `Token de acceso inválido o expirado` | El token está mal firmado, malformado o venció. |
| `401` | `El usuario del token ya no existe` | El token es válido pero el usuario fue eliminado. |

**Rutas de workspace** (requieren token y workspace)

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Falta el header X-Workspace-Id` | No viene el header. |
| `403` | `No eres miembro activo de este workspace` | El usuario no pertenece al workspace, su membresía está inactiva o el workspace no existe. |

### Modelos compartidos

**Usuario**

```json
{
  "id": "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b",
  "name": "Ana Rojas",
  "email": "ana.rojas@andes.example",
  "rut": "15234567-4"
}
```

La contraseña y su hash nunca se devuelven.

**Roles** (`role`): `admin`, `instructor` o `collaborator`.

**RUT:** se acepta con o sin puntos y con el dígito verificador en mayúscula o minúscula (`15.234.567-4`, `152345674`). La API lo guarda y lo devuelve en formato canónico: cuerpo sin puntos, guion y dígito verificador en mayúscula (`15234567-4`). Se valida el dígito verificador.

**Email:** se le quitan los espacios de los extremos y se guarda en minúsculas.

**Estado de una asignación**

Cada asignación de un colaborador tiene un estado de seguimiento y un estado de acceso. Se calculan al momento de la consulta con una sola definición, que comparten [`GET /api/me/assignments`](#get-apimeassignments), la lectura de cursos, las métricas y los recordatorios.

| Seguimiento (`tracking`) | Cuándo | Acceso (`accessState`) | `canViewMaterials` | `canTakeEvaluation` |
|---|---|---|---|---|
| `revoked` | No es miembro activo de ningún equipo con el curso. Tiene prioridad sobre los demás. | `revoked` | `false` | `false` |
| `completed` | `status` es `completed`, aunque haya terminado después del plazo. | `active` | `true` | `false` |
| `overdue_incomplete` | No está completada y su plazo efectivo ya pasó (`dueAt <= ahora`). | `overdue_read_only` | `true` | `false` |
| `active` | No está completada y su plazo no ha pasado o no tiene plazo. | `active` | `true` | si le quedan intentos |

- **Plazo efectivo (`dueAt`):** el más lejano entre los equipos activos que le dan el curso. `null` si alguno no tiene plazo o si está revocada.
- **Intentos:** `canTakeEvaluation` exige acceso `active`, no estar completada y que los intentos usados sean menos que `maxAttempts` (sin límite si es `null`).
- **A tiempo (`completedOnTime`):** completada con `completedAt <= dueAt`, o completada sin plazo. Se calcula también para las revocadas.

**Contadores:** las métricas cuentan las asignaciones por seguimiento, sin contar las revocadas. Cada asignación cae en un solo grupo.

| Contador | Qué cuenta |
|---|---|
| `assigned` | Asignaciones no revocadas. Es la suma de los otros tres. |
| `completed` | `completed`, a tiempo o tarde. |
| `overdueIncomplete` | `overdue_incomplete`. |
| `active` | `active`. |

### Documentación interactiva

El backend publica el contrato en formato OpenAPI y una página de Swagger UI para probar las rutas. Se generan desde el código, así que siempre muestran las rutas, los campos y los errores vigentes.

| Qué | URL |
|---|---|
| Swagger UI | `http://localhost:8080/api/docs` |
| Contrato OpenAPI (JSON) | `http://localhost:8080/api/docs-json` |

- **Cómo activarla:** solo se publica con `SWAGGER_ENABLED=true`. Está desactivada por defecto, también en Cloud Run.
- **Cómo autenticarse:** se obtiene un `accessToken` con [`POST /api/auth/login`](#post-apiauthlogin) desde la misma página. En **Authorize** se pega en `bearer`, y en `workspace` se pega el id del workspace, que entrega [`GET /api/me/workspaces`](#get-apimeworkspaces). Después cada ruta se prueba con **Try it out**.
- **Qué muestra cada ruta:** la seguridad que exige, los campos del body y la query, la forma de la respuesta y los errores con sus causas.
- **Qué no muestra:** las reglas de negocio de este documento ni el texto exacto de cada mensaje de error. Los ejemplos de error usan la descripción de la causa como `message`.
- **Rutas que no aparecen:** las de [salud](#salud) y las del almacenamiento local (`/api/local-storage`).
- **Otras herramientas:** el JSON se puede importar en Postman o usarse para generar tipos, por ejemplo con `openapi-typescript`.

---

## Resumen de rutas

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | [`/api/hello`](#get-apihello) | Pública |
| `GET` | [`/api/health`](#get-apihealth) | Pública |
| `GET` | [`/api/health/db`](#get-apihealthdb) | Header `X-Health-Token` |
| `POST` | [`/api/auth/login`](#post-apiauthlogin) | Pública |
| `POST` | [`/api/auth/signup`](#post-apiauthsignup) | Pública |
| `GET` | [`/api/me/workspaces`](#get-apimeworkspaces) | Token |
| `GET` | [`/api/me/assignments`](#get-apimeassignments) | Token + workspace |
| `GET` | [`/api/me/courses`](#get-apimecourses) | Token + workspace + colaborador o instructor |
| `PATCH` | [`/api/me`](#patch-apime) | Token |
| `PATCH` | [`/api/me/password`](#patch-apimepassword) | Token |
| `GET` | [`/api/me/metrics`](#get-apimemetrics) | Token + workspace |
| `POST` | [`/api/me/courses/{courseId}/modules/{moduleId}/open`](#post-apimecoursescourseidmodulesmoduleidopen) | Token + workspace + colaborador asignado |
| `POST` | [`/api/me/courses/{courseId}/modules/{moduleId}/complete`](#post-apimecoursescourseidmodulesmoduleidcomplete) | Token + workspace + colaborador asignado |
| `GET` | [`/api/me/certificates`](#get-apimecertificates) | Token + workspace |
| `GET` | [`/api/me/certificates/{certificateId}/download`](#get-apimecertificatescertificateiddownload) | Token + workspace |
| `POST` | [`/api/me/certificates/download`](#post-apimecertificatesdownload) | Token + workspace |
| `GET` | [`/api/workspaces/context`](#get-apiworkspacescontext) | Token + workspace |
| `GET` | [`/api/workspaces/members`](#get-apiworkspacesmembers) | Token + workspace + admin |
| `GET` | [`/api/workspaces/members/lookup`](#get-apiworkspacesmemberslookup) | Token + workspace + admin |
| `POST` | [`/api/workspaces/members`](#post-apiworkspacesmembers) | Token + workspace + admin |
| `DELETE` | [`/api/workspaces/members/{userId}`](#delete-apiworkspacesmembersuserid) | Token + workspace + admin |
| `GET` | [`/api/courses`](#get-apicourses) | Token + workspace + admin |
| `POST` | [`/api/courses`](#post-apicourses) | Token + workspace + admin |
| `POST` | [`/api/courses/:courseId/instructor`](#post-apicoursescourseidinstructor) | Token + workspace + admin |
| `DELETE` | [`/api/courses/:courseId/instructor`](#delete-apicoursescourseidinstructor) | Token + workspace + admin |
| `GET` | [`/api/courses/{courseId}`](#get-apicoursescourseid) | Token + workspace + instructor asignado o colaborador asignado |
| `PATCH` | [`/api/courses/{courseId}`](#patch-apicoursescourseid) | Token + workspace + instructor asignado |
| `GET` | [`/api/courses/{courseId}/evaluation`](#get-apicoursescourseidevaluation) | Token + workspace + instructor asignado o colaborador asignado |
| `POST` | [`/api/courses/{courseId}/evaluation/attempts`](#post-apicoursescourseidevaluationattempts) | Token + workspace + colaborador asignado |
| `POST` | [`/api/courses/{courseId}/publish`](#post-apicoursescourseidpublish) | Token + workspace + instructor asignado |
| `GET` | [`/api/courses/{courseId}/modules`](#get-apicoursescourseidmodules) | Token + workspace + instructor asignado o colaborador asignado |
| `POST` | [`/api/courses/{courseId}/modules`](#post-apicoursescourseidmodules) | Token + workspace + instructor asignado |
| `PATCH` | [`/api/courses/{courseId}/modules/{moduleId}`](#patch-apicoursescourseidmodulesmoduleid) | Token + workspace + instructor asignado |
| `DELETE` | [`/api/courses/{courseId}/modules/{moduleId}`](#delete-apicoursescourseidmodulesmoduleid) | Token + workspace + instructor asignado |
| `GET` | [`/api/courses/{courseId}/questions`](#get-apicoursescourseidquestions) | Token + workspace + instructor asignado o colaborador asignado |
| `POST` | [`/api/courses/{courseId}/questions`](#post-apicoursescourseidquestions) | Token + workspace + instructor asignado |
| `PATCH` | [`/api/courses/{courseId}/questions`](#patch-apicoursescourseidquestions) | Token + workspace + instructor asignado |
| `DELETE` | [`/api/courses/{courseId}/questions/{questionId}`](#delete-apicoursescourseidquestionsquestionid) | Token + workspace + instructor asignado |
| `POST` | [`/api/courses/{courseId}/modules/{moduleId}/file`](#post-apicoursescourseidmodulesmoduleidfile) | Token + workspace + instructor asignado |
| `POST` | [`/api/courses/{courseId}/modules/{moduleId}/file/confirm`](#post-apicoursescourseidmodulesmoduleidfileconfirm) | Token + workspace + instructor asignado |
| `GET` | [`/api/teams`](#get-apiteams) | Token + workspace + admin |
| `POST` | [`/api/teams`](#post-apiteams) | Token + workspace + admin |
| `PATCH` | [`/api/teams/assign-members`](#patch-apiteamsassign-members) | Token + workspace + admin |
| `PATCH` | [`/api/teams/remove-members`](#patch-apiteamsremove-members) | Token + workspace + admin |
| `GET` | [`/api/assignments/assignable-teams`](#get-apiassignmentsassignable-teams) | Token + workspace + admin |
| `POST` | [`/api/assignments`](#post-apiassignments) | Token + workspace + admin |
| `GET` | [`/api/dashboard/summary`](#get-apidashboardsummary) | Token + workspace + admin |
| `GET` | [`/api/dashboard/team-compliance`](#get-apidashboardteam-compliance) | Token + workspace + admin |
| `GET` | [`/api/dashboard/deadlines`](#get-apidashboarddeadlines) | Token + workspace + admin |
| `GET` | [`/api/metrics/collaborators/{userId}`](#get-apimetricscollaboratorsuserid) | Token + workspace + admin |
| `GET` | [`/api/metrics/teams/{teamId}`](#get-apimetricsteamsteamid) | Token + workspace + admin |

---

## Salud

### `GET /api/hello`

Mensaje de prueba con la versión desplegada. **Pública.**

**Respuesta `200 OK`**

```json
{
  "message": "Hola desde el backend",
  "version": "dev",
  "timestamp": "2026-10-24T15:30:00.000Z"
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `message` | string | Siempre `"Hola desde el backend"`. |
| `version` | string | Valor de `APP_VERSION`; `"dev"` si no está definida. |
| `timestamp` | string | Fecha y hora del servidor en ISO 8601 (UTC). |

### `GET /api/health`

Chequeo de vida del servicio. **Pública.** No consulta la base de datos.

**Respuesta `200 OK`**

```json
{ "status": "ok" }
```

### `GET /api/health/db`

Chequeo de la conexión con la base de datos. No pide token de acceso, pero exige el header `X-Health-Token` con el valor de la variable `HEALTH_TOKEN`. Lo usa el smoke test del deploy.

```
X-Health-Token: <HEALTH_TOKEN>
```

**Respuesta `200 OK`**

```json
{ "status": "ok" }
```

**Errores**

| Código | Body | Cuándo |
|---|---|---|
| `401` | `{ "message": "Unauthorized", "statusCode": 401 }` | Falta el header, no coincide o `HEALTH_TOKEN` no está definida. |
| `503` | `{ "status": "error" }` | La base no respondió a `SELECT 1` en 5 segundos o falló. El detalle queda en los logs. |

---

## Autenticación

### `POST /api/auth/login`

Valida las credenciales y entrega un token de acceso. **Pública.**

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `email` | string | Sí | Email válido. Se normaliza a minúsculas. |
| `password` | string | Sí | No vacío. |

```json
{
  "email": "ana.rojas@andes.example",
  "password": "contraseña-segura"
}
```

**Respuesta `200 OK`**

```json
{ "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
```

El token es un JWT con el id del usuario en `sub` y vence a los 30 minutos. No hay refresh token: al vencer hay que volver a iniciar sesión.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["email must be an email"]` | `email` falta o no es un email. |
| `400` | `["password should not be empty", "password must be a string"]` | `password` falta, está vacío o no es string. |
| `401` | `Credenciales inválidas` | No existe un usuario con ese email o la contraseña no coincide. Es el mismo mensaje en ambos casos. |

### `POST /api/auth/signup`

Crea una cuenta y entrega un token de acceso, sin necesidad de iniciar sesión después. **Pública.**

La cuenta nace sin workspaces: `GET /api/me/workspaces` devuelve `[]` hasta que un administrador la agregue con [`POST /api/workspaces/members`](#post-apiworkspacesmembers). No se verifica el correo.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `name` | string | Sí | No vacío. Se le quitan los espacios de los extremos. |
| `email` | string | Sí | Email válido. Se normaliza a minúsculas. Único. |
| `rut` | string | Sí | RUT válido (ver [Modelos compartidos](#modelos-compartidos)). Único. |
| `password` | string | Sí | Entre 8 y 72 caracteres. |

```json
{
  "name": "Pedro Fuentes",
  "email": "pedro.fuentes@andes.example",
  "rut": "18.567.890-K",
  "password": "contraseña-segura"
}
```

**Respuesta `201 Created`**

Devuelve el usuario creado y su token, igual al de `POST /api/auth/login`:

```json
{
  "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
  "name": "Pedro Fuentes",
  "email": "pedro.fuentes@andes.example",
  "rut": "18567890-K",
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["name should not be empty", ...]` | `name` falta, está vacío o no es string. |
| `400` | `["email must be an email"]` | `email` falta o no es un email. |
| `400` | `["rut debe ser un RUT válido con formato 12345678-K"]` | `rut` falta, tiene un formato inválido o el dígito verificador no corresponde. |
| `400` | `["password must be longer than or equal to 8 characters", ...]` | `password` falta, no es string o tiene menos de 8 caracteres. |
| `400` | `["password must be shorter than or equal to 72 characters"]` | `password` tiene más de 72 caracteres. |
| `409` | `Ya existe un usuario con ese email` | El email ya está registrado. |
| `409` | `Ya existe un usuario con ese rut` | El RUT ya está registrado. |

---

## Usuario actual

### `GET /api/me/workspaces`

Lista los workspaces donde el usuario autenticado tiene una membresía activa, con su rol, la cantidad de miembros y la compañía de cada uno. **Requiere token.** No pide `X-Workspace-Id`.

**Respuesta `200 OK`**

```json
[
  {
    "id": "0b6a1f9c-2d3e-4f5a-9b8c-7d6e5f4a3b2c",
    "name": "Andes - Obras",
    "role": "admin",
    "members": 12,
    "companyName": "Constructora Andes Demo",
    "createdAt": "2026-10-01"
  },
  {
    "id": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
    "name": "Andes - Oficina central",
    "role": "collaborator",
    "members": 4,
    "companyName": "Constructora Andes Demo",
    "createdAt": "2026-10-03"
  }
]
```

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | string (UUID) | Id del workspace. Es el valor que va en `X-Workspace-Id`. |
| `name` | string | Nombre del workspace. |
| `role` | string | Rol del usuario en ese workspace: `admin`, `instructor` o `collaborator`. |
| `members` | number | Cantidad de miembros activos del workspace, de cualquier rol. Incluye al usuario que consulta. |
| `companyName` | string | Nombre de la organización a la que pertenece el workspace. |
| `createdAt` | string | Día de creación del workspace, con formato `YYYY-MM-DD`. Se calcula en UTC, así que un workspace creado de noche en Chile puede figurar con el día siguiente. |

La lista viene ordenada por nombre del workspace. Si el usuario no tiene membresías activas, devuelve `[]`.

**Errores:** solo los [comunes de rutas protegidas](#errores-comunes).

### `GET /api/me/assignments`

Lista los cursos asignados al usuario autenticado en el workspace del header. **Requiere token y `X-Workspace-Id`.**

Incluye todas las asignaciones de la persona, también las de cursos que ya no tiene porque salió de todos los equipos que lo tenían. Esas vienen con `accessState: "revoked"` y conservan su avance. Ver [estado de una asignación](#modelos-compartidos).

**Respuesta `200 OK`**

```json
[
  {
    "assignmentId": "1",
    "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
    "courseVersionId": "8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d",
    "title": "Protección de datos personales",
    "status": "in_progress",
    "startedAt": "2026-10-20T12:00:00.000Z",
    "completedAt": null,
    "dueAt": "2026-10-31T02:59:00.000Z",
    "progressPercentage": 45,
    "accessState": "active",
    "canViewMaterials": true,
    "canTakeEvaluation": true,
    "completedOnTime": false
  }
]
```

| Campo | Tipo | Descripción |
|---|---|---|
| `assignmentId` | string | Id de la asignación. |
| `courseId` | string (UUID) | Id del curso. |
| `courseVersionId` | string (UUID) | Id de la versión asignada. |
| `title` | string | Título del curso. |
| `status` | string | `pending`, `in_progress` o `completed`. |
| `startedAt` | string \| null | Fecha de inicio en ISO 8601 (UTC). `null` si no ha empezado. |
| `completedAt` | string \| null | Fecha de término en ISO 8601 (UTC). `null` si no está completada. |
| `dueAt` | string \| null | Plazo efectivo en ISO 8601 (UTC): el más lejano entre los equipos activos que le dan el curso. `null` si alguno de esos equipos no tiene plazo o si está revocada. |
| `progressPercentage` | number | Entero de 0 a 100: módulos completados sobre módulos de la versión. `0` si la versión no tiene módulos. |
| `accessState` | string | `active`, `overdue_read_only` (vencida sin completar: solo lectura) o `revoked` (sin equipo activo con el curso). |
| `canViewMaterials` | boolean | Puede abrir el curso, sus módulos y sus archivos. `false` solo si está revocada. |
| `canTakeEvaluation` | boolean | Puede rendir la evaluación: acceso `active`, no completada y con intentos disponibles. |
| `completedOnTime` | boolean | Completada en o antes del plazo, o completada sin plazo. |

La lista viene ordenada por el plazo efectivo, de menor a mayor, con las asignaciones sin plazo después y las revocadas al final. Si el usuario no tiene asignaciones, devuelve `[]`.

Una persona tiene como máximo una asignación por curso.

**Errores:** solo los [comunes de rutas de workspace](#errores-comunes).

### `GET /api/me/courses`

Lista los cursos del usuario autenticado en el workspace del header, según su rol en ese workspace. **Requiere token, `X-Workspace-Id` y ser `collaborator` o `instructor` activo del workspace.** La forma de la respuesta depende del rol.

| Rol | Cursos que devuelve |
|---|---|
| `instructor` | Los cursos donde es el instructor, en cualquier estado. |
| `collaborator` | Los cursos de sus equipos activos donde tiene su asignación, agrupados por estado. |
| `admin` | Ninguno: responde `403`. |

**Respuesta `200 OK` para un instructor**

```json
{
  "courses": [
    {
      "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "title": "Inducción de seguridad",
      "status": "published"
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `courses[].id` | string (UUID) | Id del curso. |
| `courses[].title` | string | Título del curso. |
| `courses[].status` | string | Estado del curso: `published` si alguna versión está publicada; si no, `draft` si alguna está en borrador; si no, `retired`. |

La lista viene ordenada por título, sin paginación. Si no hay cursos, devuelve `{ "courses": [] }`.

**Respuesta `200 OK` para un colaborador**

Un curso aparece mientras la persona sea miembro activo de algún equipo que lo tiene asignado y tenga su asignación del curso. Si sale de todos esos equipos, el curso deja de aparecer, aunque su asignación y su avance se conservan.

```json
{
  "completed": [],
  "inProgress": [
    {
      "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "title": "Inducción de seguridad",
      "status": "in_progress",
      "dueAt": "2026-12-01T16:36:15.771Z",
      "progressPercentage": 50,
      "blockedReason": null,
      "teams": [{ "id": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d", "name": "Cuadrilla Norte" }]
    }
  ],
  "blocked": []
}
```

| Grupo | Cursos |
|---|---|
| `completed` | Asignación `completed`. |
| `inProgress` | Asignación `pending` o `in_progress`, con plazo vigente e intentos disponibles. |
| `blocked` | No completados con el plazo vencido o con los intentos agotados. Se pueden abrir en modo lectura, pero no avanzar. |

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | string (UUID) | Id del curso. |
| `title` | string | Título del curso. |
| `status` | string | Estado de la asignación: `pending`, `in_progress` o `completed`. |
| `dueAt` | string \| null | Plazo efectivo, en UTC: el más lejano entre los equipos activos que le dan el curso. `null` si alguno de esos equipos no tiene plazo. |
| `progressPercentage` | number | Porcentaje de módulos completados, de 0 a 100. |
| `blockedReason` | string \| null | En `blocked`: `past_due` (plazo vencido) o `attempts_exhausted` (usó todos los intentos sin aprobar). `null` en los otros grupos. |
| `teams` | array | Equipos activos que le dan acceso al curso (`id`, `name`), ordenados por nombre. |

Cada grupo viene ordenado por plazo (los sin plazo al final) y luego por título. Si no hay cursos, los tres grupos vienen vacíos.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `403` | `Solo colaboradores e instructores tienen cursos propios` | El usuario es `admin` del workspace. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `PATCH /api/me`

Edita el nombre y el email de la cuenta del usuario autenticado. **Requiere token.** No usa `X-Workspace-Id`: la cuenta es la misma en todos los workspaces. La contraseña se cambia con [`PATCH /api/me/password`](#patch-apimepassword).

**Body:** todos opcionales, pero debe venir al menos uno. Las reglas son las mismas de [`POST /api/auth/signup`](#post-apiauthsignup).

| Campo | Tipo | Reglas |
|---|---|---|
| `name` | string | No vacío. Se le quitan los espacios de los extremos. |
| `email` | string | Email válido y no usado por otra cuenta. Se guarda en minúsculas y es el que se usa para iniciar sesión. |
El `rut` no se puede cambiar y la contraseña no se cambia aquí: si viene `rut` o `password`, responde `400`.

```json
{ "name": "Ana María Rojas" }
```

**Respuesta `200 OK`**

Devuelve el [usuario](#modelos-compartidos) actualizado:

```json
{
  "id": "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b",
  "name": "Ana María Rojas",
  "email": "ana.rojas@andes.example",
  "rut": "15234567-4"
}
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Envía al menos un campo para actualizar` | El body está vacío. |
| `400` | `["email must be an email", ...]` | Algún campo no cumple sus reglas. |
| `400` | `["property password should not exist"]` | Se envió `rut`, `password` u otro campo no documentado. |
| `409` | `Ya existe un usuario con ese email` | Otra cuenta ya usa ese email. |

También aplican los [errores comunes de rutas protegidas](#errores-comunes).

### `PATCH /api/me/password`

Cambia la contraseña del usuario autenticado, pidiendo la actual. **Requiere token.** No usa `X-Workspace-Id`.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `currentPassword` | string | Sí | La contraseña vigente. |
| `newPassword` | string | Sí | Entre 8 y 72 caracteres, igual que en [`POST /api/auth/signup`](#post-apiauthsignup). |

```json
{
  "currentPassword": "secreto123",
  "newPassword": "otra-clave-123"
}
```

**Respuesta `204 No Content`**, sin body. Desde ese momento solo sirve la contraseña nueva para iniciar sesión.

Cambiar la contraseña no invalida los tokens ya emitidos: siguen sirviendo hasta que vencen.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `La contraseña actual no es correcta` | `currentPassword` no coincide. No se cambia nada. |
| `400` | `["newPassword must be longer than or equal to 8 characters", ...]` | Falta un campo o `newPassword` no cumple sus reglas. |

Una contraseña actual incorrecta responde `400` y no `401`, para que el frontend no lo confunda con una sesión vencida.

También aplican los [errores comunes de rutas protegidas](#errores-comunes).

### `GET /api/me/metrics`

Métricas personales del usuario autenticado en el workspace del header: cuántos cursos tiene en cada estado y el avance de cada uno. **Requiere token y `X-Workspace-Id`.**

**Respuesta `200 OK`**

```json
{
  "summary": { "assigned": 3, "completed": 1, "overdueIncomplete": 1, "active": 1 },
  "courses": [
    {
      "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "courseVersionId": "8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d",
      "assignmentId": "1",
      "title": "Protección de datos personales",
      "state": "overdue_incomplete",
      "completedModules": 1,
      "totalModules": 2,
      "progressPercentage": 50,
      "dueAt": "2026-10-31T02:59:00.000Z"
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `summary` | object | Los [contadores](#modelos-compartidos) `assigned`, `completed`, `overdueIncomplete` y `active`. No cuentan las asignaciones revocadas y `assigned` es la suma de los otros tres. |
| `courses[].courseId` | string (UUID) | Id del curso. |
| `courses[].courseVersionId` | string (UUID) | Id de la versión asignada. |
| `courses[].assignmentId` | string | Id de la asignación. |
| `courses[].title` | string | Título del curso. |
| `courses[].state` | string | [Seguimiento](#modelos-compartidos): `completed`, `overdue_incomplete` o `active`. |
| `courses[].completedModules` | number | Módulos completados de la versión asignada. |
| `courses[].totalModules` | number | Módulos de la versión asignada. |
| `courses[].progressPercentage` | number | Entero de 0 a 100: `completedModules` sobre `totalModules`. `0` si la versión no tiene módulos. |
| `courses[].dueAt` | string \| null | Plazo efectivo en ISO 8601 (UTC). `null` si no tiene plazo. |

`courses` trae solo los cursos no revocados, ordenados por plazo (los sin plazo al final). Si el usuario no tiene asignaciones, devuelve los contadores en `0` y `courses: []`.

**Errores:** solo los [comunes de rutas de workspace](#errores-comunes).

---

## Avance del colaborador

El colaborador registra su avance módulo a módulo. Ambas rutas usan la asignación del usuario para el curso y exigen que el módulo sea de la versión asignada. Ninguna recibe body.

| Acción | Activa | Vencida sin completar (`overdue_read_only`) | Revocada |
|---|---|---|---|
| Abrir un módulo | Sí | Sí | `403` |
| Completar un módulo | Sí | `403` | `403` |

**Regla de completado:** una asignación pasa a `completed` cuando tiene todos los módulos de su versión completados (y la versión tiene al menos uno) y, si la versión tiene preguntas, un intento con `passed = true`. Se evalúa al completar un módulo y al aprobar la evaluación. Una vez completada, no vuelve atrás.

**Errores de la sección**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `courseId` o `moduleId` no es un UUID. |
| `403` | `No tienes acceso a este curso` | El usuario no tiene el curso asignado, o el curso no existe. |
| `403` | `Ya no tienes acceso a este curso` | La asignación está revocada: ya no es miembro activo de ningún equipo con el curso. |
| `404` | `El módulo no pertenece a la versión del curso que tienes asignada` | El módulo no existe o es de otra versión del curso. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/me/courses/{courseId}/modules/{moduleId}/open`

Registra que el colaborador abrió un módulo.

- La primera vez crea el avance del módulo con su fecha de inicio. Las siguientes no cambian nada.
- Si la asignación estaba `pending`, pasa a `in_progress` y guarda `startedAt`.
- Se permite con la asignación vencida, para que pueda revisar el material.

**Respuesta `204 No Content`**, sin body.

**Errores:** solo los [de la sección](#avance-del-colaborador).

### `POST /api/me/courses/{courseId}/modules/{moduleId}/complete`

Marca un módulo como completado y revisa si el curso quedó completado.

- Guarda la fecha de término del módulo. Si ya estaba completado, la conserva.
- Si la asignación estaba `pending`, pasa a `in_progress`.
- Aplica la [regla de completado](#avance-del-colaborador).
- Si el curso queda completado, emite su [certificado](#certificados) en la misma transacción.

**Respuesta `200 OK`**

```json
{ "progressPercentage": 100, "courseCompleted": true }
```

| Campo | Tipo | Descripción |
|---|---|---|
| `progressPercentage` | number | Entero de 0 a 100: módulos completados sobre módulos de la versión. |
| `courseCompleted` | boolean | `true` si la asignación quedó completada, en esta llamada o antes. |

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `403` | `El plazo del curso venció; solo puedes revisar el material` | La asignación venció sin completarse. |

También aplican los [errores de la sección](#avance-del-colaborador).

---

## Certificados

Cada asignación completada tiene un certificado. Se emite al completar el curso, aunque se haya completado después del plazo, y no cambia después:

- `issuedAt` es la fecha en que se completó la asignación.
- `courseTitle` y el nombre de la persona se copian al emitir. Si después se renombra el curso o la persona, el certificado conserva los datos originales.
- El PDF no se guarda: se genera en cada descarga con esos datos, el nombre actual del workspace, la fecha en hora de Chile y el id del certificado.

**Contenido del PDF:** una página A4 horizontal con este texto:

```text
CERTIFICADO
DE FINALIZACIÓN

Otorgado a:
{nombre}
Agradecemos su participación
Por haber completado el curso "{curso}", realizado como parte
del programa de formación de {workspace}.

{fecha} · ID: {id}
```

Si el nombre o el texto del curso son largos, se reduce su tamaño hasta que quepan. El nombre ocupa una línea y el texto del curso, hasta tres. Solo si no caben con el tamaño mínimo se cortan con `…`. En el texto del curso se acorta el título o el workspace, para conservar el resto de la frase. El certificado siempre tiene una página.

Las tres rutas muestran solo los certificados del usuario autenticado en el workspace del header. Un colaborador revocado sigue viendo y descargando los suyos. Un miembro desactivado no puede entrar al workspace, así que no ve ninguno.

**Nombre de archivo (`fileName`):** el título del curso sin tildes, en minúsculas, solo con letras `a-z`, números y guiones, con hasta 80 caracteres y la extensión `.pdf`. Si no queda ningún carácter válido, es `certificado.pdf`. Por ejemplo, `Inducción a Seguridad` queda como `induccion-a-seguridad.pdf`.

### `GET /api/me/certificates`

Lista los certificados del usuario, de forma paginada. **Requiere token y `X-Workspace-Id`.**

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `skip` | number | No | Entero mayor o igual a 0. Por defecto `0`. |
| `take` | number | No | Entero entre 1 y 100. Por defecto `20`. |

**Respuesta `200 OK`**

```json
{
  "certificates": [
    {
      "id": "6f1c2a4e-1b2c-4d5e-8f90-123456789abc",
      "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "courseTitle": "Inducción a Seguridad",
      "issuedAt": "2026-10-25T12:00:00.000Z",
      "fileName": "induccion-a-seguridad.pdf"
    }
  ],
  "total": 1
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `certificates[].id` | string (UUID) | Id del certificado. Se usa para descargarlo. |
| `certificates[].courseId` | string (UUID) | Id del curso. |
| `certificates[].courseTitle` | string | Título del curso al emitir el certificado. |
| `certificates[].issuedAt` | string | Fecha de emisión en ISO 8601 (UTC). |
| `certificates[].fileName` | string | [Nombre del archivo](#certificados) al descargarlo. |
| `total` | number | Cantidad de certificados del usuario, sin considerar `skip` ni `take`. |

La lista viene ordenada del más reciente al más antiguo. Si el usuario no tiene certificados, devuelve `{ "certificates": [], "total": 0 }`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["skip must not be less than 0", ...]` | `skip` no es un entero mayor o igual a 0. |
| `400` | `["take must not be greater than 100", ...]` | `take` no es un entero entre 1 y 100. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `GET /api/me/certificates/{certificateId}/download`

Descarga un certificado en PDF. **Requiere token y `X-Workspace-Id`.**

**Respuesta `200 OK`**: el PDF, con estos headers:

```
Content-Type: application/pdf
Content-Disposition: attachment; filename*=UTF-8''induccion-a-seguridad.pdf
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `certificateId` no es un UUID. |
| `404` | `Certificado no encontrado` | El certificado no existe, es de otra persona o es de otro workspace. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/me/certificates/download`

Descarga varios certificados en un ZIP, con un PDF por certificado. **Requiere token y `X-Workspace-Id`.**

**Body**

```json
{ "certificateIds": ["6f1c2a4e-1b2c-4d5e-8f90-123456789abc"] }
```

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `certificateIds` | string[] | Sí | Entre 1 y 50 UUID, sin repetir. |

**Respuesta `200 OK`**: el ZIP, con estos headers:

```
Content-Type: application/zip
Content-Disposition: attachment; filename*=UTF-8''certificados.zip
```

Cada PDF lleva su [nombre de archivo](#certificados). Si dos certificados tienen el mismo nombre, se numeran: `induccion.pdf`, `induccion-2.pdf`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["certificateIds should not be empty"]` | La lista está vacía. |
| `400` | `["certificateIds must contain no more than 50 elements"]` | Hay más de 50 ids. |
| `400` | `["All certificateIds's elements must be unique"]` | Hay ids repetidos. |
| `400` | `["each value in certificateIds must be a UUID"]` | Algún id no es un UUID. |
| `404` | `Certificado no encontrado` | Alguno no existe, es de otra persona o es de otro workspace. No se descarga ninguno. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

---

## Workspace activo

### `GET /api/workspaces/context`

Entrega el usuario autenticado y el workspace del header, para la cabecera de los homes. **Requiere token y `X-Workspace-Id`.**

**Respuesta `200 OK`**

```json
{
  "user": { "id": "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b", "name": "Catalina Morales" },
  "workspace": { "id": "0b6a1f9c-2d3e-4f5a-9b8c-7d6e5f4a3b2c", "name": "Capacitación interna" }
}
```

**Errores:** solo los [comunes de rutas de workspace](#errores-comunes).

### `GET /api/workspaces/members`

Lista los miembros del workspace del header, de forma paginada. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.**

**Sin filtros devuelve a todos los miembros, activos e inactivos.** Quien consulta acota la búsqueda con `role` y `status`.

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `role` | string | No | `admin`, `instructor` o `collaborator`. |
| `status` | string | No | `active` o `inactive`: estado de la membresía en el workspace. |
| `skip` | number | No | Entero mayor o igual a 0. Por defecto `0`. |
| `take` | number | No | Entero entre 1 y 100. Por defecto `20`. |

```
GET /api/workspaces/members?role=instructor&status=active&skip=0&take=20
```

**Respuesta `200 OK`**

```json
{
  "members": [
    {
      "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
      "name": "Pedro Fuentes",
      "email": "pedro.fuentes@andes.example",
      "rut": "18567890-K",
      "role": "instructor",
      "status": "active"
    }
  ],
  "total": 1
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `members` | array | Página pedida. Cada elemento es un [usuario](#modelos-compartidos) con su `role` y `status` en el workspace. |
| `total` | number | Cantidad de miembros que cumplen los filtros, sin considerar `skip` ni `take`. |

La lista viene ordenada por nombre. Si ningún miembro cumple los filtros, devuelve `{ "members": [], "total": 0 }`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["role must be one of the following values: instructor, admin, collaborator"]` | `role` no es un rol válido. |
| `400` | `["status must be one of the following values: active, inactive"]` | `status` no es un estado válido. Distingue mayúsculas y no admite varios valores. |
| `400` | `["skip must not be less than 0", ...]` | `skip` no es un entero mayor o igual a 0. |
| `400` | `["take must not be greater than 100", ...]` | `take` no es un entero entre 1 y 100. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo del workspace pero no es `admin`. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `GET /api/workspaces/members/lookup`

Busca una cuenta por su RUT, por ejemplo para confirmar a la persona antes de agregarla con [`POST /api/workspaces/members`](#post-apiworkspacesmembers). **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.**

La búsqueda considera **todas las cuentas registradas**, no solo a los miembros del workspace. Encontrar a una persona no indica que pertenezca al workspace, y la ruta no crea ni modifica nada.

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `rut` | string | Sí | RUT válido. **A diferencia de otras rutas, solo se acepta en formato canónico** (`18567890-K`, sin puntos, con guion y dígito verificador en mayúscula). |

```
GET /api/workspaces/members/lookup?rut=18567890-K
```

**Respuesta `200 OK`**

Devuelve el [usuario](#modelos-compartidos):

```json
{
  "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
  "name": "Pedro Fuentes",
  "email": "pedro.fuentes@andes.example",
  "rut": "18567890-K"
}
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["rut debe ser un RUT válido con formato 12345678-K"]` | `rut` falta, no está en formato canónico o el dígito verificador no corresponde. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo del workspace pero no es `admin`. |
| `404` | `No existe un usuario con ese rut` | Ninguna cuenta tiene ese RUT. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/workspaces/members`

Agrega a un usuario ya registrado como miembro del workspace, buscándolo por su RUT. **Requiere token y ser `admin` activo del workspace.** Esta ruta no crea cuentas: cada persona se registra antes con [`POST /api/auth/signup`](#post-apiauthsignup).

Según el RUT, puede pasar lo siguiente:

| Situación | Resultado |
|---|---|
| No existe un usuario con ese RUT | `404`. |
| El usuario existe y no es miembro del workspace | Se crea la membresía con el `role` enviado. |
| El usuario existe y su membresía está inactiva | Se reactiva con el `role` enviado. |
| El usuario existe y ya es miembro activo | `409`. |

Cada alta queda registrada como evento de auditoría del workspace.

**Headers**

| Header | Requerido | Descripción |
|---|---|---|
| `Authorization` | Sí | `Bearer <accessToken>` |
| `X-Workspace-Id` | Sí | Workspace al que se agrega el miembro. |

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `rut` | string | Sí | RUT válido (ver [Modelos compartidos](#modelos-compartidos)). |
| `role` | string | No | `collaborator` o `instructor`. Por defecto `collaborator`. No se puede asignar `admin`. |

```json
{
  "rut": "18.567.890-K",
  "role": "instructor"
}
```

**Respuesta `201 Created`**

Devuelve el usuario agregado:

```json
{
  "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
  "name": "Pedro Fuentes",
  "email": "pedro.fuentes@andes.example",
  "rut": "18567890-K"
}
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["rut debe ser un RUT válido con formato 12345678-K"]` | `rut` falta, tiene un formato inválido o el dígito verificador no corresponde. |
| `400` | `["role must be one of the following values: collaborator, instructor"]` | `role` no es `collaborator` ni `instructor` (por ejemplo, `admin`). |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo del workspace pero no es `admin`. |
| `404` | `No existe un usuario con ese rut` | Ninguna cuenta tiene ese RUT. |
| `409` | `El usuario ya es miembro del workspace` | El usuario ya tiene una membresía activa en el workspace. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `DELETE /api/workspaces/members/{userId}`

Desactiva la membresía de una persona en el workspace. **Requiere token y ser `admin` activo del workspace.** Es un borrado lógico: la membresía queda con `status: inactive` y se guarda la fecha en `deactivatedAt`. No se borra la cuenta ni el historial.

- **Acceso:** desde ese momento la persona recibe `403` en las rutas del workspace y el workspace deja de aparecer en su [`GET /api/me/workspaces`](#get-apimeworkspaces). Su cuenta y sus otros workspaces no cambian.
- **Cursos:** si la persona era instructor de cursos del workspace, esos cursos quedan sin instructor (`instructor: null`), igual que con [`DELETE /api/courses/:courseId/instructor`](#delete-apicoursescourseidinstructor). Se registra un evento por curso. Hasta que se les asigne otro instructor, nadie puede editar su borrador ni publicarlos.
- **Reactivar:** [`POST /api/workspaces/members`](#post-apiworkspacesmembers) con su RUT reactiva la membresía con el `role` que se envíe.
- **Repetir:** si la membresía ya estaba inactiva, responde `204` sin cambios y mantiene la fecha original.
- **Auditoría:** cada desactivación queda registrada como evento del workspace.
- **Reactivar no devuelve los cursos:** al reactivar a la persona, sus cursos siguen sin instructor y hay que asignárselos de nuevo.

**Parámetros de ruta**

| Parámetro | Tipo | Descripción |
|---|---|---|
| `userId` | string (UUID) | Id del usuario, el mismo `id` de [`GET /api/workspaces/members`](#get-apiworkspacesmembers). |

**Respuesta `204 No Content`**, sin body.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `userId` no es un UUID. |
| `400` | `No puedes desactivar tu propia membresía` | El `userId` es el del admin que hace la solicitud. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo del workspace pero no es `admin`. |
| `404` | `El usuario no es miembro del workspace` | La persona no tiene membresía en este workspace, activa ni inactiva. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

---

## Cursos

### `GET /api/courses`

Lista los cursos del workspace del header, de forma paginada. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.**

**Sin filtros devuelve todos los cursos.** Quien consulta acota la búsqueda con `status` y `hasInstructor`, que se pueden combinar.

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `status` | string | No | `draft`, `published` o `retired`: estado del curso, calculado como se indica abajo. |
| `hasInstructor` | boolean | No | `true` para cursos con instructor y `false` para cursos sin instructor. Solo acepta esos dos valores, en minúsculas. |
| `skip` | number | No | Entero mayor o igual a 0. Por defecto `0`. |
| `take` | number | No | Entero entre 1 y 100. Por defecto `20`. |

```
GET /api/courses?status=draft&hasInstructor=false&skip=0&take=20
```

**Respuesta `200 OK`**

```json
{
  "courses": [
    {
      "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "title": "Inducción de seguridad",
      "status": "published",
      "instructor": {
        "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
        "name": "Pedro Fuentes",
        "status": "active"
      }
    },
    {
      "id": "7c6b5a49-3e2d-4f1a-9b8c-0d1e2f3a4b5c",
      "title": "Protección de datos personales",
      "status": "draft",
      "instructor": null
    }
  ],
  "total": 2
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `courses[].id` | string (UUID) | Id del curso. |
| `courses[].title` | string | Título del curso. |
| `courses[].status` | string | `published` si alguna versión está publicada; si no, `draft` si alguna está en borrador; si no, `retired`. |
| `courses[].instructor` | object \| null | Instructor del curso, o `null` si no tiene. |
| `courses[].instructor.status` | string | `active` o `inactive`: estado de su membresía en el workspace. Un instructor inactivo sigue apareciendo y cuenta para `hasInstructor=true`. |
| `total` | number | Cantidad de cursos que cumplen los filtros, sin considerar `skip` ni `take`. |

El filtro `status` usa el mismo cálculo que el campo de la respuesta: un curso con una versión publicada y otra en borrador aparece solo con `status=published`.

La lista viene ordenada por título. Si ningún curso cumple los filtros, devuelve `{ "courses": [], "total": 0 }`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["status must be one of the following values: draft, published, retired"]` | `status` no es un estado válido. Distingue mayúsculas y no admite varios valores. |
| `400` | `["hasInstructor must be a boolean value"]` | `hasInstructor` no es `true` ni `false`. |
| `400` | `["skip must not be less than 0", ...]` | `skip` no es un entero mayor o igual a 0. |
| `400` | `["take must not be greater than 100", ...]` | `take` no es un entero entre 1 y 100. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/courses`

Crea un curso en el workspace del header junto con su versión 1, vacía y en estado `draft`. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.** La creación del curso y la de la versión quedan registradas como dos eventos de auditoría.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `title` | string | Sí | No vacío. Se le quitan los espacios de los extremos. Único dentro del workspace. |
| `description` | string | No | Hasta 2000 caracteres. Se le quitan los espacios de los extremos. El instructor la puede editar después. |
| `passingScore` | number | Sí | Puntaje de aprobación de la versión. Entre 0 y 100, con hasta 2 decimales. |
| `maxAttempts` | number | No | Máximo de intentos de la evaluación. Entero mayor o igual a 1. Si se omite, no hay límite. |

```json
{
  "title": "Inducción de seguridad",
  "description": "Normas básicas de prevención de riesgos.",
  "passingScore": 70,
  "maxAttempts": 3
}
```

**Respuesta `201 Created`**

```json
{
  "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "title": "Inducción de seguridad"
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | string (UUID) | Id del curso. |
| `title` | string | Título del curso. |

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["title should not be empty", ...]` | `title` falta, está vacío o no es string. |
| `400` | `["passingScore must not be greater than 100", ...]` | `passingScore` falta, no es un número (por ejemplo, `"70"`), está fuera de 0 a 100 o tiene más de 2 decimales. |
| `400` | `["maxAttempts must not be less than 1", ...]` | `maxAttempts` no es un entero mayor o igual a 1. |
| `400` | `["description must be shorter than or equal to 2000 characters"]` | `description` no es string o supera los 2000 caracteres. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |
| `409` | `Ya existe un curso con ese título en el workspace` | Otro curso del workspace tiene el mismo título. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/courses/:courseId/instructor`

Asigna el instructor de un curso que aún no tiene uno, buscándolo por su RUT. Un curso tiene como máximo un instructor y esta ruta no permite reemplazarlo. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.** La asignación queda registrada como evento de auditoría del curso.

**Parámetros de ruta**

| Parámetro | Tipo | Descripción |
|---|---|---|
| `courseId` | string (UUID) | Curso del workspace del header. |

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `instructorRut` | string | Sí | RUT de un `instructor` activo del workspace. **A diferencia de otras rutas, solo se acepta en formato canónico** (`18567890-K`, sin puntos, con guion y dígito verificador en mayúscula). |

```json
{
  "instructorRut": "18567890-K"
}
```

**Respuesta `201 Created`**

```json
{
  "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "instructor": {
    "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
    "name": "Pedro Fuentes"
  }
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `courseId` | string (UUID) | Id del curso. |
| `instructor.id` | string (UUID) | Id de usuario del instructor. |
| `instructor.name` | string | Nombre del instructor. |

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `courseId` no es un UUID. |
| `400` | `["instructorRut debe ser un RUT válido con formato 12345678-K"]` | `instructorRut` falta, no está en formato canónico o el dígito verificador no corresponde. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |
| `403` | `Solo se pueden agregar instructores del workspace a este cargo` | La persona del RUT no pertenece al workspace, no tiene rol `instructor` o su membresía está inactiva. |
| `404` | `El curso o instructor seleccionado no existe` | El curso no existe, pertenece a otro workspace o ninguna cuenta tiene ese RUT. |
| `409` | `Ya hay un instructor en este curso` | El curso ya tiene instructor, incluso si otra solicitud lo asignó al mismo tiempo. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `DELETE /api/courses/:courseId/instructor`

Quita al instructor del curso. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.** Sin body.

- **Qué cambia:** el curso queda sin instructor (`instructor: null` en [`GET /api/courses`](#get-apicourses)), y la acción queda registrada como evento de auditoría con el email del instructor.
- **Qué no cambia:** la persona sigue siendo instructor activo del workspace. Pierde el acceso a este curso: deja de verlo en [`GET /api/me/courses`](#get-apimecourses) y no lo puede editar.
- **Después:** el curso se puede asignar a otro instructor, o al mismo, con [`POST /api/courses/:courseId/instructor`](#post-apicoursescourseidinstructor). Mientras no tenga instructor, nadie puede editar su borrador ni publicarlo.

**Respuesta `204 No Content`**, sin body.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `courseId` no es un UUID. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |
| `404` | `No existe un curso con id <courseId> en este workspace` | El curso no existe o pertenece a otro workspace. |
| `409` | `El curso no tiene instructor` | El curso ya no tiene instructor, incluso si otra solicitud lo cambió al mismo tiempo. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

---

## Edición de cursos

El admin crea el curso y le asigna un instructor (rutas de [cursos](#cursos)). Desde ahí, **el instructor asignado** arma el curso: edita sus datos y su evaluación, agrega módulos con su archivo y preguntas con alternativas, y lo publica cuando está listo para asignar.

**Reglas**

- **Quién edita:** solo el instructor asignado al curso. El `admin`, los demás instructores y los colaboradores reciben `403`.
- **Quién lee** (`GET`): el instructor asignado y los colaboradores con una asignación del curso cuyo [estado](#modelos-compartidos) tiene `canViewMaterials`, es decir, que siguen siendo miembros activos de algún equipo que tiene el curso. Un plazo vencido no quita la lectura (`overdue_read_only`). Si el colaborador tiene asignaciones en dos versiones del curso, lee la que todavía puede ver. Los colaboradores no ven `isCorrect` en las preguntas ni `readiness` en el curso. El `admin` ve los cursos con [`GET /api/courses`](#get-apicourses).
- **Versión:** el curso tiene versiones (ver `status` en [`GET /api/courses`](#get-apicourses)). Solo se edita la versión en borrador (`draft`). Al [publicar](#post-apicoursescourseidpublish), el borrador pasa a `published` y el curso **ya no se puede editar**: cualquier escritura responde `409`.
- **Qué versión se lee:** el instructor lee el borrador o, si no hay, la versión publicada. Un colaborador lee la versión que tiene asignada.
- **Nombres:** estas rutas usan `name` para el curso y los módulos, como pidió el frontend, y `passingScore` para el puntaje de aprobación en todas partes. Las rutas anteriores de cursos (`GET` y `POST /api/courses`, `GET /api/me/courses`) siguen usando `title`. Es el mismo dato.
- **Validación:** los errores de body responden `400`, igual que en el resto de la API. `422` queda para archivos no permitidos y para publicar un curso incompleto.

**Errores de la sección**, además de los [errores comunes de rutas de workspace](#errores-comunes):

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | Un id de la ruta no es un UUID. |
| `403` | `Solo el instructor asignado puede editar este curso` | Escrituras: el usuario no es el instructor asignado. |
| `403` | `No tienes acceso a este curso` | Lecturas: el usuario no es el instructor asignado ni un colaborador con el curso asignado. |
| `403` | `Ya no tienes acceso a este curso` | Lecturas: el colaborador tuvo el curso, pero ya no es miembro activo de ningún equipo que lo tenga (`revoked`). |
| `404` | `No existe un curso con id <courseId> en este workspace` | El curso no existe o es de otro workspace. |
| `409` | `El curso ya está publicado y no se puede editar` | Escrituras sobre un curso que no tiene borrador. |

### `GET /api/courses/{courseId}`

Datos del curso, su estado y lo que falta para publicarlo.

**Respuesta `200 OK`**

```json
{
  "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "name": "Intro to Databases",
  "description": "Relational modeling, SQL and indexing.",
  "updatedAt": "2026-11-01T17:30:00.000Z",
  "status": "draft",
  "instructor": { "id": "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f", "name": "Pedro Fuentes" },
  "readiness": {
    "ready": false,
    "missing": ["El módulo \"Normativa\" no tiene archivo", "Agrega al menos una pregunta"]
  }
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | string | Nombre del curso (el `title` de las otras rutas). |
| `description` | string \| null | Descripción, o `null` si no tiene. |
| `updatedAt` | string | Último cambio a los datos o a la evaluación del curso. |
| `status` | string | Estado del curso, calculado como en [`GET /api/courses`](#get-apicourses). |
| `instructor` | object \| null | Instructor asignado. |
| `readiness` | object \| null | Solo para el instructor. `null` si el curso ya no tiene borrador. |
| `readiness.ready` | boolean | `true` si el curso cumple los [requisitos para publicar](#post-apicoursescourseidpublish). |
| `readiness.missing` | string[] | Lo que falta, en el orden en que se muestra. Vacío si `ready` es `true`. |

**Errores:** solo los [de la sección](#edición-de-cursos), más `404` `El curso no tiene una versión disponible` si el curso solo tiene versiones retiradas.

### `PATCH /api/courses/{courseId}`

Edita los datos del curso y su evaluación. Queda registrado como evento de auditoría.

**Body:** todos opcionales, pero debe venir al menos uno.

| Campo | Tipo | Reglas |
|---|---|---|
| `name` | string | No vacío. Se le quitan los espacios de los extremos. Único dentro del workspace. |
| `description` | string \| null | Hasta 2000 caracteres. `null` la borra. |
| `passingScore` | number | Puntaje de aprobación. Entre 0 y 100, con hasta 2 decimales. |
| `maxAttempts` | number \| null | Máximo de intentos. Entero mayor o igual a 1. `null` deja la evaluación sin límite. |

```json
{
  "name": "Intro to Databases",
  "description": "Relational modeling, SQL and indexing.",
  "maxAttempts": 3,
  "passingScore": 40
}
```

**Respuesta `200 OK`:** el curso, igual que en [`GET /api/courses/{courseId}`](#get-apicoursescourseid).

`name` y `description` se pueden cambiar aunque el curso esté publicado. `passingScore` y `maxAttempts` necesitan el borrador: si no hay, responde `409`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Envía al menos un campo para actualizar` | El body está vacío. |
| `400` | `["passingScore must not be greater than 100", ...]` | Algún campo no cumple sus reglas, o viene un campo extra (por ejemplo `title`). |
| `409` | `Ya existe un curso con ese título en el workspace` | Otro curso del workspace tiene ese nombre. |

También aplican los [errores de la sección](#edición-de-cursos).

### `GET /api/courses/{courseId}/evaluation`

Datos de la evaluación final.

**Respuesta `200 OK`**

```json
{
  "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "maxAttempts": 3,
  "passingScore": 40
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `maxAttempts` | number \| null | Máximo de intentos, o `null` si no hay límite. |
| `passingScore` | number | Puntaje de aprobación, entre 0 y 100. Es el mismo campo que se envía en el `PATCH`. |

**Errores:** solo los [de la sección](#edición-de-cursos).

### `POST /api/courses/{courseId}/evaluation/attempts`

El colaborador rinde la evaluación: envía una alternativa por cada pregunta y el backend la corrige en el momento. Cada envío consume un intento, apruebe o no. Las preguntas se obtienen de [`GET .../questions`](#get-apicoursescourseidquestions), que no muestra cuál es la correcta.

**Requisitos**
- Ser colaborador con el curso asignado y estar en un equipo activo que lo tenga.
- Tener todos los módulos completos.
- No haber aprobado antes, que el plazo no haya vencido y que queden intentos.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `answers` | array | Sí | Una respuesta por **cada** pregunta de la evaluación, sin repetir pregunta. |
| `answers[].questionId` | uuid | Sí | Una pregunta del curso. |
| `answers[].optionId` | uuid | Sí | Una alternativa de esa pregunta. |

```json
{
  "answers": [
    { "questionId": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", "optionId": "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e" }
  ]
}
```

**Respuesta `201 Created`**

```json
{
  "attemptNumber": 1,
  "score": 66.67,
  "passed": true,
  "passingScore": 60,
  "attemptsLeft": 2
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `attemptNumber` | number | Número de este intento (1, 2, 3...). |
| `score` | number | Porcentaje de respuestas correctas, con 2 decimales. |
| `passed` | boolean | `true` si `score >= passingScore`. Al aprobar, el curso queda completado y se emite el certificado. |
| `attemptsLeft` | number \| null | Intentos que quedan, o `null` si no hay límite. |

No se informa cuáles respuestas estaban correctas, y las respuestas elegidas no se guardan: solo el puntaje.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Debes responder cada pregunta de la evaluación exactamente una vez` | Falta una pregunta o viene una que no es del curso. |
| `400` | `La alternativa <optionId> no es de la pregunta <questionId>` | La alternativa no corresponde a esa pregunta. |
| `400` | `["answers no puede responder dos veces la misma pregunta", ...]` | Pregunta repetida o algún campo no cumple sus reglas. |
| `403` | `No tienes acceso a este curso` | No es colaborador o no tiene el curso asignado. |
| `403` | `Ya no tienes acceso a este curso` | Tuvo el curso, pero ya no está en un equipo activo que lo tenga. |
| `409` | `Debes completar todos los módulos antes de rendir la evaluación` | Le falta completar algún módulo. |
| `409` | `Ya aprobaste la evaluación de este curso` | Ya aprobó en un intento anterior. |
| `409` | `El plazo del curso venció; ya no puedes rendir la evaluación` | Pasó la fecha límite del curso. |
| `409` | `No te quedan intentos para rendir la evaluación` | Usó todos los intentos permitidos. |

### `POST /api/courses/{courseId}/publish`

Marca el curso como **listo para asignar**: el borrador pasa a `published`. Sin body. Queda registrado como evento de auditoría, y el admin ve el curso como `published` en [`GET /api/courses`](#get-apicourses).

**Requisitos** (los mismos que muestra `readiness`):

- El curso tiene instructor asignado.
- Tiene al menos un módulo, y todos tienen un archivo confirmado.
- Tiene al menos una pregunta, y cada una tiene al menos 2 alternativas y una correcta.

**Respuesta `200 OK`**

```json
{
  "id": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "status": "published",
  "publishedAt": "2026-11-01T18:00:00.000Z"
}
```

Desde ese momento el curso se puede asignar con [`POST /api/assignments`](#post-apiassignments) y ya no se puede editar.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `409` | `El curso ya está publicado y no se puede editar` | No hay borrador, incluso si otra solicitud lo publicó al mismo tiempo. |
| `422` | `["El módulo \"Normativa\" no tiene archivo", ...]` | Falta algún requisito. `message` es un arreglo con todo lo que falta. |

También aplican los [errores de la sección](#edición-de-cursos).

### `GET /api/courses/{courseId}/modules`

Módulos del curso, ordenados por `position`.

**Respuesta `200 OK`**

```json
[
  {
    "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
    "name": "Módulo 1: Modelo relacional",
    "position": 1,
    "file": {
      "name": "module-1.pdf",
      "mimeType": "application/pdf",
      "size": 482113,
      "url": "https://storage.googleapis.com/...",
      "previewUrl": "https://storage.googleapis.com/..."
    }
  }
]
```

| Campo | Tipo | Descripción |
|---|---|---|
| `position` | number | Orden del módulo. Puede tener huecos si se borraron módulos (1, 3, 4). |
| `file` | object \| null | El [modelo `file`](#archivo-de-un-módulo), o `null` si el módulo todavía no tiene archivo confirmado. |

Si no hay módulos, devuelve `[]`.

**Errores:** solo los [de la sección](#edición-de-cursos).

### `POST /api/courses/{courseId}/modules`

Agrega un módulo al final del curso. Va en JSON, **sin archivo**: el archivo se sube después con [`POST .../file`](#archivo-de-un-módulo).

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `name` | string | Sí | No vacío, hasta 200 caracteres. Se le quitan los espacios de los extremos. |

```json
{ "name": "Módulo 1: Modelo relacional" }
```

**Respuesta `201 Created`:** el módulo, como en [`GET .../modules`](#get-apicoursescourseidmodules), con `file: null`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["name should not be empty", ...]` | `name` falta, está vacío, es muy largo, o viene un campo extra (por ejemplo `file`). |
| `409` | `Otro cambio ocurrió al mismo tiempo, reintenta` | Otra solicitud agregó un módulo en el mismo instante. Basta con reintentar. |

También aplican los [errores de la sección](#edición-de-cursos).

### `PATCH /api/courses/{courseId}/modules/{moduleId}`

Renombra un módulo. Para cambiar su archivo se usa [`POST .../file`](#archivo-de-un-módulo).

**Body:** `{ "name": "..." }`, con las mismas reglas que al crearlo.

**Respuesta `200 OK`:** el módulo con su archivo.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["name should not be empty", ...]` | `name` no cumple sus reglas. |
| `404` | `No existe un módulo con id <moduleId> en este curso` | El módulo no existe o no es del borrador de este curso. |

También aplican los [errores de la sección](#edición-de-cursos).

### `DELETE /api/courses/{courseId}/modules/{moduleId}`

Borra un módulo y su archivo. Sin body. Los demás módulos mantienen su `position`.

**Respuesta `204 No Content`**, sin body.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `404` | `No existe un módulo con id <moduleId> en este curso` | El módulo no existe o no es del borrador de este curso. |

También aplican los [errores de la sección](#edición-de-cursos).

### `GET /api/courses/{courseId}/questions`

Preguntas de la evaluación final, ordenadas por `position`, con sus alternativas en orden.

**Respuesta `200 OK`**

```json
[
  {
    "id": "8f7e6d5c-4b3a-4291-8f0e-1d2c3b4a5f6e",
    "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
    "prompt": "Which SQL clause filters grouped rows?",
    "position": 1,
    "options": [
      { "id": "0a1b2c3d-...", "content": "WHERE", "isCorrect": false },
      { "id": "1b2c3d4e-...", "content": "HAVING", "isCorrect": true },
      { "id": "2c3d4e5f-...", "content": "ORDER BY", "isCorrect": false }
    ]
  }
]
```

Para un colaborador, las alternativas vienen sin `isCorrect`: `{ "id": "...", "content": "WHERE" }`. Si no hay preguntas, devuelve `[]`.

**Errores:** solo los [de la sección](#edición-de-cursos).

### `POST /api/courses/{courseId}/questions`

Agrega una pregunta al final de la evaluación, con sus alternativas.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `prompt` | string | Sí | No vacío, hasta 1000 caracteres. |
| `options` | array | Sí | Entre 2 y 10 alternativas, con **exactamente una** correcta. Se guardan en el orden enviado. |
| `options[].content` | string | Sí | No vacío, hasta 500 caracteres. |
| `options[].isCorrect` | boolean | Sí | `true` en la alternativa correcta. |

```json
{
  "prompt": "Which SQL clause filters grouped rows?",
  "options": [
    { "content": "WHERE", "isCorrect": false },
    { "content": "HAVING", "isCorrect": true },
    { "content": "ORDER BY", "isCorrect": false }
  ]
}
```

**Respuesta `201 Created`:** la pregunta, como en [`GET .../questions`](#get-apicoursescourseidquestions), con `isCorrect`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["options debe tener exactamente una opción correcta"]` | Ninguna o más de una alternativa tiene `isCorrect: true`. |
| `400` | `["options must contain at least 2 elements", ...]` | Menos de 2 o más de 10 alternativas, o algún campo no cumple sus reglas. |
| `409` | `Otro cambio ocurrió al mismo tiempo, reintenta` | Otra solicitud agregó una pregunta en el mismo instante. Basta con reintentar. |

También aplican los [errores de la sección](#edición-de-cursos).

### `PATCH /api/courses/{courseId}/questions`

Edita una o más preguntas del borrador en una sola operación. Se puede mandar la evaluación completa aunque no todo haya cambiado: el backend compara cada pregunta con lo guardado y solo escribe lo distinto.

- Si cambia `prompt`, se actualiza el enunciado.
- Si cambia cualquier alternativa (contenido, cuál es correcta, orden o cantidad), se reemplazan **todas** las alternativas de esa pregunta, así que sus `id` cambian. Si no cambian, conservan sus `id`.
- Las preguntas que no vienen en el body quedan como están. No cambia el orden de las preguntas.
- Es todo o nada: si una pregunta falla, no se guarda ninguna.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `questions` | array | Sí | Al menos una pregunta, sin `id` repetidos. |
| `questions[].id` | uuid | Sí | Una pregunta del borrador de este curso. |
| `questions[].prompt` | string | Sí | Igual que en [`POST`](#post-apicoursescourseidquestions). |
| `questions[].options` | array | Sí | Igual que en [`POST`](#post-apicoursescourseidquestions): la lista completa, en orden. |

```json
{
  "questions": [
    {
      "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      "prompt": "Which SQL clause filters grouped rows?",
      "options": [
        { "content": "WHERE", "isCorrect": false },
        { "content": "HAVING", "isCorrect": true }
      ]
    }
  ]
}
```

**Respuesta `200 OK`:** todas las preguntas del borrador, como en [`GET .../questions`](#get-apicoursescourseidquestions), con `isCorrect`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["questions no puede repetir el id de una pregunta"]` | Dos preguntas traen el mismo `id`. |
| `400` | `["questions.0.options debe tener exactamente una opción correcta", ...]` | Alguna pregunta no cumple las reglas de [`POST`](#post-apicoursescourseidquestions). |
| `404` | `No existe una pregunta con id <id> en este curso` | Algún `id` no existe o no es del borrador de este curso. |
| `409` | `Otro cambio ocurrió al mismo tiempo, reintenta` | Otra solicitud cambió las alternativas en el mismo instante. Basta con reintentar. |

También aplican los [errores de la sección](#edición-de-cursos).

### `DELETE /api/courses/{courseId}/questions/{questionId}`

Borra una pregunta y sus alternativas. Sin body.

**Respuesta `204 No Content`**, sin body.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `404` | `No existe una pregunta con id <questionId> en este curso` | La pregunta no existe o no es del borrador de este curso. |

También aplican los [errores de la sección](#edición-de-cursos).

---

## Archivo de un módulo

Cada módulo tiene **un archivo** (PDF, documento, imagen o video). El archivo no pasa por el backend: el navegador lo sube directo a Cloud Storage con una URL firmada. Por eso la subida tiene tres pasos:

1. **Pedir la subida.** `POST .../file` con el nombre, el tipo y el tamaño del archivo. El backend valida y devuelve una URL de subida.
2. **Subir el archivo.** `PUT` a esa URL, con el archivo como body. Va directo a Cloud Storage: **no lleva** `Authorization` ni `X-Workspace-Id`.
3. **Confirmar.** `POST .../file/confirm`. El backend revisa que el archivo llegó con el tamaño y el tipo declarados, y lo deja disponible.

```js
const { upload } = await api.post(`/courses/${courseId}/modules/${moduleId}/file`, {
  fileName: file.name,
  mimeType: file.type,
  sizeBytes: file.size,
});

await fetch(upload.url, { method: upload.method, headers: upload.headers, body: file });

const moduleFile = await api.post(`/courses/${courseId}/modules/${moduleId}/file/confirm`);
```

Para mostrar una barra de progreso, usen `XMLHttpRequest` con `upload.onprogress` en el paso 2.

**Reglas**

- **Quiénes:** solo el instructor asignado al curso. Ver [edición de cursos](#edición-de-cursos).
- **Versión del curso:** solo se puede cambiar el archivo de módulos cuya versión del curso está en borrador (`draft`).
- **Reemplazo:** si el módulo ya tenía archivo, el anterior se borra al confirmar el nuevo. Hasta entonces el anterior sigue disponible.
- **Header del `PUT`:** hay que enviar exactamente los `headers` que devuelve el paso 1. Si el `Content-Type` cambia, Cloud Storage responde `403`.
- **Vencimiento:** la URL de subida dura **15 minutos**. Si vence, se pide otra con el paso 1.
- **Subidas abandonadas:** si se pide la subida y nunca se confirma, el archivo no aparece en ningún lado. Se borra al pedir una nueva subida para el mismo módulo, una vez vencida su URL (15 minutos), o al confirmar otro archivo.

**Tipos permitidos**

| Tipo | `mimeType` | Extensión | Máximo |
|---|---|---|---|
| PDF | `application/pdf` | `.pdf` | 20 MB |
| Word | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | `.docx` | 20 MB |
| Excel | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `.xlsx` | 20 MB |
| PowerPoint | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | `.pptx` | 20 MB |
| Imagen PNG | `image/png` | `.png` | 20 MB |
| Imagen JPG | `image/jpeg` | `.jpg`, `.jpeg` | 20 MB |
| Video MP4 | `video/mp4` | `.mp4` | 200 MB |
| Video WebM | `video/webm` | `.webm` | 200 MB |

La extensión del nombre tiene que calzar con el `mimeType`. Las mayúsculas en la extensión no importan.

**Modelo `file`**

Es la forma en que se devuelve el archivo de un módulo:

```json
{
  "name": "Política de prevención.pdf",
  "mimeType": "application/pdf",
  "size": 482113,
  "url": "https://storage.googleapis.com/...",
  "previewUrl": "https://storage.googleapis.com/..."
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `url` | string | URL firmada que **descarga** el archivo con su nombre original. Úsenla en el botón "Descargar". |
| `previewUrl` | string \| null | URL firmada que **abre** el archivo en el navegador. Úsenla en `<iframe>`, `<img>` o `<video>`. |

- `previewUrl` viene en PDF, PNG, JPG, MP4 y WebM.
- En Word, Excel y PowerPoint viene `null`, porque el navegador no los muestra. En esos casos, oculten "Ver" y dejen solo "Descargar".
- Las dos URLs duran **10 minutos**. Si vencen, se vuelve a pedir el módulo.

### `POST /api/courses/{courseId}/modules/{moduleId}/file`

Pide la subida de un archivo para el módulo.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `fileName` | string | Sí | No vacío, hasta 255 caracteres. Se guarda sin carpetas ni caracteres de control. |
| `mimeType` | string | Sí | Uno de los [tipos permitidos](#archivo-de-un-módulo). Usen `file.type`. |
| `sizeBytes` | integer | Sí | Mayor que 0 y dentro del máximo del tipo. Usen `file.size`. |

```json
{ "fileName": "Política de prevención.pdf", "mimeType": "application/pdf", "sizeBytes": 482113 }
```

**Respuesta `201 Created`**

```json
{
  "upload": {
    "url": "https://storage.googleapis.com/...",
    "method": "PUT",
    "headers": { "Content-Type": "application/pdf" },
    "expiresAt": "2026-11-01T12:15:00.000Z"
  }
}
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `courseId` o `moduleId` no es un UUID. |
| `400` | `["sizeBytes must be a positive number", ...]` | Falta un campo, no tiene el tipo correcto o viene un campo extra. |
| `403` | `Solo el instructor asignado puede editar este curso` | El usuario no es el instructor asignado al curso (incluye al `admin`). |
| `404` | `No existe un curso con id <courseId> en este workspace` | El curso no existe o es de otro workspace. |
| `404` | `No existe un módulo con id <moduleId> en este curso` | El módulo no existe, no es de ese curso o el curso es de otro workspace. |
| `409` | `Solo se puede cambiar el material de versiones en borrador` | La versión del curso no está en `draft`. |
| `413` | `El archivo supera el máximo de 20 MB para este tipo` | `sizeBytes` supera el máximo del tipo (20 o 200 MB). |
| `422` | `Tipo de archivo no permitido. Se aceptan PDF, DOCX, XLSX, PPTX, PNG, JPG, MP4 y WEBM` | El tipo no está permitido o la extensión no calza con el `mimeType`. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/courses/{courseId}/modules/{moduleId}/file/confirm`

Confirma la última subida pedida para el módulo. Sin body.

**Respuesta `200 OK`:** el [modelo `file`](#archivo-de-un-módulo) del archivo confirmado.

Si se confirma dos veces, la segunda devuelve el archivo actual sin cambiar nada.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `courseId` o `moduleId` no es un UUID. |
| `403` | `Solo el instructor asignado puede editar este curso` | El usuario no es el instructor asignado al curso (incluye al `admin`). |
| `404` | `No existe un curso con id <courseId> en este workspace` | El curso no existe o es de otro workspace. |
| `404` | `No existe un módulo con id <moduleId> en este curso` | El módulo no existe, no es de ese curso o el curso es de otro workspace. |
| `409` | `No hay una subida pendiente para este módulo` | No se pidió una subida antes (paso 1) y el módulo no tiene archivo. |
| `409` | `El archivo todavía no se ha subido` | Se pidió la subida pero el `PUT` no llegó a Cloud Storage. Se puede reintentar después del `PUT`. |
| `422` | `El archivo subido no tiene el tamaño declarado. Vuelve a subirlo` | El archivo subido pesa distinto a `sizeBytes`. Se descarta: hay que volver al paso 1. |
| `422` | `El archivo subido no tiene el tipo declarado. Vuelve a subirlo` | El archivo subido tiene otro tipo. Se descarta: hay que volver al paso 1. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

**En desarrollo local** (`STORAGE_DRIVER=local`), las URLs de subida y descarga apuntan al propio backend (`/api/local-storage/...`) en vez de a Cloud Storage. El flujo es el mismo y el frontend no tiene que cambiar nada. La única diferencia es que un video con `previewUrl` puede no permitir adelantar en local.

---

## Equipos

Todas las rutas de esta sección **requieren token, `X-Workspace-Id` y ser `admin` activo del workspace**.

**Reglas de membresía**

- **Quiénes pueden ser miembros:** solo colaboradores (`collaborator`) activos del workspace. No se puede agregar a instructores, administradores ni miembros desactivados.
- **Ids repetidos:** si `membersIds` repite un id, se considera una sola vez.
- **Historial:** una persona puede salir de un equipo y volver. Al reincorporarse se crea una membresía nueva y la anterior se conserva con su fecha de salida.
- **Auditoría:** cada persona que entra a un equipo queda registrada como evento de auditoría, además del evento de creación del equipo.

**Errores de la sección**, además de los [errores comunes de rutas de workspace](#errores-comunes):

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["each value in membersIds must be a UUID"]` | Algún elemento de `membersIds` no es un UUID. |
| `400` | `["each value in membersIds must be a UUID", "membersIds must be an array"]` | `membersIds` viene pero no es un arreglo. |
| `400` | `Todos los miembros deben ser colaboradores activos del workspace` | Algún id no corresponde a un colaborador activo del workspace. No se crea ni modifica nada. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |

### `GET /api/teams`

Lista los equipos del workspace del header con sus miembros actuales.

**Sin filtros devuelve a los miembros activos e inactivos.** Quien consulta los acota con `status`.

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `status` | string | No | `active` o `inactive`: estado de la membresía en el workspace. |

```
GET /api/teams?status=active
```

**Respuesta `200 OK`**

```json
{
  "teams": [
    {
      "id": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
      "name": "Ventas",
      "members": [
        {
          "id": "3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70",
          "name": "Ana Rojas",
          "status": "active"
        }
      ]
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `teams[].id` | string (UUID) | Id del equipo. |
| `teams[].name` | string | Nombre del equipo. |
| `teams[].members[].id` | string (UUID) | Id de usuario del miembro. |
| `teams[].members[].name` | string | Nombre del miembro. |
| `teams[].members[].status` | string | `active` o `inactive`: estado de la membresía en el workspace. |

- **Filtro:** `status` acota los miembros, no los equipos. Un equipo sin miembros que coincidan aparece con `members: []`.
- **Personas que salieron del equipo:** nunca aparecen, aunque no se use `status`.
- **Orden:** equipos y miembros vienen ordenados por nombre, sin paginación.
- **Sin equipos:** devuelve `{ "teams": [] }`.

**Errores**

Los de `membersIds` y `Todos los miembros...` de la sección no aplican a esta ruta.

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["status must be one of the following values: active, inactive"]` | `status` no es un estado válido. Distingue mayúsculas y no admite varios valores. |

### `POST /api/teams`

Crea un equipo en el workspace del header, opcionalmente con sus miembros.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `name` | string | Sí | No vacío. Se le quitan los espacios de los extremos. Único dentro del workspace. |
| `membersIds` | string[] (UUID) | No | Ids de usuario de los miembros iniciales. Si no viene, el equipo se crea vacío. |

```json
{
  "name": "Ventas",
  "membersIds": ["3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70", "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"]
}
```

**Respuesta `201 Created`**

```json
{
  "id": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
  "name": "Ventas",
  "members": ["3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70", "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | string (UUID) | Id del equipo. Es el `teamId` que usa `PATCH /api/teams/assign-members`. |
| `name` | string | Nombre del equipo. |
| `members` | string[] (UUID) | Ids de los miembros agregados, sin repetidos. |

**Errores**, además de los de la sección:

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["name should not be empty", ...]` | `name` falta, está vacío o no es string. |
| `409` | `Ya existe un equipo con ese nombre en el workspace` | Otro equipo del workspace tiene el mismo nombre. |

### `PATCH /api/teams/assign-members`

Agrega miembros a un equipo existente. Es idempotente: se puede enviar la lista completa de miembros sin efectos sobre quienes ya están.

| Situación de cada usuario | Resultado |
|---|---|
| Ya es miembro activo del equipo | No se modifica ni se registra nada. |
| Estuvo en el equipo y salió | Se reincorpora con una membresía nueva. Se registra como «reincorporado». |
| Nunca estuvo en el equipo | Se agrega. Se registra como «agregado». |

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `teamId` | string (UUID) | Sí | Equipo del workspace del header. |
| `membersIds` | string[] (UUID) | No | Ids de usuario a agregar. Si no viene o viene vacío, no se hace nada. |

```json
{
  "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
  "membersIds": ["3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70"]
}
```

**Respuesta `200 OK`** sin cuerpo.

**Errores**, además de los de la sección:

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["teamId must be a UUID"]` | `teamId` falta o no es un UUID. |
| `404` | `No existe un equipo con id <teamId>` | El equipo no existe o pertenece a otro workspace. |
| `409` | `Otro cambio simultáneo agregó a uno de los miembros al equipo` | Otra solicitud agregó a la misma persona al mismo tiempo. Reintentar la solicitud la deja en el estado esperado. |

### `PATCH /api/teams/remove-members`

Retira miembros de un equipo. La membresía no se borra: queda registrada la fecha de salida, como historial. Es idempotente: quien no es miembro activo del equipo se ignora.

**Efecto en los cursos:** las asignaciones de la persona no cambian (conserva su estado, avance e intentos), pero deja de acceder a los cursos que solo tenía por este equipo. Si otro equipo activo suyo tiene el mismo curso, mantiene el acceso por ese equipo. Si vuelve a entrar con [`PATCH /api/teams/assign-members`](#patch-apiteamsassign-members), recupera el acceso con el mismo seguimiento.

| Situación de cada usuario | Resultado |
|---|---|
| Es miembro activo del equipo | Se registra su salida. Se audita como «retirado». |
| Ya salió o nunca estuvo en el equipo | No se modifica ni se registra nada. |

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `teamId` | string (UUID) | Sí | Equipo del workspace del header. |
| `membersIds` | string[] (UUID) | Sí | Ids de usuario a retirar. Al menos uno. |

```json
{
  "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
  "membersIds": ["3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70"]
}
```

**Respuesta `200 OK`** sin cuerpo.

**Errores**, además de los de la sección:

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["teamId must be a UUID"]` | `teamId` falta o no es un UUID. |
| `400` | `["membersIds should not be empty", ...]` | `membersIds` falta, viene vacío o tiene elementos que no son UUID. |
| `404` | `No existe un equipo con id <teamId>` | El equipo no existe o pertenece a otro workspace. |

---

## Asignaciones

### `GET /api/assignments/assignable-teams`

Para la pantalla de asignar cursos: por cada curso con versión publicada, los equipos a los que se le puede asignar con [`POST /api/assignments`](#post-apiassignments). **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.**

Un equipo aparece en un curso si tiene al menos un colaborador activo y además:

| Caso | Condición |
|---|---|
| El equipo no tiene el curso | Siempre, aunque sus colaboradores ya lo tengan por otro equipo. |
| El equipo ya tiene el curso | Algún colaborador activo no tiene el curso (por ejemplo, se unió después) y el plazo del equipo es nulo o vence en 24 horas o más. |

**Respuesta `200 OK`**: un objeto cuyas claves son los ids de los cursos publicados. Un curso sin equipos asignables aparece con una lista vacía.

```json
{
  "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b": [
    {
      "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
      "name": "Cuadrilla Sur",
      "pendingMembersCount": 1,
      "hasCourse": true,
      "dueAt": "2026-12-01T16:36:15.771Z"
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `teamId` | string (UUID) | Id del equipo. |
| `name` | string | Nombre del equipo. |
| `pendingMembersCount` | number | Colaboradores activos del equipo que no tienen el curso. Puede ser `0` si el equipo no tiene el curso pero todos lo tienen por otro equipo. |
| `hasCourse` | boolean | `true` si el equipo ya tiene el curso: al asignar se completan los miembros que faltan y se usa su plazo. |
| `dueAt` | string \| null | Plazo que ya tiene el equipo, en UTC. `null` si no tiene el curso o no tiene plazo. |

Los equipos vienen ordenados por nombre.

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

### `POST /api/assignments`

Asigna un curso a un equipo, sobre la versión publicada del curso, y crea el seguimiento de sus miembros. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.**

**Curso del equipo:** la primera vez queda registrado que el equipo tiene el curso, con el plazo recibido. Un colaborador accede al curso mientras sea miembro activo de algún equipo que lo tenga. Si el equipo ya tenía el curso, la solicitud solo asigna a los colaboradores que aún no lo tienen (por ejemplo, alguien que se unió después), con el plazo que ya tiene el equipo: el `dueAt` recibido se ignora.

**A quiénes se asigna:** a los colaboradores (`collaborator`) activos que hoy están en el equipo. Instructores, administradores, miembros inactivos y personas que salieron del equipo no reciben la asignación ni cuentan en la respuesta.

Una persona tiene como máximo una asignación por curso, aunque pertenezca a varios equipos que lo tienen. Para cada colaborador del equipo pasa lo siguiente:

| Situación | Resultado |
|---|---|
| No tiene asignación del curso | Se crea la asignación en estado `pending`. |
| Ya tiene el curso, en cualquier estado y por cualquier equipo | Se omite y su asignación no cambia. Cuenta en `skippedAssignmentsCount`. |

Si el equipo recibe el curso o se crea al menos una asignación, queda registrado un evento de auditoría del curso.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `courseId` | string (UUID) | Sí | Curso del workspace del header, con una versión publicada. |
| `teamId` | string (UUID) | Sí | Equipo del workspace del header, con al menos un colaborador activo. |
| `dueAt` | string | No | Plazo en ISO 8601, con zona horaria (`Z` o un offset como `-03:00`), al menos 24 horas en el futuro. Si se omite, el curso no tiene plazo para el equipo. Se ignora si el equipo ya tenía el curso. |

```json
{
  "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
  "dueAt": "2026-12-01T16:36:15.771Z"
}
```

**Respuesta `201 Created`**

```json
{
  "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
  "dueAt": "2026-12-01T16:36:15.771Z",
  "createdAssignmentsCount": 2,
  "skippedAssignmentsCount": 1
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `courseId` | string (UUID) | Id del curso. |
| `teamId` | string (UUID) | Id del equipo. |
| `dueAt` | string \| null | Plazo del equipo para el curso, en UTC. `null` si no tiene plazo. |
| `createdAssignmentsCount` | number | Asignaciones creadas en esta solicitud. |
| `skippedAssignmentsCount` | number | Colaboradores del equipo que ya tenían el curso (por este u otro equipo). |

Si el equipo recibe el curso por primera vez y todos sus colaboradores ya lo tenían por otro equipo, responde `201` con `createdAssignmentsCount: 0`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["courseId must be a UUID"]` | `courseId` falta o no es un UUID. |
| `400` | `["teamId must be a UUID"]` | `teamId` falta o no es un UUID. |
| `400` | `["dueAt must be a valid ISO 8601 date string", ...]` | `dueAt` no es una fecha ISO 8601 válida. |
| `400` | `["dueAt debe indicar su zona horaria"]` | `dueAt` no termina en `Z` ni en un offset. |
| `400` | `El plazo debe estar al menos 24 horas en el futuro` | `dueAt` vence antes de 24 horas desde la solicitud. |
| `400` | `El equipo no tiene colaboradores activos` | Ningún miembro actual del equipo es un colaborador activo. |
| `400` | `El plazo del equipo vence en menos de 24 horas` | El equipo ya tenía el curso, faltan miembros por asignar y su plazo vence antes de 24 horas. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |
| `404` | `No existe un curso con id <courseId>` | El curso no existe o pertenece a otro workspace. |
| `404` | `No existe un equipo con id <teamId>` | El equipo no existe o pertenece a otro workspace. |
| `409` | `El curso no tiene una versión publicada` | El curso no tiene ninguna versión en estado `published`. |
| `409` | `El curso ya está asignado a todos los colaboradores del equipo` | El equipo ya tenía el curso y no falta nadie por asignar. |
| `409` | `Otra solicitud asignó el curso al equipo al mismo tiempo` | Dos solicitudes asignaron el mismo curso al mismo equipo a la vez. Basta con reintentar. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

---

## Dashboard de administración

Todas las rutas de esta sección **requieren token, `X-Workspace-Id` y ser `admin` activo del workspace**. Además de los [errores comunes de rutas de workspace](#errores-comunes), pueden responder:

| Código | `message` | Cuándo |
|---|---|---|
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |

### Regla de cumplimiento

El plazo de un curso lo define cada equipo que lo tiene. `compliancePercentage` usa la misma regla en el resumen y en cada equipo, pero cambia contra qué plazo se evalúa a cada persona:

| Endpoint | A quién evalúa | Contra qué plazo |
|---|---|---|
| Resumen | Cada asignación de una persona que es miembro activo de algún equipo con el curso | Su **plazo efectivo**: el más lejano entre esos equipos. Si alguno no tiene plazo, no se evalúa. |
| Por equipo | Cada miembro actual del equipo que tiene el curso, por este u otro equipo | El **plazo del equipo**. |

- **Población:** las evaluaciones cuyo plazo ya pasó al momento de la consulta. Los plazos futuros o sin plazo no se consideran.
- **Cumplidas:** las completadas con fecha de término menor o igual al plazo. Completar después del plazo no cuenta como cumplimiento.
- **Resultado:** cumplidas sobre población, multiplicado por 100 y redondeado al entero más cercano.
- **Sin población:** si nadie tiene un plazo vencido, el valor es `null` («Sin datos»).

Por eso una persona en dos equipos puede cumplir en uno y no en el otro: si termina el día 23 y los plazos son el 20 y el 25, cumple con el segundo equipo pero no con el primero, y en el resumen cuenta como cumplida porque su plazo efectivo es el 25.

El porcentaje global **no** es el promedio de los equipos: cada valor se calcula sobre su propia población.

### `GET /api/dashboard/summary`

Resumen del workspace del header.

**Respuesta `200 OK`**

```json
{
  "activeCourses": 12,
  "draftCourses": 3,
  "enrolledPeople": 148,
  "compliancePercentage": 76
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `activeCourses` | number | Cursos con al menos una versión publicada. |
| `draftCourses` | number | Cursos con al menos una versión en borrador. Un curso con una versión publicada y otra en borrador cuenta en ambas cifras. |
| `enrolledPeople` | number | Personas distintas con al menos una asignación en el workspace. |
| `compliancePercentage` | number \| null | Cumplimiento global de plazos, de 0 a 100. Ver [regla de cumplimiento](#regla-de-cumplimiento). |

Todos los valores se leen en una misma transacción, así que son coherentes entre sí.

### `GET /api/dashboard/team-compliance`

Cumplimiento de plazos de cada equipo del workspace del header.

**Respuesta `200 OK`**

```json
[
  { "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d", "teamName": "Ventas", "compliancePercentage": 85 },
  { "teamId": "8c7d6e5f-4a3b-4c2d-9e1f-0a9b8c7d6e5f", "teamName": "Administración", "compliancePercentage": null }
]
```

| Campo | Tipo | Descripción |
|---|---|---|
| `teamId` | string (UUID) | Id del equipo. |
| `teamName` | string | Nombre del equipo. |
| `compliancePercentage` | number \| null | Cumplimiento de plazos del equipo, de 0 a 100. `null` si el equipo no tiene cursos con plazo vencido o ninguno de sus miembros los tiene. Ver [regla de cumplimiento](#regla-de-cumplimiento). |

- **Equipos incluidos:** aparecen todos los equipos del workspace, aunque no tengan asignaciones. Si no hay equipos, devuelve `[]`.
- **Orden:** la lista no tiene un orden garantizado; el frontend la ordena.
- **Cambios de equipo:** cada asignación cuenta para el equipo con que fue asignada, aunque la persona se haya cambiado de equipo después.

### `GET /api/dashboard/deadlines`

Lista los plazos de los cursos asignados a equipos del workspace del header dentro de un rango de fechas. Cada evento es un curso de un equipo con su plazo.

**Query**

| Parámetro | Tipo | Requerido | Reglas |
|---|---|---|---|
| `from` | string | Sí | Inicio del rango, **incluido**. ISO 8601 con zona horaria (`Z` o un offset como `-03:00`). |
| `to` | string | Sí | Fin del rango, **excluido**. Mismo formato que `from` y debe ser posterior a él. |

Un offset positivo debe enviarse codificado en la URL (`%2B02:00`), porque un `+` sin codificar se interpreta como un espacio.

```
GET /api/dashboard/deadlines?from=2026-11-01T03:00:00.000Z&to=2026-12-01T03:00:00.000Z
```

**Respuesta `200 OK`**

```json
{
  "events": [
    {
      "id": "NWU0ZDNjMmItMWEwZi00ZTlkLThjN2ItNmE1ZjRlM2QyYzFi",
      "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "courseName": "Inducción de seguridad",
      "teamId": "2b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d",
      "teamName": "Ventas",
      "dueAt": "2026-11-15T12:00:00.000Z",
      "assignmentCount": 12
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `events[].id` | string | Identificador del evento, estable mientras no cambien el curso, el equipo ni el plazo. Es opaco: sirve como clave, pero no se debe interpretar. |
| `events[].courseId` | string (UUID) | Id del curso. |
| `events[].courseName` | string | Título del curso. |
| `events[].teamId` | string (UUID) | Id del equipo que tiene el curso. |
| `events[].teamName` | string | Nombre del equipo. |
| `events[].dueAt` | string | Plazo del equipo para el curso, en UTC. |
| `events[].assignmentCount` | number | Miembros actuales del equipo que tienen el curso, por este u otro equipo. |

- **Cursos considerados:** los cursos asignados a un equipo con plazo dentro del rango. Los que no tienen plazo no aparecen.
- **Personas contadas:** los miembros que siguen en el equipo y tienen el curso, en cualquier estado. Incluye a miembros inactivos del workspace y no cuenta a quienes salieron del equipo. Un equipo cuyos miembros no tienen el curso aparece con `assignmentCount: 0`.
- **Orden:** por `dueAt` ascendente, luego por título del curso y luego por nombre del equipo. No hay paginación.
- **Sin resultados:** devuelve `{ "events": [] }`.

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["from must be a valid ISO 8601 date string", ...]` | `from` falta o no es una fecha ISO 8601 válida. Con `to` el mensaje es equivalente. |
| `400` | `["from debe indicar su zona horaria"]` | `from` no termina en `Z` ni en un offset. Con `to` el mensaje es equivalente. |
| `400` | `from debe ser anterior a to` | `from` es igual o posterior a `to`. |

También aplican los errores indicados al inicio de esta sección.

### `GET /api/metrics/collaborators/{userId}`

Las métricas de un colaborador, para mostrarle al admin el mismo dashboard que ve la persona en [`GET /api/me/metrics`](#get-apimemetrics). El admin no necesita entrar a la ruta personal.

**Respuesta `200 OK`**

```json
{
  "member": {
    "id": "3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70",
    "name": "Ana Rojas",
    "status": "active",
    "teams": [{ "id": "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "name": "Cuadrilla Norte" }]
  },
  "summary": { "assigned": 3, "completed": 1, "overdueIncomplete": 1, "active": 1 },
  "courses": [
    {
      "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "courseVersionId": "8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d",
      "assignmentId": "1",
      "title": "Protección de datos personales",
      "state": "overdue_incomplete",
      "completedModules": 1,
      "totalModules": 2,
      "progressPercentage": 50,
      "dueAt": "2026-10-31T02:59:00.000Z"
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `member.id` | string (UUID) | Id de la persona. |
| `member.name` | string | Nombre. |
| `member.status` | string | `active` o `inactive`. Un colaborador desactivado también se puede consultar. |
| `member.teams` | array | Equipos a los que pertenece hoy (`id`, `name`), ordenados por nombre. |
| `summary`, `courses` | | Idénticos a [`GET /api/me/metrics`](#get-apimemetrics), con el plazo efectivo de la persona. |

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `userId` no es un UUID. |
| `404` | `No existe un colaborador con id {userId} en este workspace` | La persona no es miembro del workspace o no tiene rol `collaborator`. |

También aplican los errores indicados al inicio de esta sección.

### `GET /api/metrics/teams/{teamId}`

Las métricas de un equipo: el resumen, el avance por curso y el resumen de cada integrante.

**Respuesta `200 OK`**

```json
{
  "team": { "id": "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "name": "Cuadrilla Norte" },
  "summary": { "assigned": 12, "completed": 6, "overdueIncomplete": 2, "active": 4 },
  "courses": [
    {
      "courseId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
      "title": "Seguridad en obra",
      "completedModules": 8,
      "totalModules": 10,
      "assigned": 2,
      "completed": 1,
      "overdueIncomplete": 0,
      "active": 1
    }
  ],
  "members": [
    {
      "id": "3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70",
      "name": "Ana Rojas",
      "status": "active",
      "summary": { "assigned": 5, "completed": 2, "overdueIncomplete": 1, "active": 2 }
    }
  ]
}
```

| Campo | Tipo | Descripción |
|---|---|---|
| `team` | object | `id` y `name` del equipo. |
| `summary` | object | Los [contadores](#modelos-compartidos) de todas las asignaciones del equipo. |
| `courses[]` | array | Un elemento por curso del equipo, ordenados por título, con sus contadores. |
| `courses[].completedModules` | number | Suma de los módulos completados por los integrantes. |
| `courses[].totalModules` | number | Suma de los módulos de cada asignación. Con 2 integrantes y 5 módulos, es `10`. |
| `members[]` | array | Colaboradores activos del equipo, ordenados por nombre, con sus contadores en `summary`. Quien no tiene asignaciones aparece con `0`. |

- **Quién cuenta:** solo los colaboradores activos que pertenecen hoy al equipo. Quien salió del equipo o fue desactivado del workspace no aparece ni cuenta en las cifras.
- **Qué asignaciones cuentan:** la de cada integrante para cada curso del equipo, sea cual sea la versión. Un integrante que no tiene asignación para un curso no cuenta en ese curso.
- **Plazo:** se usa el **plazo del equipo**, igual que en [la regla de cumplimiento](#regla-de-cumplimiento). Por eso una persona puede estar `overdueIncomplete` en un equipo y `active` en otro, o en su [`/api/me/metrics`](#get-apimemetrics).

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `Validation failed (uuid is expected)` | `teamId` no es un UUID. |
| `404` | `No existe un equipo con id {teamId} en este workspace` | El equipo no existe o es de otro workspace. |

También aplican los errores indicados al inicio de esta sección.
