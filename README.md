<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/fae844f4-e7f2-46e7-8f35-ddcf4d529e7f

Hackathon checklist/runbook: see [HACKATHON.md](HACKATHON.md)

## Devpost (Gemini Live Agent Challenge)

- Deadline: Mar 16, 2026 @ 8:00 PM EDT
- Category: Creative Storyteller (Gemini interleaved/mixed output per page)
- Live demo: https://storyweaver-backend-scasthrw3a-ue.a.run.app/
- Submission template (copy/paste): [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md)
- Links (fill in):
   - Public repo: <PUBLIC_REPO_URL>
   - Demo video (YouTube/Vimeo): <DEMO_VIDEO_URL>
   - Proof of Cloud deployment recording: <PROOF_RECORDING_URL>
   - Architecture diagram image: <ARCHITECTURE_DIAGRAM_IMAGE_URL>

## Architecture

```mermaid
flowchart LR
   U[Browser\nReact UI] <-->|HTTP + SSE| API[Cloud Run\nExpress API]

   U -->|POST /api/stories:generate\n(upload PDF/PPTX)| API
   U -->|GET /api/stories/:id| API
   API -->|SSE: /api/stories/:id/events| U

   API -->|SQL| DB[(Cloud SQL\nPostgres)]
   API -->|store media| GCS[(GCS\nimages + audio)]
   U -->|fetch image/audio URLs| GCS

   API -->|GenAI SDK (@google/genai)| GEM[Gemini\nOutline + Narration\nImage + TTS]
```

## Run Locally

**Prerequisites:**  Node.js


1. (Recommended) Start a local Postgres:
   `docker compose up -d`
2. Install dependencies:
   `npm install`
3. Create `.env.local` (start from `.env.example`) and set at least:
   - `DATABASE_URL`
   - `GEMINI_API_KEY`
4. Run the app:
   `npm run dev`

## Public URLs (current deployment)

- App (recommended): https://storyweaver-backend-scasthrw3a-ue.a.run.app/
- Static GCS build (works, but note the `/index.html`):
   - https://storyweaver-frontend-gen-lang-client-0883328200.storage.googleapis.com/index.html
   - https://storage.googleapis.com/storyweaver-frontend-gen-lang-client-0883328200/index.html

Note: visiting the bucket root (e.g. `https://<bucket>.storage.googleapis.com/`) will show an XML listing; that endpoint is not a “website root”. Use the `/index.html` URL (or a proper CDN/load balancer + custom domain) for a clean landing URL.
