# compliance-backend

Backend NestJS del LMS. Por ahora es el walking skeleton: expone `GET /api/hello` y `GET /api/health`. El destino de producción es Cloud Run (GCP).

## Correr local

```bash
npm install        # genera package-lock.json: súbanlo al repo
npm run start:dev  # http://localhost:8080/api/hello
npm test
```

## Variables de entorno

| Variable | Para qué | Valor por defecto |
|---|---|---|
| `PORT` | Puerto del servidor (Cloud Run lo define solo) | `8080` |
| `CORS_ORIGIN` | Orígenes del frontend permitidos, separados por coma | `http://localhost:5173` |
| `APP_VERSION` | Versión que muestra `/api/hello` | `dev` |

## Probar la imagen Docker

Es la misma imagen que se desplegará en Cloud Run:

```bash
docker build -t compliance-backend .
docker run -p 8080:8080 compliance-backend
```

## Despliegue

Pendiente hasta tener acceso al proyecto de GCP.
