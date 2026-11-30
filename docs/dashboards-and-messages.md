# Reports dashboard and private messages

This follow-up applies to the merged reliability/agent upgrade (`eb34195`, PR #11).
It does not deploy the app or resolve the separate failed Cloud Build deployment.

## Two pages

- **My reports** (`/account/reports`) keeps uploaded items, edits, withdrawal,
  analysis retries, and returned-item controls together. Its status cards now open
  separate report lists. Saved searches and alerts have their own page; configured
  staff retain legacy assignment in the separate /staff/items workspace.
- **Messages** (`/account/messages`) is an inbox for conversations with other people,
  separate from the AI search agent. Filter requests on your reports or your own claims.
  Each claim is a separate thread. Conversations, Pending claims and Returned items
  have separate lists; Claim history preserves rejected/withdrawn threads. A report
  card links to its associated threads in the appropriate section.
  The claimant submits a private claim first. The finder can then ask questions before
  approving it, and both people can arrange a campus pickup after approval.

Old `/account` links still open My reports. Old `/account?claim=...` links still open
the return-request form on Messages. New match/alert links open Messages → Pending claims.
Existing reports, accounts, claims, saved searches and full-size photo permissions are retained.

## Message rules

- The server derives the sender from the signed-in session. Only that claim's
  claimant, the report's finder, or explicitly configured staff can read/reply.
  Signing in alone does not grant access to someone else's conversation.
- Origin and CSRF checks apply to sends/read acknowledgements. Message text is
  displayed as plain text; it is never sent to the AI agent or photo model.
- Pending and approved claims allow replies, and the approved claimant/finder can
  keep chatting after the item is returned. Returning an item does not end the chat.
  Rejected claims and withdrawn reports retain readable history with replies disabled.
  Sending a message never approves a claim or grants full-size photo/pickup access.
- Send retries reuse a client-generated UUID; the server deduplicates per sender
  and claim inside the storage transaction. Sequences are allocated atomically.
- Limits: 2,000 characters/message and 30 new messages/account/minute. There is no
  per-thread message-count cap. Load earlier messages to revisit long conversations;
  API responses contain at most 50 messages, using `before`/`after` sequence cursors.
- Unread badges use a per-account cursor. Reading through a delivered sequence
  does not accidentally mark a later message as read. Opening a visible thread
  acknowledges its messages; hidden pages do not keep polling.
- Threads refresh about every 3 seconds, inbox summaries about every 5 seconds
  while the Messages page is visible. There are no email, SMS or push alerts.
  The Refresh button updates the dashboard; Refresh conversation retries a failed thread load.
  Enter sends a message, Shift+Enter adds a line. Reading older messages keeps your
  scroll position; Jump to latest messages takes you back to the new replies.
- This version supports text only. Compose text is kept in memory per thread,
  retained for retry, and cleared after a successful send. Unsent messages are
  not recovered after refresh/sign-out. Do not send passwords or full ID numbers.

Messages/read cursors are additive fields in the existing version-2 state file.
Old files initialize them empty; the next normal transaction persists them while
preserving existing records. They use the existing local atomic lock/GCS generation
checks. Messages are private through access controls and storage IAM; this is not
end-to-end encrypted chat. Keep state/backups private, including these new fields.
The growing JSON state store retains the scalability limits described in upgrade.md.

The patch also corrects the malformed `STAFF_USER_IDS` placeholder in `.env.example`.
It leaves your real `.env` untouched and requires no new dependencies or secrets.

## Check and try it

Use Node 24+. Existing installed dependencies can be reused:

```bash
npm --prefix image-recognition run typecheck
npm --prefix image-recognition run selfcheck
npm --prefix server run typecheck
npm --prefix server run selfcheck
npm --prefix ui run build
```

Self-checks cover real HTTP access/CSRF/origin checks, sender spoofing, invalid payloads,
separate claim privacy, unread cursors, concurrent sequencing, idempotent retries,
spam limits, paginated history, continued chat past 200 messages and after return,
rejected/withdrawn replies, and old-state compatibility with fake GCS.
AI calls in the normal report-flow checks are simulated.

Restart the image service and UI. Use two different browser profiles:

1. Finder: open My reports, check an existing report and its edit controls.
2. Claimant: search that item, click Request return, and submit identifying details.
3. Finder: open Messages → Pending claims, choose the claim, and ask for more information.
4. Claimant: open Messages and reply. Check that the finder receives it after refresh.
5. Sign into an unrelated third account: it must not see the conversation or full-size photo.
6. Approve as finder. Confirm the claimant can now see the full-size photo/pickup.
   The thread moves to Conversations; use Open conversation to continue there.
7. Mark returned: search excludes the item, while both people can still read and reply.
8. Reopen both pages and test a narrow mobile window. Existing saved searches,
   alerts and old claim links should remain usable.

## Keeping conversations available

`FoundYou_Keep_Conversations_Open.patch` applies after the dashboards/messages patch;
it is independent of the 3D styling and robot illustration follow-ups. It changes no
state format, credentials, deployment configuration or photo/claim approval rules.
Old returned claims become replyable again without editing stored data. Nothing
automatically expires or deletes messages; account and storage access are still required.
This uses the existing JSON state store, so normal storage, memory and backup limits
still apply; removal of the per-thread cap is not a promise of unlimited storage.

## Separate dashboard sections

Apply `FoundYou_Dashboard_Sections.patch` after the dashboards/messages, 3D styling,
chat-character and keep-conversations-open patches on the same working branch.
The summary cards are native links, usable with mouse, keyboard, or opening a new tab.
Each section has its own address, filtered list, selected-card state and empty message.

| Dashboard | Section | Path |
| --- | --- | --- |
| Messages | Conversations — approved claims | `/account/messages/conversations` |
| Messages | Pending claims — chat before approval | `/account/messages/pending` |
| Messages | Returned items — chat stays open | `/account/messages/returned` |
| Messages | Claim history — rejected/withdrawn | `/account/messages/history` |
| My reports | All reports | `/account/reports/all` |
| My reports | Available items | `/account/reports/available` |
| My reports | Returned items | `/account/reports/returned` |
| My reports | Withdrawn reports | `/account/reports/withdrawn` |
| My reports | Saved searches & alerts | `/account/reports/searches` |
| Staff workspace | Campus inventory and legacy assignment — configured staff only | `/staff/items` |

Role filters (On my reports / My claims) apply within the selected Messages section.
Changing a claim's status moves it to the matching section; a notice links directly
to its thread. An old bookmark with a `thread` query opens its current section, or
offers the correct section link if its explicit status path is now out of date.
Completed returns remain replyable, and rejected/withdrawn history remains readable.
The section layout changes no approval/photo rules and never creates public access.

The authenticated dashboard adds the associated report's status to each visible
claim summary so withdrawn reports can be grouped correctly. No state migration,
dependency or new environment setting is needed. Restart the image service and UI.

Check the cards, direct page reloads, filtering by role, old claim links, and moving
a claim from Pending to Conversations to Returned. Confirm the existing transcript
and composer remain usable on Returned. Check that saved searches and withdrawn
reports show only on their own pages, and that non-staff cannot use staff controls.
