# StoryWeaver — Hackathon Runbook

## What this demo does
- Upload a PDF or PPTX.
- Gemini turns it into a 4–6 page children’s story.
- Each page gets narration + illustration + audio.
- The UI streams progress live (SSE) and renders the finished story.

## Public demo URL (current deployment)
- https://storyweaver-backend-scasthrw3a-ue.a.run.app/

Devpost submission template: see [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md)

## Local quickstart (Windows/macOS/Linux)

### 1) Start Postgres (Docker)
From the repo root:
- `docker compose up -d`

This starts a local Postgres at `localhost:5432`.

### 2) Configure env vars
Copy `.env.example` to `.env.local` and fill in values.

Minimum needed for local dev:
- `DATABASE_URL` (required)
- `GEMINI_API_KEY` (required to generate new stories)

Example local `DATABASE_URL` for the docker compose DB:
- `postgres://storyweaver:storyweaver@localhost:5432/storyweaver`

### 3) Install + run
- `npm install`
- `npm run dev`

Open:
- http://localhost:3000

## Demo script (2–3 minutes)
1. Open the home page and point out the “Examples” cards.
2. Click an example story link to show a complete, working end-to-end result.
3. Play audio on a page to demonstrate narration.
4. Go to “Generate”, upload a PDF, and narrate the live progress:
   - “Planning story…” → “Writing page…” → “Illustrating…” → “Recording narration…”
5. Open the finished story and flip through pages.

## Fallback plan (when APIs are slow / rate-limited)
- Use the pre-generated example stories from the home page.
- If generation fails mid-way, refresh the story URL and continue showing completed pages.

## Common issues & fixes

### "Missing DATABASE_URL"
- Ensure `.env.local` exists and includes `DATABASE_URL=...`.
- If using Docker DB, make sure `docker compose ps` shows `postgres` healthy.

### Generation fails immediately
- Verify `GEMINI_API_KEY` is set.

### Audio doesn’t play
- Check the browser console network tab for the `audio_url` request.
- If using GCS storage, confirm the media objects are readable (public or signed URLs).

### CORS errors when calling the API from another origin
- Set `CORS_ORIGIN` (or leave as `*` for hackathon demos).

## Notes on storage
- Local dev (no GCS): media is written to `public/media` and served at `/media/...`.
- GCS (prod): set `GCS_BUCKET` and optionally `GCS_MAKE_PUBLIC=true`.

## Gemini Live Agent Challenge (Devpost)

Links: https://geminiliveagentchallenge.devpost.com/ · Schedule: https://geminiliveagentchallenge.devpost.com/details/dates · Rules: https://geminiliveagentchallenge.devpost.com/rules

### Key dates (ET)
- Submission deadline: Mar 16, 2026 @ 8:00 PM ET
- Judging: Mar 17, 2026 @ 12:00 PM ET → Apr 8, 2026 @ 8:00 PM ET
- Winners announced: Apr 24, 2026 @ 12:00 PM ET

### Category options (pick one)
- Live Agents: real-time audio/vision; mandatory tech: Gemini Live API (or ADK)
- Creative Storyteller: multimodal storytelling; mandatory tech: Gemini interleaved/mixed output
- UI Navigator: multimodal UI understanding; mandatory tech: screenshots/screen recordings → executable actions

StoryWeaver fits best: Creative Storyteller.

Status: Creative Storyteller requirement implemented — each page’s narration text + illustration are generated together as mixed parts from a single Gemini response.

### Mandatory checklist (baseline / pass-fail)
- [ ] NEW project created during the contest period
- [ ] Leverages a Gemini model
- [ ] Built with Google GenAI SDK or ADK
- [ ] Uses at least one Google Cloud service
- [x] Category requirement met (Creative Storyteller: interleaved/mixed output)

### Submission artifacts checklist
- [ ] Text description (features, tech used, data sources, learnings)
- [ ] Public code repo + judge-ready spin-up instructions
- [ ] Proof of Google Cloud deployment (separate short recording or a clear code link)
- [ ] Architecture diagram (upload to Devpost gallery)
- [ ] Demo video (<4 min, real working software, clear pitch)

### Submission assets (fill in)
- Demo video (YouTube/Vimeo): <DEMO_VIDEO_URL>
- Proof of GCP deployment recording: <PROOF_RECORDING_URL>
- Architecture diagram: <ARCHITECTURE_DIAGRAM_IMAGE_URL_OR_PATH>
