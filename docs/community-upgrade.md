# Messaging, privacy and pickup upgrade

This patch builds on the separate dashboards, open conversations, dashboard sections,
and match-preview patches. It preserves the agent's lost-and-found-only scope and
full-photo approval rules. It does not deploy or merge anything.

## Use the features

| Feature | Where to find it | Behavior |
| --- | --- | --- |
| Optional email notifications | My reports → Account settings (also linked from Messages) | Verify a campus mailbox, then opt into new-message and/or claim/pickup emails. Works while the app is closed once delivery is configured. Off by default. |
| Crop and privacy covers | My reports → Edit search preview | Draw a crop or opaque cover over sensitive details; percentage fields also work with a keyboard. Save, review the resulting thumbnail, and choose whether to share it. |
| Block, mute, report | Inside a conversation | Block stops new messages, typing and pickup changes between the two accounts across their threads. Mute suppresses email on that thread. Report saves private evidence for configured staff review. |
| Campus email badge | Account settings and conversation header | A code sent to an exact allowed domain verifies control of that mailbox. The peer sees the badge, not the address. This does **not** establish enrollment or item ownership. |
| Pickup and handoff | Approved conversation → Pickup & handoff | Either participant proposes a time/location; the other accepts. Only the approved claimant can show an eight-character code. The finder or configured staff enters it at handoff. |
| Read/typing activity | Conversation | Seen reflects the peer's acknowledged cursor while the page is visible, focused, and at the latest messages. Typing comes from actual input and expires after seven seconds. Polling can delay updates by about three seconds. |

New reports from the web form keep previews **hidden by default**. The finder can
explicitly share an unedited preview during upload, or leave it hidden, save the
report, edit its preview and share the edited result. Older reports keep their
current preview visibility. Already viewed or downloaded photos cannot be recalled.

Privacy covers are intentionally opaque. A soft blur alone can leave names or ID
numbers readable. Full originals remain immutable; only owners, approved claimants
and configured staff can retrieve them under the existing access rules. Sharing a
thumbnail does not unlock private claim answers, exact pickup details or originals.

A block changes contact permissions, not ownership decisions or prior photo access.
History remains readable. Only the person who placed a block can remove that block.
A staff reviewer can see reports in the separate /staff/safety workspace; there is no promise of immediate
review and reports are not emailed to third parties. Set STAFF_USER_IDS to actual
account UUIDs if the deployment has designated reviewers.

## Enable email locally

All other features work without a mail provider. Email verification and off-site
notifications require a real sender; the UI explains when this is not configured.
No verification badge is granted and no success is claimed without a provider
accepting the verification email and the user entering the correct code.

