# Devpost Submission Packet (Step-by-Step) — StoryWeaver

This file is a literal “do this, then that” guide to submit StoryWeaver to the Gemini Live Agent Challenge on Devpost.

Goal: pass Stage One (all required fields + assets), then optimize the demo for judging.

Deadline: Mar 16, 2026 @ 8:00 PM EDT
Devpost: https://geminiliveagentchallenge.devpost.com/

---

## 0) Pre-flight (5 minutes)

Before filling Devpost, confirm these are true:

- [ ] We are submitting to the **Creative Storyteller** category.
- [ ] The live demo URL loads and can generate stories: https://storyweaver-backend-scasthrw3a-ue.a.run.app/
- [ ] Repo is (or will be) **public** by submission time.
- [ ] README includes reproducible spin-up/testing instructions.
- [ ] No secrets/credentials are committed.

If any checkbox is not true, fix it before continuing.

---

## 1) Gather submission assets (do this once)

You will need these URLs/files to finish the form:

- Public repo URL: <PUBLIC_REPO_URL>
- Demo video URL (YouTube/Vimeo, public, **<4 minutes**): <DEMO_VIDEO_URL>
- Proof-of-GCP-deployment URL (separate short screen recording, public link): <PROOF_RECORDING_URL>
- Architecture diagram image (PNG/JPG) uploaded to Devpost gallery, then copy its URL if needed: <ARCHITECTURE_DIAGRAM_IMAGE_URL>

### How to get each required item

**Public repo URL**

Devpost requires a **public code repository URL** (e.g., GitHub). A local folder path or a zip file does not count.

“Done when”:
- [ ] You can open the repo in a private/incognito browser window and view code without logging in.
- [ ] The repo has `README.md` with reproducible spin-up/testing steps.

If you don’t have a repo yet:
- Create a GitHub repo
- Push this code to it
- Paste the GitHub URL into `<PUBLIC_REPO_URL>`

**Demo video URL (< 4 minutes)**

The rules require the demo video to be publicly visible on YouTube or Vimeo.

“Done when”:
- [ ] Anyone can watch it without requesting access
- [ ] It’s under 4:00

**Proof-of-GCP deployment URL**

Recommended: a short public screen recording link (separate from demo).
Allowed alternative (if you truly cannot record): a direct link to code in your public repo proving GCP usage.

**Architecture diagram image**

Upload the diagram image to the Devpost image carousel so judges see it immediately.

Optional:
- Devpost project page URL (after you create it): <DEVPOST_PROJECT_URL>
- Bonus: published build article/video URL (must say it was created for this hackathon): <BONUS_CONTENT_URL>
- Bonus: GDG public profile URL: <GDG_PROFILE_URL>

---

## 2) Record the required videos (do this before form-filling)

### 2A) Proof of Google Cloud deployment (required, separate from demo)

Target length: 20–60 seconds.

Use these exact environment details while recording:

- GCP Project ID: `gen-lang-client-0883328200`
- GCP Project number: `163945717995`
- Cloud Run region: `us-east1`
- Cloud Run service name: `storyweaver-backend`
- Cloud SQL instance name: `storyweaver-postgres`
- GCS media bucket (prod): `storyweaver-media-gen-lang-client-0883328200`

Cloud Run URL (authoritative from `gcloud run services describe`):

- https://storyweaver-backend-scasthrw3a-ue.a.run.app

“Done when” the recording clearly shows:
- [ ] The live app URL responding (open a story page or start generation)
- [ ] Cloud Run service details (name/region/URL) for `storyweaver-backend`
- [ ] Cloud Run logs showing requests happening during the recording
- [ ] One supporting service view: Cloud SQL instance overview OR the GCS bucket objects

Upload it somewhere public and paste the URL into `<PROOF_RECORDING_URL>`.

### 2B) Demo video (required, must be <4 minutes)

Storyboard (keep this tight):

0:00–0:15 Hook: open a finished story + play audio.
0:15–0:40 Problem + promise: show a dense PDF/PPTX → “we turn this into a kid-friendly storybook.”
0:40–1:15 Upload and start generation.
1:15–2:30 Live generation: show SSE progress + pages arriving (text/image/audio).
2:30–3:20 Finished story walkthrough: flip 2–3 pages + play audio.
3:20–3:50 Architecture diagram + 1-line cloud stack mention.
3:50–4:00 Close with the live URL.

Upload to YouTube/Vimeo (public) and paste into `<DEMO_VIDEO_URL>`.

---

## 3) Create the architecture diagram image (required)

Use the Mermaid diagram in the repo README (recommended) and export it as a PNG.

Tips:
- Prefer a single diagram image (clean, readable) over multiple small screenshots.
- Devpost suggests a 3:2-ish image ratio for best display.

“Done when”:
- [ ] You have a single image showing: Browser UI ↔ Cloud Run API (SSE), Cloud SQL (Postgres), GCS (media), Gemini via GenAI SDK.
- [ ] The image is uploaded to Devpost’s image gallery (preferred).

