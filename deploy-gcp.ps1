# StoryWeaver GCP Deployment Script
# Usage: .\deploy-gcp.ps1

$PROJECT_ID = "gen-lang-client-0883328200"
$REGION = "us-east1"
$DB_INSTANCE = "storyweaver-postgres"
$DB_NAME = "storyweaver"
$DB_USER = "storyweaver_user"
$BUCKET_NAME = "storyweaver-media-$PROJECT_ID"
$SECRET_NAME = "storyweaver-gemini-key"

# 1. Configuration
gcloud config set project $PROJECT_ID
gcloud config set run/region $REGION

# 2. Enable APIs
Write-Host "Enabling Google Cloud APIs..."
gcloud services enable run.googleapis.com sqladmin.googleapis.com storage.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com

# 3. Create Secrets (if not exists)
$secretExists = gcloud secrets list --filter="name:$SECRET_NAME" --format="value(name)"
if (-not $secretExists) {
    $GEMINI_KEY = Read-Host "Enter your Gemini API Key"
    $GEMINI_KEY | gcloud secrets create $SECRET_NAME --data-file=-
} else {
    Write-Host "Secret $SECRET_NAME already exists."
}

# 4. Create Cloud SQL Instance
$instanceExists = gcloud sql instances list --filter="name:$DB_INSTANCE" --format="value(name)"
if (-not $instanceExists) {
    $DB_ROOT_PASS = Read-Host "Enter a strong password for DB Root"
    Write-Host "Creating Cloud SQL instance (this takes 5-10 mins)..."
    gcloud sql instances create $DB_INSTANCE --database-version=POSTGRES_15 --region=$REGION --cpu=1 --memory=4GB --root-password=$DB_ROOT_PASS
} else {
    Write-Host "Cloud SQL instance $DB_INSTANCE already exists."
}

# 5. Create Database & User
Write-Host "Configuring Database..."
gcloud sql databases create $DB_NAME --instance=$DB_INSTANCE --quiet
$userExists = gcloud sql users list --instance=$DB_INSTANCE --filter="name:$DB_USER" --format="value(name)"
if (-not $userExists) {
    $DB_USER_PASS = Read-Host "Enter a password for DB User ($DB_USER)"
    gcloud sql users create $DB_USER --instance=$DB_INSTANCE --password=$DB_USER_PASS
} else {
    Write-Host "DB User $DB_USER already exists. Using existing password."
    $DB_USER_PASS = Read-Host "Please re-enter the DB User password for the Cloud Run connection string"
}

# 6. Create GCS Bucket
Write-Host "Creating GCS Bucket..."
gsutil mb -p $PROJECT_ID -l $REGION gs://$BUCKET_NAME
gsutil iam ch allUsers:objectViewer gs://$BUCKET_NAME

# 7. Get Connection Name
$CONNECTION_NAME = gcloud sql instances describe $DB_INSTANCE --format="value(connectionName)"

# 8. Deploy Backend
Write-Host "Deploying Backend to Cloud Run..."
# Note: We set CORS_ORIGIN to '*' initially to allow the frontend to connect from anywhere (including localhost or preview URLs).
# You can restrict this later.
gcloud run deploy storyweaver-backend `
  --source . `
  --region $REGION `
  --allow-unauthenticated `
    --quiet `
    --set-env-vars "NODE_ENV=production,SERVE_UI=true,GCS_BUCKET=$BUCKET_NAME,GCS_MAKE_PUBLIC=true,CORS_ORIGIN=*" `
  --set-secrets "GEMINI_API_KEY=$SECRET_NAME:latest" `
  --add-cloudsql-instances $CONNECTION_NAME `
  --set-env-vars "DATABASE_URL=postgres://$($DB_USER):$($DB_USER_PASS)@/$DB_NAME?host=/cloudsql/$CONNECTION_NAME"

# Ensure unauthenticated users can invoke the service (avoids 403 Forbidden)
gcloud run services add-iam-policy-binding storyweaver-backend `
    --region $REGION `
    --member="allUsers" `
    --role="roles/run.invoker" `
    --quiet

# 9. Get Backend URL
$BACKEND_URL = gcloud run services describe storyweaver-backend --region $REGION --format="value(status.url)"
Write-Host "Backend deployed at: $BACKEND_URL"

# 10. Build & Deploy Frontend (Static to GCS)
Write-Host "Building Frontend..."
$env:VITE_API_BASE = $BACKEND_URL
npm install
npm run build

$FRONTEND_BUCKET = "storyweaver-frontend-$PROJECT_ID"
Write-Host "Deploying Frontend to GCS..."
gsutil mb -p $PROJECT_ID -l $REGION gs://$FRONTEND_BUCKET
gsutil -m rsync -r dist gs://$FRONTEND_BUCKET
gsutil iam ch allUsers:objectViewer gs://$FRONTEND_BUCKET
gsutil web set -m index.html -e index.html gs://$FRONTEND_BUCKET

Write-Host "--------------------------------------------------"
Write-Host "Deployment Complete!"
Write-Host "Frontend: https://storage.googleapis.com/$FRONTEND_BUCKET/index.html"
Write-Host "Backend:  $BACKEND_URL"
Write-Host "--------------------------------------------------"
