# FoundYou reliability and return workflow upgrade

This patch targets main commit `2b59f8f065520e0b2fb04aa35064055b1d972624`.
It changes the reporting/search APIs and introduces accounts. Apply it as a separate branch,
review it, and test before merging. Main currently deploys automatically.

## Apply the patch

From the repository root, first run `git status --short`. Commit or stash existing work
before switching branches. Download `FoundYou_Reliability_Upgrade.patch` into the root, then:

```bash
git fetch origin
git switch -c Gyajunior-patch-6 origin/main
git apply --check FoundYou_Reliability_Upgrade.patch
git apply FoundYou_Reliability_Upgrade.patch
```

If the check fails, stop: main may have changed. Do not force an older patch or apply the
previous FoundYou patches on top. This file is intentionally ignored by git.

## Local configuration

Use Node 24 or newer. Keep the existing repo-root `.env` and OpenRouter key. Add:

```dotenv
PUBLIC_ORIGIN=http://localhost:5174
IMAGE_SERVICE_TOKEN=PASTE_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS
STAFF_USER_IDS=
```

Generate the token once locally:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Both services read the same `.env`, so they receive the same service token. Never commit
that secret. `PUBLIC_ORIGIN` must be the exact browser origin (scheme, hostname, and port);
for a Codespace, use the forwarded website URL. Restart the services after changes.

Install and check:

```bash
npm --prefix server ci
npm --prefix image-recognition ci
npm --prefix ui ci
npm --prefix server run typecheck
npm --prefix image-recognition run typecheck
npm --prefix server run selfcheck
npm --prefix image-recognition run selfcheck
npm --prefix ui run build
```

Start the usual three services in separate terminals:

```bash
npm --prefix image-recognition run dev
npm --prefix server run dev
npm --prefix ui run dev -- --host 0.0.0.0 --port 5174 --strictPort
```

Open `/account` to create a FoundYou account. These accounts are independent of GitHub
and do not verify university enrollment. Passwords use salted scrypt hashes. Save the
one-time recovery key: it is the password-reset mechanism; email recovery is not configured.

## What changed

- UUID references, create-only photos, atomic state transactions, and idempotent submissions.
- Local state uses an atomic rename and a cross-process lock. A crashed local process may
  leave `state-v2.lock`; stop all processes and back up data before removing that stale lock.
- GCS updates use generation preconditions with conflict retries. Photos use create-only writes.
- An account's preview is cached server-side for 30 minutes and bound to the normalized photo.
  Saving reuses it. Expired or mismatched previews cannot silently rerun AI or save different facts.
- If preview analysis fails, selecting a type, colors, found date, and location creates a pending
  manual report. Its confirmed fields are immediately searchable. A durable retry queue enriches
  it later without changing the finder-confirmed type/colors/date/location.
- Photo timestamps are labelled as photo timestamps. The finder must confirm the discovery date.
- The original AI response remains private. Public summaries omit marks, notes, photos, exact
  pickup details, and claim answers. Report descriptions reflect corrected fields.
- Finder-owned reports can be edited, withdrawn, or marked returned. Revision checks reject stale edits.
- Claim answers are visible only to the claimant, finder, and explicitly configured staff.
  The finder/staff approves or rejects. Only one claim can be approved; returned items leave search.
- Full-size photos and pickup locations require ownership, configured staff access, or an approved claim.
  Signed-in searchers can view a small preview of an available report to help recognize it.
- Saved searches have optional in-app alerts. They do not send email, SMS, or push notifications.
- Search uses shared type normalization and synonyms. An empty location-specific result offers
  a campus-wide search rather than silently widening it.
- Draft text and chat history persist on this browser, keyed to the signed-in account. Photo bytes
  are not stored in browser drafts; reselect the photo. Discard/clear buttons and sign-out remove drafts.
- Body limits, same-origin/CSRF checks, account rate limits, provider timeouts, and generic errors
  protect the newly authenticated routes. Internal item access requires the service token.

## Cloud deployment: configure before merging

1. Back up the private bucket's `data/items.json` and photos, and keep versioned backups.
   Ensure public access prevention is enabled on the bucket and no public object URLs exist.
   The browser must use the website's `/images/...` route, not public bucket access.