---

## 4) Fill the Devpost submission (copy/paste, field-by-field)

This section mirrors the Devpost form pages.

### Page A — Project overview

**Project name**
StoryWeaver

**Elevator pitch (tagline)**
Transforms complex and difficult topics into an interactive children's book.

---

### Page B — Project details (public project page)

#### Field: Project Story → About the project (Markdown)

Copy/paste this:

```markdown
## Inspiration
Dense PDFs and slide decks are hard to engage with—especially for kids (and honestly, most adults too).
StoryWeaver transforms complex source material into a kid-friendly story experience that’s easier to understand, more fun to explore, and easy to share.

## What it does
- Upload a PDF or PPTX.
- Generates a 4–6 page children’s story:
  - short read-aloud narration per page
  - a generated illustration per page
  - an audio narration track per page
- Streams progress live while pages are created (Server-Sent Events), then renders the finished story at a shareable URL.

## How we built it
- Frontend: React + Vite + Tailwind CSS
- Backend: Node.js + Express
- Live progress: Server-Sent Events (SSE)
- Data: Postgres (local Docker in dev; Cloud SQL in prod)
- Media: Google Cloud Storage (prod) with a local `/public/media` fallback (dev)
- AI: Gemini via the Google GenAI SDK (`@google/genai`) for structured planning plus multimodal page creation (narration + illustration) and text-to-speech audio

## Challenges
- Making the experience feel like a storybook (not a chatbot)
- Long-running generation reliability with clear progress feedback
- Keeping output age-appropriate and aligned to the uploaded source

## What we learned
Interleaving narration, images, and audio (and streaming progress) makes the experience feel cohesive, “live”, and truly multimodal.
```

#### Field: Built with

Paste as tags (or a comma-separated list):

TypeScript, React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, Docker, Server-Sent Events (SSE), Google Gemini, Google GenAI SDK (@google/genai), Google Cloud Run, Google Cloud SQL, Google Cloud Storage, Google Secret Manager

#### Field: “Try it out” links

Add these:

- Live demo (Cloud Run): https://storyweaver-backend-163945717995.us-east1.run.app/
- Live demo (Cloud Run): https://storyweaver-backend-scasthrw3a-ue.a.run.app/
- Public repo: <PUBLIC_REPO_URL>

#### Field: Video demo link

Paste:

<DEMO_VIDEO_URL>

---

### Page C — Additional info (judges/organizers)

#### Upload a file (optional)

If you want: upload the architecture diagram here too (but still put it in the image carousel for visibility).

#### Field: Submitter Type

Select the correct option for your situation (Individual / Team / Organization).

#### Field: Submitter country of residence

Select accurately (eligibility depends on this).

#### Field: Which category are you submitting to?

Select:

Creative Storyteller

#### Field: What date did you start this project? (MM-DD-YY)

Enter the real start date. (Projects must be newly created during the submission period.)

If you started on the first day of the submission period, use: `02-16-26`.

<PROJECT_START_DATE_MM-DD-YY>

#### Field: URL to PUBLIC Code Repo

<PUBLIC_REPO_URL>

#### Field: Did you add reproducible testing instructions to your README?

Select:

Yes

#### Field: URL to Proof of Google Cloud deployment

Paste one of the allowed proofs (recommended: the recording):

<PROOF_RECORDING_URL>

If you use the “code link” alternative instead of a recording, link to a specific file in the public repo that proves Cloud Run / Cloud SQL / GCS usage (e.g., your Cloud Run service manifest or deployment script).

#### Field: Where did you upload an architecture diagram?

Select all that apply (recommended):

Image carousel

Optional additional selections if you also did them:
- File upload
- Code repo

---

## 5) Final “idiot-proof” checklist (Stage One pass/fail)

Do not click submit until every item is true:

- [ ] Category selected: Creative Storyteller
- [ ] Text description filled (Project Story)
- [ ] “Built with” filled
- [ ] Live demo link works
- [ ] Public repo link works (repo is public)
- [ ] README contains reproducible spin-up/testing instructions
- [ ] Architecture diagram uploaded (image carousel) and is readable
- [ ] Demo video link is public and under 4 minutes
- [ ] Proof-of-GCP deployment link is public and clearly shows Cloud Run + logs + one supporting service

---

## 6) Bonus points (only after everything above is done)

If you have time:

### Optional: Published content (max +0.6)

<BONUS_CONTENT_URL>

Include a sentence in the post/video like: “This content was created for the Gemini Live Agent Challenge.”

### Optional: Automated cloud deployment link (max +0.2)

Link to the deployment automation in this repo:

- `deploy-gcp.ps1`

### Optional: GDG profile (max +0.2)

<GDG_PROFILE_URL>

---

## Notes (keep consistent with what’s deployed)

- Hosting: Cloud Run
- Database: Postgres (Cloud SQL in prod)
- Media: Google Cloud Storage
- Secrets: Secret Manager for `GEMINI_API_KEY`
- AI: Gemini via Google GenAI SDK (`@google/genai`)

