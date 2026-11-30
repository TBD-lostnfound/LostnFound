> Read `UPGRADES_ONLY.md` first for the combined patch, feature routes and
> integration/mobile limitations. The earlier ZIP is not required.

# FoundYou — combined local upgrade

This combined upgrade is based on GitHub main commit
`24402a17a114a7e71d759ae9228607bb1da3b6c6`, plus the upgrades described below.
For an existing repository, apply `FoundYou_Combined_Upgrades.patch` as described
in `UPGRADES_ONLY.md`. Existing accounts and photos remain in the local data
folder. The patch does not include or replace that data. The active website is in `ui/`; the root commands start that site
and its two backend services.

## Run on your Mac

You already installed Node.js 24. In VS Code, open the extracted
`FoundYou_Local_Upgrade` folder and use its terminal:

```bash
npm run setup
npm run dev
```

Setup installs the locked dependencies, generates a private service token and
creates a local staff account **only if this build has no accounts yet**. Open
`.local-credentials.json` in your editor for the generated username, password and
recovery key. Keep that file private. Setup never prints the credentials.

Open http://localhost:5174. The staff workspace is http://localhost:5174/staff.
The staff navigation includes **Operations & photo review**.

The launcher uses ports 5174, 8787 and 8790, all bound to your device's loopback
interface. If a port is already occupied, stop your older FoundYou terminals first.
The launcher reports the conflict and does not kill unrelated programs. Ctrl+C
stops the three processes it started.

Run the checks in another terminal:

```bash
npm run check
```

For a separate foreground health monitor:

```bash
npm run monitor
```

`node scripts/monitor-local.mjs --once` exits nonzero when a service is down or the
website port serves an unexpected app. Failure records are stored privately in
`.local-logs/monitor.jsonl`. Keep the monitor running independently if you want it
to notice application processes stopping. Your laptop must remain running.

## What this build adds

| Upgrade | Implemented behavior | What remains external or unproven |
| --- | --- | --- |
| HEIC uploads | Bundled libheif fallback in a bounded worker; HEIC/HEIF selection converts to JPEG for browser display and analysis. Real generated HEIC colour fixture tested. | Unusual profiles, motion/depth data and every iPhone variant are not exhaustively tested. Oversized or unsupported photos get a JPEG-export fallback. |
| Automatic photo privacy | Local, bundled English OCR detects text regions. Opaque covers are always applied to the search preview; resetting manual edits cannot remove automatic covers. Original remains private. | OCR is fallible, especially for small/blurred/handwritten/non-English text. Staff/finder review remains necessary. |
| Content moderation | Structured provider screening allows ordinary objects, holds ambiguous/sensitive photos for staff, and rejects flagged explicit/graphic material. Invalid responses/outages fail closed. | Requires your vision-provider key for automatic image classification. Automated model accuracy is not established by the fake-provider tests. |
| Photo review | Pending/review/rejected photos stay out of search. Staff inspect originals and previews, add privacy covers, and approve/reject with a checkbox and note. Automatic work uses leases; staff decisions cancel a stale worker result. | Human review quality requires real-user/staff testing. This does not prove ownership. |
| Email testing and activation path | Loopback-only local inbox captures verification/message/claim/pickup/match/operations emails. Local verification is explicitly simulated and grants no real campus badge. Real Resend transport and setup remain available. | Live delivery needs your real provider key and verified sender domain; those credentials are not in the download. |
| New-match notifications | Opt-in email for saved-search matches, with retry deduplication and suppression after read/deleted search/opt-out. | Live inbox delivery depends on the real mail configuration. |
| Retention | Disabled by default; previews eligible closed reports. Once enabled, the local worker queues old closed reports, hides them before deleting photos, retries failures, and removes associated private data. Open reviews and active work are protected. | Review the period before enabling. Cloud backup/version retention is a separate bucket policy. |
| Monitoring | Separate local health watcher; protected readiness/queue view; staff alerts; persisted AI request/known-cost tracking and guards. Unknown prices are separately counted. | This is not a provider billing hard cap, cloud uptime service, or verified production alert deployment. |
| Production retries | Authenticated maintenance endpoint and a reviewable OIDC Cloud Scheduler provisioning script. No shared service token needs to be stored in the job. | You must run provisioning with your Google Cloud account/permissions and confirm the job executes. No cloud resources were changed while preparing this build. |

## A useful local test

1. Sign in with the generated staff account. Use a separate browser profile to
   create a normal finder account, and another for a claimant.
2. Upload a found-item photo as the finder. Without an AI key, choose type and
   colours manually and confirm when/where you found it.
3. As staff, open **Operations & photo review → Run next background tasks**.
   Automatic OCR runs locally. Without a provider key, content screening asks for
   staff review. Inspect the original and covered preview, edit covers if needed,
   confirm the privacy check, and approve the photo.
4. A finder must also choose to share the preview through **My reports → Edit
   search preview**. Approval does not silently turn on preview sharing.
5. Search as the claimant. Check the thumbnail and the existing private claim,
   messaging, pickup and handoff flows. A distinguishing detail still needs a
   human review; recognizing a photo alone does not prove ownership.