1. Configure and verify a sending domain with [Resend](https://resend.com/docs/dashboard/domains/introduction).
2. Add these values to the **repo-root real `.env`**, using your own key and sender:

   ```dotenv
   RESEND_API_KEY=your-private-resend-key
   EMAIL_FROM=FoundYou <updates@your-verified-domain.example>
   CAMPUS_EMAIL_DOMAINS=emory.edu
   PUBLIC_ORIGIN=http://localhost:5174
   ```

3. Keep the existing IMAGE_SERVICE_TOKEN unchanged (at least 32 characters, identical
   for the agent and image service). Restart the image service. Never put real keys
   in `.env.example`, commits, screenshots or patch files.
4. In Account settings, request a campus verification code, enter it, and explicitly
   enable the notification types you want. Try one reply from a second account.
   Check the mailbox and spam folder. Provider acceptance does not guarantee inbox delivery.

Allowed domains are exact matches. `emory.edu.evil.example` is rejected. Add another
institution-controlled subdomain only if your deployment intentionally supports it.
Email addresses are used for these updates, not login or password recovery; existing
password/recovery-key behavior stays the same. Remove the email to remove the badge
and switch notifications off.

Verification codes expire in ten minutes, allow five attempts, and are stored as
account/address-bound HMACs. Requests are rate limited. An address can be verified by
only one account at a time. Setting a new address requires a fresh verification.

## Production email and retries

Set RESEND_API_KEY through Secret Manager, and EMAIL_FROM through the image service's
runtime environment. Grant its runtime service account access to the mail secret.
The image-service deployment now uses `--update-env-vars` and `--update-secrets` so
later builds preserve separately configured optional email settings. No mail key is
required to build or run self-checks. For example, after creating your mail secret:

```bash
gcloud run services update foundyou-images \
  --region=us-east1 \
  --update-env-vars='EMAIL_FROM=FoundYou <updates@your-verified-domain.example>,CAMPUS_EMAIL_DOMAINS=emory.edu' \
  --update-secrets=RESEND_API_KEY=foundyou-resend-api-key:latest
```

Use the actual deployed website origin in PUBLIC_ORIGIN so email links go to your
app. Do not point a production deployment at localhost.

Messages and claim changes save first. Optional notifications are queued in the
same atomic state transaction; the external email request happens afterward.
Mail failures do not undo saved messages. The app attempts delivery on new activity,
and every 30 seconds while its process receives CPU time. Muted/blocked, already-read,
unverified, and opted-out updates are suppressed before a queued attempt.

**For Cloud Run, configure a scheduler:** POST once a minute directly to the image
service's `/api/internal/notifications/process`, with the private
`Authorization: Bearer <IMAGE_SERVICE_TOKEN>` header (use the real secret, never
commit it). That internal path is intentionally not exposed by the website proxy.
A sleeping/scale-to-zero process cannot rely on JavaScript timers to retry emails.
Without the scheduler, new events still trigger attempts while running, but outages
may delay retries until the app receives CPU again. Scheduler operation must be
verified in the deployment; this patch does not create cloud resources.

Jobs use a transaction lease and stable provider idempotency key/payload. Retries
back off, stop after ten attempts, and expire within 23 hours to remain inside
Resend's 24-hour deduplication window. The MVP queue retains at most 5,000 recent
jobs. Emails contain only a generic update and sign-in link: no message body,
private claim answer, photo, pickup note, or handoff code. Stored provider payloads
contain the recipient address and must be protected alongside the private state.
A settings change cannot recall an email already accepted by the provider.

## Pickup rules

- Only approved claim participants can propose/accept pickup arrangements. The
  proposer cannot accept their own proposal. Revision checks prevent stale updates.
- Either party can cancel a confirmed pickup. Proposed times must be in the next
  90 days. A proposed time is not an agreement until the other participant accepts.
- Codes are claim-bound, expire after 24 hours, and are single-use. Only the approved
  claimant can retrieve one; the finder cannot browse its value. Codes are HMACed
  and encrypted at rest with a key derived from the service token. Dashboard and
  message responses omit the hash/ciphertext.
- Five failed verification attempts lock that claim's verifier for 15 minutes.
  Code rotation invalidates the old code and does not reset the attempt lock.
  Rotating IMAGE_SERVICE_TOKEN invalidates old codes; claimants can replace them.
- Successful verification atomically marks the claim returned and item resolved.
  Returned conversations remain open. Replays cannot mark another item returned.
- The existing **Mark returned manually** action is still available. It explicitly
  records a manual return and never displays a “code verified” badge. A handoff code
  confirms an approved exchange; it does not independently prove ownership.

## Check the patch

From the repo root, with the latest preceding patches already applied:

```bash
git apply --check FoundYou_Community_Upgrade.patch &&
git apply FoundYou_Community_Upgrade.patch &&
npm --prefix image-recognition run typecheck &&
npm --prefix image-recognition run selfcheck &&
npm --prefix server run typecheck &&
npm --prefix server run selfcheck &&
npm --prefix ui run build
```

The image self-check now includes `check-community.mjs`. It starts a real local
HTTP server with temporary data and intercepted email requests: no real emails or
paid AI calls. It covers authorization/CSRF, email/domain/code checks, opt-in/out,
private email/badge fields, retries and duplicate sends, preview visibility/covers,
original preservation, block/mute/report, staff review, read/typing, proposal
acceptance, code rotation/expiry/attempt locks, cross-claim use and replay.
Existing upload, storage, privacy, messaging and prompt-scope checks still run.

During development, React DOM fixtures also exercised the existing dashboard
sections and the new settings, preview editor, contact controls, typing/read
activity, pickup and code forms. A real browser visual review and real inbox
receipt remain deployment/local checks; the automated provider is a fake.

After applying, restart **all three** existing local services in separate terminals,
then open http://localhost:5174. Test with separate accounts/browser profiles.
No dependency installation or lockfile update is required for this patch. Existing
users, reports, claims and chat history receive additive defaults in state-v2.json.
Back up private state/images before applying to a deployed instance; do not use
`git reset --hard` to undo this patch on top of uncommitted earlier patches.
