# Configuración de GCP para el CD del backend

El workflow `.github/workflows/cd.yml` despliega el backend en Cloud Run cada vez que se publica un release en GitHub. Para que funcione, alguien con acceso de administrador al proyecto de GCP debe hacer esta configuración **una sola vez**.

GitHub se autentica en GCP con Workload Identity Federation, así que no hay que crear ni compartir llaves JSON.

## 1. Comandos

Reemplacen `TU_PROYECTO` por el ID del proyecto de GCP.

```bash
PROJECT_ID=TU_PROYECTO
REGION=us-central1
REPO=encacheados/backend
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
SA=github-deployer@$PROJECT_ID.iam.gserviceaccount.com

gcloud config set project $PROJECT_ID

# APIs necesarias
gcloud services enable run.googleapis.com artifactregistry.googleapis.com iamcredentials.googleapis.com

# Repositorio de imágenes Docker
gcloud artifacts repositories create trace --repository-format=docker --location=$REGION

# Service account con la que GitHub Actions despliega
gcloud iam service-accounts create github-deployer
for ROLE in roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$SA" --role=$ROLE
done

# Workload Identity Federation: solo este repo puede usar la service account
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc github-repo \
  --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$REPO'"
gcloud iam service-accounts add-iam-policy-binding $SA \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

# Valores para GitHub (paso 2)
echo "GCP_PROJECT_ID=$PROJECT_ID"
echo "GCP_WIF_PROVIDER=projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github-repo"
echo "GCP_SERVICE_ACCOUNT=$SA"
echo "URL del backend: https://trace-backend-$PROJECT_NUMBER.$REGION.run.app"
```

## 2. Variables en GitHub

En el repo `encacheados/backend`: Settings → Secrets and variables → Actions → **Variables**. Ninguno de estos valores es secreto.

| Variable | Valor |
|---|---|
| `GCP_PROJECT_ID` | salida del `echo` |
| `GCP_REGION` | `us-central1` |
| `GCP_AR_REPO` | `trace` |
| `CLOUD_RUN_SERVICE` | `trace-backend` |
| `GCP_WIF_PROVIDER` | salida del `echo` |
| `GCP_SERVICE_ACCOUNT` | salida del `echo` |
| `FRONTEND_URL` | URL del frontend en Render, sin `/` final (se usa para CORS) |

El job de deploy usa el environment `production`. GitHub lo crea solo en el primer despliegue; si quieren pedir aprobación antes de cada deploy, configúrenlo en Settings → Environments → `production` → Required reviewers.

## 3. Primer despliegue

Publiquen un release (por ejemplo `v0.1.0`) desde Releases → Draft a new release, o con `gh release create v0.1.0 --generate-notes`. También se puede correr a mano desde Actions → CD → Run workflow.

Al terminar, `https://trace-backend-NUMERO_PROYECTO.us-central1.run.app/api/hello` debe responder con la versión del release. Esa URL va en `VITE_API_URL` del frontend en Render.

## Problemas comunes

- **Falla el paso "Autenticar en Google Cloud":** el `REPO` de la condición del provider no coincide exactamente con `encacheados/backend`, o falta alguna variable.
- **`Permission denied` al subir la imagen o desplegar:** falta alguno de los tres roles de la service account.
- **`--allow-unauthenticated` falla con un error de política:** la organización de GCP bloquea servicios públicos (Domain Restricted Sharing). Un admin de la organización debe permitir `allUsers` en este proyecto.
- **El frontend recibe error de CORS:** `FRONTEND_URL` no coincide exactamente con el dominio de Render. Cambiarla requiere volver a desplegar.
