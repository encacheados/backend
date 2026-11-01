# Contrato de la API

Rutas vigentes del backend de TRACE, con lo que reciben, lo que devuelven y los errores que pueden ocurrir.

## Convenciones generales

- **URL base:** todas las rutas cuelgan del prefijo `/api`. En local la URL base es `http://localhost:8080/api`.
- **Formato:** los cuerpos se envían y se reciben en JSON (`Content-Type: application/json`).
- **Campos extra:** el body no admite campos que no estén documentados. Si llega uno, la API responde `400` (`"property <campo> should not exist"`).
- **CORS:** solo se aceptan los orígenes de la variable `CORS_ORIGIN` (por defecto `http://localhost:5173`).

### Autenticación

Salvo las rutas marcadas como **pública**, todas exigen un token de acceso en el header:

```
Authorization: Bearer <accessToken>
```

El token se obtiene en `POST /api/auth/login` y dura **30 minutos**. Identifica al usuario, no al workspace.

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

---

## Resumen de rutas

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | [`/api/hello`](#get-apihello) | Pública |
| `GET` | [`/api/health`](#get-apihealth) | Pública |
| `POST` | [`/api/auth/login`](#post-apiauthlogin) | Pública |
| `GET` | [`/api/me/workspaces`](#get-apimeworkspaces) | Token |
| `GET` | [`/api/me/assignments`](#get-apimeassignments) | Token + workspace |
| `GET` | [`/api/workspace/context`](#get-apiworkspacecontext) | Token + workspace |
| `POST` | [`/api/workspace/members`](#post-apiworkspacemembers) | Token + workspace + admin |
| `POST` | [`/api/courses`](#post-apicourses) | Token + workspace + admin |
| `POST` | [`/api/courses/{courseId}/modules/{moduleId}/file`](#post-apicoursescourseidmodulesmoduleidfile) | Token + workspace + admin o instructor |
| `POST` | [`/api/courses/{courseId}/modules/{moduleId}/file/confirm`](#post-apicoursescourseidmodulesmoduleidfileconfirm) | Token + workspace + admin o instructor |
| `POST` | [`/api/teams`](#post-apiteams) | Token + workspace + admin |
| `PATCH` | [`/api/teams/assign-members`](#patch-apiteamsassign-members) | Token + workspace + admin |
| `GET` | [`/api/dashboard/summary`](#get-apidashboardsummary) | Token + workspace + admin |
| `GET` | [`/api/dashboard/team-compliance`](#get-apidashboardteam-compliance) | Token + workspace + admin |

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
    "dueAt": "2026-10-31T02:59:00.000Z",
    "progressPercentage": 45
  }
]
```

| Campo | Tipo | Descripción |
|---|---|---|
| `assignmentId` | string | Id de la asignación. |
| `courseId` | string (UUID) | Id del curso. |
| `courseVersionId` | string (UUID) | Id de la versión asignada. |
| `title` | string | Título del curso. |
| `status` | string | `pending`, `in_progress`, `completed` o `expired`. |
| `startedAt` | string \| null | Fecha de inicio en ISO 8601 (UTC). `null` si no ha empezado. |
| `dueAt` | string \| null | Fecha límite en ISO 8601 (UTC). `null` si no tiene plazo. |
| `progressPercentage` | number | Entero de 0 a 100: módulos completados sobre módulos de la versión. `0` si la versión no tiene módulos. |

La lista viene ordenada por `dueAt` ascendente, con las asignaciones sin plazo al final. Si el usuario no tiene asignaciones, devuelve `[]`.

**Errores:** solo los [comunes de rutas de workspace](#errores-comunes).

---

## Workspace activo

### `GET /api/workspace/context`

Entrega el usuario autenticado y el workspace del header, para la cabecera de los homes. **Requiere token y `X-Workspace-Id`.**

**Respuesta `200 OK`**

```json
{
  "user": { "id": "6f1c2b9e-3a4d-4e5f-8a7b-1c2d3e4f5a6b", "name": "Catalina Morales" },
  "workspace": { "id": "0b6a1f9c-2d3e-4f5a-9b8c-7d6e5f4a3b2c", "name": "Capacitación interna" }
}
```

**Errores:** solo los [comunes de rutas de workspace](#errores-comunes).

### `POST /api/workspace/members`

Agrega a un usuario como miembro del workspace. **Requiere token y ser `admin` activo del workspace.**

Según el email, puede pasar lo siguiente:

| Situación | Resultado |
|---|---|
| No existe un usuario con ese email | Se crea el usuario y su membresía. |
| El usuario existe y no es miembro del workspace | Se crea la membresía. `name` y `password` se ignoran: se conserva el usuario tal como estaba. |
| El usuario existe y su membresía está inactiva | Se reactiva con el `role` enviado. `name` y `password` se ignoran. |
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
| `name` | string | Sí | No vacío. Se le quitan los espacios de los extremos. |
| `email` | string | Sí | Email válido. Se normaliza a minúsculas. |
| `rut` | string | Sí | RUT válido (ver [Modelos compartidos](#modelos-compartidos)). |
| `password` | string | Sí | Entre 8 y 72 caracteres. |
| `role` | string | No | `collaborator` o `instructor`. Por defecto `collaborator`. No se puede asignar `admin`. |

```json
{
  "name": "Pedro Fuentes",
  "email": "pedro.fuentes@andes.example",
  "rut": "18.567.890-K",
  "password": "contraseña-segura",
  "role": "instructor"
}
```

**Respuesta `201 Created`**

Devuelve el usuario agregado (el que se creó o el que ya existía):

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
| `400` | `["name should not be empty", ...]` | `name` falta, está vacío o no es string. |
| `400` | `["email must be an email"]` | `email` falta o no es un email. |
| `400` | `["rut debe ser un RUT válido con formato 12345678-K"]` | `rut` falta, tiene un formato inválido o el dígito verificador no corresponde. |
| `400` | `["password must be longer than or equal to 8 characters", ...]` | `password` falta, no es string o tiene menos de 8 caracteres. |
| `400` | `["password must be shorter than or equal to 72 characters"]` | `password` tiene más de 72 caracteres. |
| `400` | `["role must be one of the following values: collaborator, instructor"]` | `role` no es `collaborator` ni `instructor` (por ejemplo, `admin`). |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo del workspace pero no es `admin`. |
| `409` | `El usuario ya es miembro del workspace` | El usuario ya tiene una membresía activa en el workspace. |
| `409` | `El rut no coincide con el del usuario registrado con ese email` | Ya existe un usuario con ese email y su RUT es otro. |
| `409` | `Ya existe un usuario con ese rut` | El email es nuevo pero el RUT ya pertenece a otro usuario. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

---

## Cursos

### `POST /api/courses`

Crea un curso en el workspace del header. **Requiere token, `X-Workspace-Id` y ser `admin` activo del workspace.** La creación queda registrada como evento de auditoría.

**Body**

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `title` | string | Sí | No vacío. Se le quitan los espacios de los extremos. Único dentro del workspace. |

```json
{ "title": "Inducción de seguridad" }
```

**Respuesta `201 Created`**

```json
{ "title": "Inducción de seguridad" }
```

**Errores**

| Código | `message` | Cuándo |
|---|---|---|
| `400` | `["title should not be empty", ...]` | `title` falta, está vacío o no es string. |
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |
| `409` | `Ya existe un curso con ese título en el workspace` | Otro curso del workspace tiene el mismo título. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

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

- **Quiénes:** `admin` o `instructor` activos del workspace.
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
  "url": "https://storage.googleapis.com/..."
}
```

`url` es una URL firmada de descarga que dura **10 minutos**. Sirve para un link o para `<video src>`. Si vence, se vuelve a pedir el módulo.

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
| `403` | `Solo un administrador o instructor puede editar material` | El usuario es miembro activo pero `collaborator`. |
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
| `403` | `Solo un administrador o instructor puede editar material` | El usuario es miembro activo pero `collaborator`. |
| `404` | `No existe un módulo con id <moduleId> en este curso` | El módulo no existe, no es de ese curso o el curso es de otro workspace. |
| `409` | `No hay una subida pendiente para este módulo` | No se pidió una subida antes (paso 1) y el módulo no tiene archivo. |
| `409` | `El archivo todavía no se ha subido` | Se pidió la subida pero el `PUT` no llegó a Cloud Storage. Se puede reintentar después del `PUT`. |
| `422` | `El archivo subido no tiene el tamaño declarado. Vuelve a subirlo` | El archivo subido pesa distinto a `sizeBytes`. Se descarta: hay que volver al paso 1. |
| `422` | `El archivo subido no tiene el tipo declarado. Vuelve a subirlo` | El archivo subido tiene otro tipo. Se descarta: hay que volver al paso 1. |

También aplican los [errores comunes de rutas de workspace](#errores-comunes).

**En desarrollo local** (`STORAGE_DRIVER=local`), las URLs de subida y descarga apuntan al propio backend (`/api/local-storage/...`) en vez de a Cloud Storage. El flujo es el mismo y el frontend no tiene que cambiar nada.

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

---

## Dashboard de administración

Todas las rutas de esta sección **requieren token, `X-Workspace-Id` y ser `admin` activo del workspace**. Además de los [errores comunes de rutas de workspace](#errores-comunes), pueden responder:

| Código | `message` | Cuándo |
|---|---|---|
| `403` | `Solo un administrador activo del workspace puede hacer esto` | El usuario es miembro activo pero no `admin`. |

### Regla de cumplimiento

`compliancePercentage` se calcula igual en el resumen y en cada equipo:

- **Población:** asignaciones cuyo plazo (`dueAt`) ya pasó al momento de la consulta. Las asignaciones con plazo futuro o sin plazo no se consideran.
- **Cumplidas:** las completadas con fecha de término menor o igual al plazo. Completar después del plazo no cuenta como cumplimiento.
- **Resultado:** cumplidas sobre población, multiplicado por 100 y redondeado al entero más cercano.
- **Sin población:** si no hay asignaciones con plazo vencido, el valor es `null` («Sin datos»).

El porcentaje global **no** es el promedio de los equipos: cada valor se calcula sobre su propia población de asignaciones.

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
| `compliancePercentage` | number \| null | Cumplimiento de plazos del equipo, de 0 a 100. `null` si el equipo no tiene asignaciones con plazo vencido. Ver [regla de cumplimiento](#regla-de-cumplimiento). |

- **Equipos incluidos:** aparecen todos los equipos del workspace, aunque no tengan asignaciones. Si no hay equipos, devuelve `[]`.
- **Orden:** la lista no tiene un orden garantizado; el frontend la ordena.
- **Cambios de equipo:** cada asignación cuenta para el equipo con que fue asignada, aunque la persona se haya cambiado de equipo después.
