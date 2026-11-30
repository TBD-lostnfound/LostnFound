# Staff workspace and personal dashboards

Apply this patch after the community upgrade and duplicate-settings fix. It uses
the existing accounts, sessions, CSRF checks, private photos and shared state.
No new dependency, paid service or additional login account is needed.

## Separate spaces

| Page | Purpose |
| --- | --- |
| `/account/reports` | Only the signed-in person's own reports, including when that person is staff. |
| `/account/messages` | Only their own claims and conversations on items they reported. |
| `/account/reports/settings` | Their own notification, campus-email and block settings. |
| `/staff` | Staff overview with actual queue totals and recent actions. |
| `/staff/safety` | Open/reviewed conversation reports and private review notes. |
| `/staff/claims` | Pending, disputed, approved and rejected claims; private evidence; staff replies and decisions. |
| `/staff/items` | Campus-desk inventory, physical receipt/transfer records and legacy finder assignment. |
| `/staff/cases` | Unresolved and resolved review cases, assignment, status and resolution notes. |
| `/staff/returns` | Completed returns, separately labeled as code-verified or manual. |

The older `/account/reports/staff` link opens the staff overview. Staff tools are
no longer embedded inside the personal dashboard. A staff-workspace link appears
for staff in their personal account navigation; everyone keeps the same regular
reporting, claiming, messaging, pickup and notification features.

The staff sign-in page uses an existing FoundYou account, with no self-registration
or staff-role dropdown on that page. Public registration still creates ordinary
accounts. Neither a username such as `admin1`, a request body claiming a staff
role, nor a verified campus-email badge grants staff access.

## Enable staff locally

1. Sign in with the account you want to authorize.
2. Open My reports, expand **Signed in as …**, and copy **Your account ID**.
3. Put that exact UUID into the real repo-root `.env`:

   ```dotenv
   STAFF_USER_IDS=your-actual-account-uuid
   ```

   For a team, use comma-separated account UUIDs. Keep these assignments under
   administrator control. Do not add a role-selection control to public signup.

4. Stop and restart the image service, then refresh the browser:

   ```bash
   npm --prefix image-recognition run dev
   ```

5. Open http://localhost:5174/staff. Use **My personal dashboard** to return to
   your own activity. Changing the environment file requires a service restart.

Staff identities are app accounts explicitly authorized by the app administrator.
This does not automatically integrate with, contact or establish approval from
Emory or campus safety. If no reviewers are configured, a user's dispute can be
saved, but the app explains that an administrator must assign a reviewer.

## Access checks

The image-service account router checks both the authenticated session and the
current `STAFF_USER_IDS` allowlist on every `/api/account/staff/*` request. Anonymous
users receive 401; signed-in non-staff users receive 403. Direct URLs, forged role
fields/headers, a campus badge and a known internal-service token do not bypass
account authentication. Writes retain the existing origin and CSRF checks.

The staff page relies on the protected API, not only a hidden menu or cached role
flag. It clears its content when an API request reports revoked access and checks
again periodically while visible. Previously viewed information cannot be recalled
from someone who had legitimate access; role removal prevents subsequent access.
Remove a UUID from the configuration and restart the service to revoke it.

Staff summary responses do not contain passwords, recovery keys, sessions, email
verification challenges, private email addresses, or handoff-code hashes/ciphertext.
Private claim evidence is loaded when a staff reviewer selects a claim. Custody
storage references and receipt notes stay out of personal/public item responses.
Staff must still protect the device and account used to review private data.

## Review workflow

**Safety reports:** open a report, inspect the linked claim/conversation, enter a
review note, and mark reviewed or reopen it. Revision checks reject stale updates.
The reported or reporting staff account cannot mark its own report reviewed.

**Claim disputes:** either the finder or claimant can use **Ask staff to review
claim** inside their conversation. An unresolved dispute pauses item approval,
pickup changes, code retrieval and handoff; it does not erase messages or approve
ownership. Duplicate unresolved requests for the same claim are rejected and
participant requests are rate limited.

Staff can assign cases to configured reviewers, mark them in review, resolve them
with a note, or reopen them. Resolving a case does not itself approve ownership.
After resolving disputes, a reviewer separately approves/rejects the claim. Staff
can reopen a rejected claim when no competing claim is already approved/returned.
Revoking an approved claim cancels its pickup and invalidates its handoff code.

