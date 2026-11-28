# Frontyr.ai

**Visualize your prompt. Direct it before you hit generate.**

Frontyr turns an idea into a fully directed plan for AI video, the way a film is prepared: a visual script, a cast with block-out bodies, 3D sets, a five-camera timeline, and render-ready prompts cut into 10/15/30-second chunks. Every on-screen decision is stored as data and written out as natural language, so a video model receives a prompt that already knows every action, line, sound and camera move.

Mobile-first (designed at 390 px), installable as a web app, Next.js 16 + React 19 + Tailwind 4 + TypeScript, shadcn project structure.

## The five stages

A green rail on the left (collapsed: vertical labels with a notch on the active stage; tap the top button for the full panel with progress and credits) moves between stages. **Direct** and **Render** open as full-screen editors; closing one returns to the rail. Editors share one CapCut-style pattern: the preview is fixed at half the screen, and the bottom toolbar of thick filled icons changes with what's selected, with panels sliding up over the tracks (never over the preview).

| Stage | What you do | Where in code |
|---|---|---|
| **1 · Script** | Story setup and outline, then one story beat at a time with ◀ ▶ (or swipe). Only action lines and dialogue (speaker in their colour, the action in parentheses, the line). No timestamps on the page; timing lives in the data. | `components/studio/phases/script-phase.tsx` |
| **2 · Style & cast** | Style card plus a character carousel. Every card has an **Image ⇄ 3D** pill. Sheets: attach a reference, generate, regenerate from image; want / need / flaw / arc / voice; block-out body. | `phases/cast-phase.tsx`, `components/studio/media-card.tsx` |
| **3 · Sets** | Image ⇄ 3D viewport. In 3D: pivot gizmos, axis navigator, view presets. The toolbar switches to object tools (colour, rename, to floor, animate, duplicate, delete) on selection. Refine by prompt; the vision check compares against the attached reference or the concept image. | `phases/environment-phase.tsx` |
| **4 · Direct** | ◀ beat ▶ at the top. Character / Scene / Audio / Camera tabs, "+" beside every track name. Action tools: Edit, Path (translucent tube; draw, drag, or AI), Motion, Pose, Facing, Mocap, Split, Duplicate, Delete. The Camera tab overlays the five live camera squares on the preview; shot tools: Edit, Focus, Position, Frame, Motion. | `phases/timeline-phase.tsx`, `components/studio/timeline/*` |
| **5 · Render** | The whole film on one timeline: video lane (sequences ≤ 10/15/30 s, previz until generated), text overlays, music. Per sequence: **Generate** (Seedance / MiniMax via your aggregator, sending the prompt, a captured 3D previz video plus first frame, and character, set and style references), Prompt, Capture previz, Replace (upload). **Export** records the edit, titles and music to MP4/WebM in the browser. | `phases/render-phase.tsx`, `components/studio/render/*` |

### The camera system (`lib/camera.ts`)

Five cameras are always rolling and all point at a shared **focus** (a subject, a group, or a part: full / upper / face / hands / feet). Change the focus and every camera snaps to it.

- **C1 Wide, C2 Medium, C3 Close-up** orbit on a sphere around the focus. Zoom sets the radius; angle and height pick the point on the sphere; frame puts the subject on a third.
- **C4 POV** is locked to a character's eyes and can only re-aim.
- **C5 Over-the-shoulder** is locked behind an anchor's shoulder; its distance comes from where the focus stands.
- **Motion** (dolly, truck, pan, tilt, crane, arc, dolly-zoom, handheld) runs over the shot, and an optional **second focus** re-frames the shot from one subject to another.
- Each camera only offers the parameters it allows (for example, C4 has no zoom or position).

`describeCamera()` turns any shot into a sentence, which is what the render prompt uses. `blockingWords()` projects every character through the shot camera to say where they sit in frame ("Chase: frame left, mid-ground, turned to frame right").

### Block-outs and mocap

Characters are mannequins built from boxes, capsules and spheres in a joint hierarchy. Actions are separate playable clips (motion + end pose + path). Each action has an optional `clipUrl` for a GLB from UniMate or Blender, or a mocap clip, so a rigged model can replace the procedural motion later without touching the timeline or the cameras. The RunPod/UniMate/Blender workers in `../aesyr-studio-v2/workers` are the intended back end for that.

## Run it locally