2. Create a Secret Manager secret named `foundyou-service-token` with a random value of at
   least 32 characters, and grant the existing runtime service account access. Existing OpenRouter
   setup stays in place. This patch references the new secret and will not deploy without it.
3. Set `_PUBLIC_ORIGIN` in the Cloud Build trigger to the exact live website origin. Its default
   is the current documented FoundYou URL. When changing domains, update this value too.
4. Merge only after local checks and manual smoke tests pass. Cloud Build now runs checks before
   container builds/deployment. Backend deploys briefly precede the UI; use a maintenance window
   for this API migration. Do not run old and new image writers concurrently against the same data.
5. After deployment, register a trusted staff account and copy its UUID from My reports. Add that
   UUID to the `_STAFF_USER_IDS` substitution and redeploy. The default grants nobody staff access.
   Multiple IDs require gcloud's alternate delimiter syntax in `--set-env-vars`; set the staff
   environment variable separately if you configure more than one ID.
6. Assign older reports to confirmed finders using the staff panel. Their former anonymous uploads
   cannot prove account ownership, so the app does not grant an account ownership automatically.

The migration reads legacy `items.json` if `state-v2.json` does not exist, then writes the new
state atomically. The source file and images remain intact. Older items remain searchable as safe
summaries; claims require staff assignment first. New state includes password hashes and private
claim answers: restrict bucket/IAM and backup access accordingly.

### Queued analysis

While the service has CPU time, a timer processes one eligible report per minute. A persistent
lease prevents two workers from processing the same job simultaneously. Each automatic job has
at most three attempts with a five-minute backoff; failed reports expose an owner retry control.
My reports also has a button to process the owner's next eligible queued report.

Cloud Run's default scale-to-zero/CPU throttling does not guarantee timer execution. For reliable
unattended processing, configure a trusted scheduler to call `POST /api/internal/process-analysis`
on the image service with `Authorization: Bearer <service token>`. Keep that secret in the scheduler's
protected configuration. Alternatively configure an always-running instance with CPU allocation;
that incurs additional hosting costs. The patch does not enable paid minimum instances automatically.
The internal route is deliberately not forwarded by the public website proxy.

### Storage and rollback limits

This is still an MVP JSON state store, not PostgreSQL. Generation checks fix lost writes, but a
single growing state document limits throughput and requires a database migration as usage grows.
App memory and transaction latency will constrain growth. Back up state; test restoration before a real campus rollout.

Do not roll back to old public API code with real private reports: it would reopen photo/list access
and would write an outdated items file. Put the site into maintenance and restore a coordinated
code/data backup instead. This patch does not delete the legacy source data.

## Manual smoke test before production

Use two different browser profiles and sample photos:

1. Create finder and claimant accounts; save recovery keys. Test sign-out and password recovery.
2. Upload a photo, correct its type/colors, explicitly confirm the found date, and set a campus pickup desk.
3. Confirm the finder sees the report and photo. The claimant should see a search summary and small preview, without full-size photos or pickup details.
4. Submit private identifying details. Check that an unrelated account cannot see the private answer, full-size photo or pickup location.
5. Approve as finder. Confirm the claimant can now open the photo and pickup location.
6. Mark returned. Confirm it disappears from searches and no second claim can be approved.
7. Save a search with alerts, create a matching report from another account, and check the alert inbox.
8. Edit and withdraw a report. Confirm a stale edit is rejected and withdrawn items disappear from search.
9. Refresh an unfinished form/chat, check draft recovery, and use its discard control. Reselect the photo.
10. Temporarily remove the local AI key and restart: a manually completed report must save as pending.
    Restore the key, restart, and process the queued report. Confirm manual corrections survive.

## Automated checks included

HTTP tests use temporary storage and fake AI: auth/CSRF/recovery, private photo access, claim approval
races and returns, 12 concurrent uploads, idempotent retries, corrected descriptions, photo-bound
cache reuse/expiry, manual fallback, editing conflicts, alerts, dates, and analysis leases.
A simulated GCS adapter checks legacy migration, conflicting generation retries, create-only images,
failed transaction recovery, and corrupt-state protection. It does not replace an integration test
against your real bucket and IAM. No automated test here makes paid AI requests.