6. Request a campus-email code from Account settings. In this local test mode,
   staff can open **Operations → Local test inbox** to inspect the captured code.
   Enter it in the requesting account and enable desired notifications. The
   account is marked as locally tested, not as a real verified campus mailbox.
7. Save a matching search with alerts on. Approve a new matching report and run
   background tasks. A generic possible-match email appears in the local inbox.

Original photos, verification codes, credentials and your local database are not
included in the ZIP. They are created on your device and excluded from Git.

## Enable real AI, optionally

Edit this build's real `.env` locally:

```dotenv
OPENROUTER_API_KEY=your-own-key
MOCK_MODE=false
```

Keep your existing configured model, or select a compatible vision/structured-output
model in `OPENROUTER_MODEL` and `VISION_MODEL`. Restart the services afterward.
The default image model is the existing project's `openai/gpt-6-luna`.

Recognition and safety classification are separate checks and can add provider
cost. OCR itself runs locally. The normal preview/submission still reuses the
recognition result; submission does not repeat the paid recognition call.

Default application guards are 300 requests and $5 of **known provider-reported
cost** per UTC day. A completed request can cross the cost threshold before its
receipt arrives; unknown prices, provider-side charges and lost receipts mean this
is not an account-level billing guarantee. Set provider-side limits separately.

## Enable real email, optionally

Configure a verified sending domain with Resend, then edit the real `.env`:

```dotenv
EMAIL_DELIVERY_MODE=resend
RESEND_API_KEY=your-own-private-key
EMAIL_FROM=FoundYou <updates@your-verified-domain.example>
```

Restart services and request a **new** verification email to a mailbox you control.
Enter the code received there. A local-test verification is not promoted to real
verification by changing the delivery mode; its real-email notifications remain
blocked until a genuine email verification succeeds.

The local inbox disappears outside the explicitly enabled loopback-only test
configuration. Do not deploy `LOCAL_TEST_MODE=true` or copy local test state into
production. Real provider acceptance still needs an inbox/delivery-log test. The
app sends only generic updates and sign-in links in notification emails, not
message bodies, claim evidence, photos, pickup notes or handoff codes.

## Retention controls

In the real `.env`:

```dotenv
RETENTION_ENABLED=false
RETENTION_DAYS=180
```

Start with the preview in Staff → Operations. Enable the policy only after you
have checked the period and backed up what you need. Once enabled, the background
worker deletes eligible expired reports automatically; the manual queue button
also requires a typed confirmation. Active reports, unresolved cases/open safety
reports and leased work are protected. Old closures without a reliable timestamp
start a new grace period instead of being deleted immediately.

Tombstoned reports cannot be viewed or edited while physical deletion retries.
Associated claims, messages, read cursors, alerts and report-linked review records
are removed after the photo deletion succeeds. Unrelated saved searches remain.
Cloud Storage soft-deleted/versioned objects and backups need a separate lifecycle
policy; this application cleanup does not promise to erase every backup.

## Production maintenance plan

Deploy the tested source with real production origin, secrets and staff UUIDs.
Then print a scheduler plan, using the actual Cloud Run **image-service origin**:

```bash
npm run schedule:plan -- --project YOUR_PROJECT_ID --service-url https://YOUR_IMAGE_SERVICE.a.run.app
```

The default command only prints the plan. Review it before adding `--apply`.
Applying creates/reuses a dedicated service account, grants Cloud Run invocation,
sets the allowed scheduler identity/audience, and creates/updates the minute-based
maintenance job. The app verifies Google's token and the exact configured account.
You need Google Cloud CLI authentication and permission to manage these resources.

After provisioning, verify a successful job execution and a fresh maintenance
stamp in the staff workspace. Actual production deployment, live email delivery,
uptime monitoring and billing-account alerts were not activated or verified here.

## What is still outside this first build

This is the first build targeting the biggest gaps, not an implementation of every
idea from both tables. These remain: object selection before recognition; full
photo draft recovery; automatic campus-location prefill/nearest-desk suggestions;
a dedicated serial-number scanner; public lost-item/community-return feeds; a
complete non-chat lost-item form; rewards/karma/donations/subscriptions/sponsors;
a native mobile app; institutional Emory SSO; institutional escalation; a distinct
last-seen/not-collected workflow; CAPTCHA/advanced bot detection.

Real-student usability studies, difficult-photo accuracy benchmarks, an Emory
partnership/departmental approval, presentation work and Linear assignments cannot
be established by application code. The included test plan is a plan, not evidence
that those activities happened. See `docs/real-user-test-plan.md`.

## Validation

Checks include existing upload/privacy/storage/chat/claim/agent scope suites,
new real HEIC/OCR tests, fake moderation/email providers, auth/CSRF/role checks,
automatic-cover/original-preservation checks, match notifications, metering,
retention grace/tombstones/failure retries and related-data cleanup. No real email
or paid AI is used by the self-checks. Synthetic tests do not establish real-world
recognition/moderation accuracy. Full browser visual review remains a local check.

The source snapshot contains all runtime source files from the verified GitHub
commit. The repository's non-runtime UI design PDF is omitted from this download;
it remains in GitHub. `SOURCE_VERSION.json` records the base version.