```bash
cd frontyr
npm install
cp .env.example .env.local   # optional: without keys you get offline mode + guest sign-in
npm run dev                   # http://localhost:3000
```

```bash
npm test          # camera solver, timeline builder, segmenting, prompt compiler, AI mappers
npm run typecheck
npm run lint
```

There's a fully directed **Lab Short** sample in *My projects*, built from the reference breakdown, so you can try the Direct and Render stages straight away.

## Deploy (Vercel)

1. Import the repo into Vercel and set **Root Directory = `frontyr`** (the framework is detected automatically).
2. Add the variables from `.env.example`. At minimum: `APP_URL`, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OPENAI_API_KEY`.
3. Add **Neon Postgres** and **Upstash Redis** from the Vercel Marketplace (they inject `DATABASE_URL` and `UPSTASH_*`), then run `psql "$DATABASE_URL" -f db/schema.sql` once.
4. Create a **Cloudflare R2** bucket with public access (or a custom domain) and set the `R2_*` and `NEXT_PUBLIC_MEDIA_HOST` variables.
5. In Google Cloud Console, add `https://<your-domain>/api/auth/callback/google` as an authorized redirect URI.

AI routes declare `maxDuration = 300` because script and timeline generation with a reasoning model can take a minute or more. Check that your Vercel plan allows functions to run that long.

## Architecture and security

- **Auth:** Google OAuth 2.0 with PKCE and state (`arctic`), then an HS256-signed, httpOnly, SameSite=Lax session cookie (`jose`). `proxy.ts` gates `/studio/*`; every API route checks the session itself. Post-login redirects only accept same-site paths.
- **AI:** every call is server-side (the key never reaches the browser), uses strict JSON-schema Structured Outputs validated by Zod, and its output is clamped and sanitised before it touches a project (`lib/ai/map.ts`). Inputs are size-limited and validated.
- **Abuse and cost:** a per-user burst limit (20/min) and a daily AI budget (`AI_DAILY_LIMIT`, weighted: images cost 5, scripts 3) via Upstash. Also put a hard monthly cap on the OpenAI project key.
- **Data:** IndexedDB holds the working copy on the device (works offline, instant edits). With `DATABASE_URL` set, Google users sync each project as one `jsonb` row, debounced. Writes are scoped `where user_id = $me`, so one user can't overwrite another's project.
- **Media:** the browser uploads straight to R2 through 10-minute presigned URLs. Allowed types are images, audio, video and GLB, up to 200 MB.
- **Headers:** CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy` are set in `next.config.ts`.

### Credits and video generation

- **Credits** (`lib/server/credits.ts`): every paid action has a price. Text calls cost 1–2, images 4, voices 1, video 4–5 per second by model. Credits are charged up front with one conditional `UPDATE … WHERE balance >= n`, so concurrent requests can't overspend. They are refunded automatically if the call fails, or if a video job fails later (once, tracked on the job). Every change goes into `credit_ledger`. New Google accounts get `SIGNUP_CREDITS`. Selling top-ups means a Stripe webhook that calls `refund()` (a credit) with a reason.
- **Video** (`lib/server/video.ts`): one adapter for the aggregator. Submit → job id → the client polls `/api/video/jobs/:id` every 6 s, the server polls the provider, and finished videos are copied into R2 because provider links expire. Field names are isolated in three small functions, so you only adapt those to your API's docs.

### Capacity (1,000+ users)

The app is stateless serverless with no connection pool (Neon uses HTTP), and most editing is client-side, so 1,000 concurrent users costs very little to host. The real limits are OpenAI throughput and spend:

- Raise your OpenAI usage tier.
- Keep the daily budget on.
- Image and vision calls are the expensive ones. Cache them per project; never regenerate on view.

## Folder map

```
app/                    routes: / (home) · /signin · /studio · /studio/new · /studio/[id] · /api/*
components/ui/          shadcn-style primitives + pro-sign-in-animation.tsx
components/studio/      rail, workspace, tool dock, media card, the five phases, timeline/ (tracks, panels, camera squares, scene) and render/ (lanes, player, recorder)
components/three/       mannequin (block-out rig), primitives, stage, environment editor
lib/                    types, camera, scene-state, build-timeline, render, timeline-ops, store, sync
lib/ai/                 OpenAI client, schemas, prompts, mappers, offline fallbacks
lib/server/             env, session, http (auth + rate limit wrapper), db, storage, google
db/schema.sql           Postgres schema
tests/                  vitest
```
