# Demo mode (class showcase)

FoundYou can run as a public demo where **reported items are real** but **accounts are demo accounts**.
Nobody signs up with a real Emory email, so we don't store students' personal details.

## What's real and what's demo

| Real (stored on the server, everyone sees it) | Demo (kept in the visitor's browser tab) |
|---|---|
| Reporting a found item: photo, photo reader, details | Signing in (two shared demo accounts) |
| Photos and previews | "This might be mine", photo questions, messages |
| The assistant searching reports | Check-in, approvals, ready for pickup, returned |

## Turn it on

Set this on the **image service** (`image-recognition`):

```dotenv
DEMO_MODE=true
DEMO_KEEP_DAYS=7   # optional, default 7: reports older than this are deleted every hour
```

Locally: `DEMO_MODE=true npm --prefix image-recognition run dev`, then `npm --prefix ui run dev` and open
http://localhost:5174/demo.

On Cloud Run, add `DEMO_MODE=true` to the image service's environment (for example with
`gcloud run services update foundyou-images --update-env-vars=DEMO_MODE=true`).

## What changes in demo mode

- `POST /api/account/auth/demo` with `{"role":"student"}` or `{"role":"admin"}` starts a session for one of
  two fixed demo users. Their passwords can never match, so they can't be signed into any other way.
- Real register, login and recovery are switched off (403).
- The demo admin (the ESC desk) is added to the staff list, so it can see full photos.
- `/found/report` and `/lost/agent` don't show a sign-in wall: visitors quietly use the demo student account.
  A notice asks people not to upload names, card numbers or faces.
- `/account/*` and `/staff/*` redirect to the demo pages (`/demo/account`, `/demo/admin`).
- On the assistant page, a match's **Request return** button becomes **This might be mine**. It opens
  `/demo/claim` with what the person told the assistant, signs them in as the demo student, saves the search
  and tells the admin. The agent server swaps its "Use Request return…" replies for matching wording
  (`DEMO_SAY` in `server/src/scope.ts`, applied when the session says `demo: true`).
- Reports older than `DEMO_KEEP_DAYS` are deleted, with their photos, claims and messages.

Without `DEMO_MODE`, everything works exactly as before, and `/demo` runs on made-up data only.

## Code

- Backend: `image-recognition/src/demo.ts` (plus small hooks in `config.ts`, `account.ts`, `index.ts`).
- Website: `ui/src/demo/` (pages), `ui/src/demo/live.ts` (connects to real items), `ui/src/demo/DemoGate.tsx`.
- Each real report gets a drop-off code made from its id (`dropOffCode` in `live.ts`). It shows in the
  demo student's "Items you found" and the admin's check-in accepts it.