A staff account cannot use the administrative claim-decision endpoint to decide its
own ownership claim or a claim on its own found-item report. A different reviewer
must handle those administrative decisions. Staff also cannot resolve a review
case involving their own claim/report. Normal finder actions remain in the personal
workflow for non-desk-held items, subject to dispute and ownership checks.

**Conversations:** authorized staff can inspect paginated private history and reply
with their server-assigned role. Staff reading does not mark either participant's
messages as seen. Replies use the same retry-safe message IDs, rate limits, block
rules and optional notifications as other messages. Rejected/withdrawn threads
remain read-only; returned conversations stay open.

## Campus desks and handoff

Record desk custody only after actually receiving an available item. Enter the
campus desk, optional private storage reference, a receipt/transfer note, and confirm
physical receipt. Updating a desk preserves the original receipt timestamp and
requires the current item revision. This is a staff-entered operational record,
not independent proof of where an item is physically located.

The current private pickup location becomes the staff-recorded desk. A finder can
still correct item facts, but cannot replace that location or independently mark a
desk-held item withdrawn/returned. Staff review/approve its claim and verify the
approved claimant's one-time code at the desk. Successful handoff atomically marks
the item/claim returned and releases the custody record. Staff do not get to browse
the claimant's code; the claimant retrieves and presents it.

The explicit manual-return option remains available to staff, with a decision
note. It never gains a code-verified label. Both kinds appear in Completed returns,
with conversation links. A code confirms the approved exchange, not ownership
by itself. Never approve a claim solely because someone recognizes a preview.

An older report without a finder can be assigned to a confirmed existing account
from Campus-held items → Unassigned reports. Assignment is not automatic.

## Records and production setup

Case/custody changes and staff reviews/decisions append recent-action records with
actor, timestamp, action, references and notes. Code values are not logged automatically; do not paste them into review notes.
The MVP keeps the latest 5,000 action records and shows the latest 200 in the API;
it is not a compliance-grade or tamper-proof audit archive. The current private
JSON/GCS state remains the storage foundation; larger deployments should use a
proper database and independent audit/backup policy.

Old state-v2 files receive additive `staffCases` and `staffAudit` arrays; users,
items, messages, claims and existing safety reports remain. Back up private state
and photos before deploying. Staff notes/review data must be kept private.

For Cloud Run, configure `_STAFF_USER_IDS` in the existing Cloud Build substitutions
with actual account UUIDs. Local `.env` files are not uploaded. The image deployment
uses a custom environment-list delimiter so comma-separated staff IDs remain one
value, and it continues preserving separately configured optional mail settings.
This patch does not deploy, create staff accounts, grant cloud access or merge a PR.
The previously reported Cloud Build failure requires its own deployment-log check.

## Validation and local test

```bash
git apply --check FoundYou_Staff_Dashboard.patch &&
git apply FoundYou_Staff_Dashboard.patch &&
npm --prefix image-recognition run typecheck &&
npm --prefix image-recognition run selfcheck &&
npm --prefix server run typecheck &&
npm --prefix server run selfcheck &&
npm --prefix ui run build
```

The image self-check includes `check-staff.mjs`: real local HTTP and temporary
storage, with all external requests blocked. It covers authorization, live role
revocation, role/badge spoofing, personal data separation, safety reviews, private
fields, dispute holds, case assignment/resolution, stale/concurrent actions, physical
custody, coded/manual returns, self-approval denial, legacy assignment and migration.
Existing upload, storage, community, chat and prompt-scope checks still run.

Development React DOM/API fixtures also exercise staff sign-in, separate routes,
queue filters and forms, private evidence escaping, staff chat/pagination/retries,
case assignment, receipt controls, decisions, handoff/returns, revocation, and the
existing personal dashboards/settings/messages. Full browser visual review remains
a local check; the fixture is not a real browser screenshot.

After applying, restart the three local services in separate terminals. Test as a
normal finder, a claimant and a separately authorized staff account in separate
browser profiles. Confirm ordinary accounts receive an access-denied page at
`/staff`, submit a safety report/dispute, review it as staff, record desk receipt,
and complete a code-verified return. No paid AI or email is needed for the new staff
self-check. Existing optional email delivery still needs its separate setup.
