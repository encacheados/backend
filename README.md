# TRACE backend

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
| `REQUEST_LOGGING` | `true` registra cada solicitud (método, ruta, status, duración) | apagado |

## Probar la imagen Docker

Es la misma imagen que se desplegará en Cloud Run:

```bash
docker build -t trace-backend .
docker run -p 8080:8080 trace-backend
```

## Despliegue

Cada release publicado en GitHub se despliega en Cloud Run con `.github/workflows/cd.yml`, después de pasar el CI. La configuración inicial de GCP está en [docs/GCP-SETUP.md](docs/GCP-SETUP.md).
