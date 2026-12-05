# Accounts and the account pages

How sign-in and the student and admin pages work. Code: `shared/foundyou.ts` (data and rules),
`image-recognition/src/foundyou.ts` (server routes), `ui/src/demo/` (pages; `store.ts` talks to the server).

## Who signs in

- **Students:** Emory email (`@emory.edu` only) and a FoundYou password of at least 12 characters, stored as a
  scrypt hash. Not their Emory password. Change it under Profile. They can delete their account there too.
- **Lost and found locations:** pick the location, then its password. One account per location, with a plain
  username (`esc`, `woodruff-library`, …). The first sign-in asks for a new password.
  **Class demo:** any password signs a location in. The new password is saved (hashed) but not yet required.
  Real version: each location gets its own temporary password, changed at first sign-in; Emory IT resets it.
- **Signed-out visitors** get an anonymous guest session, so they can report a found item or use the assistant.
  If they then sign in or create an account, what they reported moves to their account.

## What's stored where

Everything is in the item service's state file (`data/state-v2.json` locally, the GCS bucket online):
accounts and sessions, reported items and photos, and the `fy` section with student searches, check-ins,
conversations and returns. Nothing is kept only in the browser.

## How the pages stay up to date

Every change (save a search, "This might be mine", send a message, check in, mark ready, mark returned…) is one
operation in `shared/foundyou.ts`. The page applies it at once, sends it to `POST /api/account/fy/op`, and the server
checks permissions, applies the same rules and saves. Pages reload `GET /api/account/fy/state` every 3 seconds
and when the window gets focus, so a student window and an admin window see each other's changes.

**Two accounts at once:** sign-in uses a cookie, so one browser holds one account. To show a student and an admin
side by side, use two browsers (or a normal window and a private window).

## Privacy rules (enforced by the server)

- Students see only their own searches and conversations, and never finder names or emails, or staff names.
- Admins see every lost report (to match items), finder details, and their own location's conversations.
- The finder's name and email are required at drop-off. An Emory email links the item to that person's account;
  visitors can give any email, which is only used by staff to contact them.

## Not built yet (future work)

Email notifications, real per-location temporary passwords, per-staff logins, Emory single sign-on,
editing or deleting a check-in, and a "donated / disposed" status for unclaimed items.
