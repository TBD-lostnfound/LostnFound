# Demo mode (class showcase)

FoundYou can run as a public demo where **reported items are real** but **accounts are demo accounts**.
Nobody signs up with a real Emory email, so we don't store students' personal details.

## What's real and what's demo

| Real (stored on the server, everyone sees it) | Demo (kept in the visitor's browser tab) |
|---|---|
| Reporting a found item: photo, photo reader, details | Signing in (two shared demo accounts) |
| Photos and previews | "This might be mine", photo questions, messages |
| The assistant searching reports | Check-in, approvals, ready for pickup, returned |

## On by default

Demo mode is **on unless `DEMO_MODE=false`** is set on the image service (`image-recognition`), so the live
site needs no extra configuration. The backend self-checks set `DEMO_MODE=false` because they test real accounts.

```dotenv
DEMO_MODE=false    # only to turn demo mode off
DEMO_KEEP_DAYS=7   # optional, default 7: demo reports older than this are deleted every hour
```

Locally: `npm --prefix image-recognition run dev`, `npm --prefix server run dev` (add `MOCK_MODE=true` without an
AI key) and `npm --prefix ui run dev`, then open http://localhost:5174.

## What changes in demo mode

- `POST /api/account/auth/demo` with `{"role":"student"}` or `{"role":"admin"}` starts a session for one of
  two fixed demo users. Their passwords can never match, so they can't be signed into any other way.
- Real register, login and recovery are switched off (403).
- The demo admin (the ESC desk) is added to the staff list, so it can see full photos.
- `/found/report` and `/lost/agent` don't show a sign-in wall: visitors quietly use the demo student account.
  A notice asks people not to upload names, card numbers or faces.
- `/account/*`, `/staff/*`, `/admin` and `/signin` redirect to the student and admin pages under `/demo`.
- On the assistant page, each match has **This might be mine**, and **Keep looking and email me** saves the
  search. Both open `/demo/claim` with what the person told the assistant, sign them in as the demo student and
  save it to My items (telling the admin for a match). The agent server swaps its "Use Request return…" replies
  for matching wording (`DEMO_SAY` in `server/src/scope.ts`, applied when the session says `demo: true`).
- The Found form shows a drop-off code after saving; the finder hands the item to any lost and found location.
- Demo reports older than `DEMO_KEEP_DAYS` are deleted, with their photos, claims and messages. Reports made
  before demo mode (not owned by a demo account) are never deleted.

The earlier finder↔claimant design (My reports, Messages, staff workspace, Request return) was replaced by this
design: students only talk to the lost and found admin. Its backend endpoints are still there, unused by the UI.

## Code

- Backend: `image-recognition/src/demo.ts` (plus small hooks in `config.ts`, `account.ts`, `index.ts`).
- Website: `ui/src/demo/` (student and admin pages), `ui/src/demo/live.ts` (connects to real items),
  `ui/src/demo/DemoGate.tsx`, `ui/src/accountLink.ts` (header link).
- Each real report gets a drop-off code made from its id (`ui/src/dropOffCode.ts`). The Found form shows it,
  it appears in the demo student's "Items you found", and the admin's check-in accepts it.
