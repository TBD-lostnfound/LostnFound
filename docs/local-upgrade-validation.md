# Local upgrade validation — 30 November 2026

Base: GitHub main `24402a17a114a7e71d759ae9228607bb1da3b6c6`.

## Passed in the preparation environment

- Fresh `npm run setup`: locked installation of all three packages and private
  local staff-account bootstrap. A second bootstrap preserved existing accounts.
- `npm run check`: image and agent TypeScript checks; existing upload, storage,
  messaging, community, staff and prompt-scope suites; new local-upgrade suite;
  UI TypeScript and production build.
- New suite: genuine generated HEIC colour/dimension decoding; invalid HEIC rejection;
  actual bundled English OCR; fake-provider moderation allow/review/reject and
  invalid-output fallback; mandatory opaque covers while preserving the original;
  authentication, CSRF and staff gates; captured verification without real campus
  badges; opted-in saved-match email; AI request/cost receipts and limits; guarded
  readiness; retention opt-in, grace period, tombstones, physical-deletion failure,
  retries and associated-data removal.
- Real HTTP startup smoke: all three services start together, generated staff can
  sign in through Vite, operations/local inbox are protected, no-key manual-report
  capability is exposed, authenticated mock agent chat and maintenance work,
  independent monitor reports healthy, launcher stops its own children, and the
  monitor exits nonzero when they are down.
- React DOM/API fixtures: staff and personal dashboard sections, existing messaging
  and photo-match interactions; operations review images remain closed until
  requested; photo approval requires a checkbox/note/revision; simulated email is
  escaped text; retention requires exact confirmation; denied staff data stays out
  of the dashboard. These are component interactions, not full-browser visual tests.
- Patch whitespace check and clean application to the recorded baseline.

## Not established by these checks

No paid AI or real email provider was used in the self-checks. No cloud deployment,
Cloud Scheduler execution, production uptime/billing alert, institutional SSO,
real-student study, exhaustive iPhone photo coverage, or real-world moderation
accuracy is claimed. Complete a local browser walkthrough and separately validate
provider and production configuration before deploying. See `START_HERE.md` and
`docs/real-user-test-plan.md` for remaining work.

## Additional upgrades

The incremental upgrade adds `check-extensions.mjs` and `ui/check-upgrade-ui.cjs`.
The checks cover public-summary consent/private-field exclusion; owned lost-form
reports and deduplicated similar-item suggestions; manual broadening/date-only
DST handling; sighting claim denial; internal sensitive-item routing; staff-only
configuration; real crop/serial OCR; server-side CAPTCHA/replay; hosted checkout
retry isolation and signed/deduplicated events; subscription event ordering; OIDC
PKCE/state/browser/nonce/replay and ID-token signature checks without staff-role
escalation; crop-before-analysis; binary/text draft restoration; sign-out cleanup
and logical expiry. Existing verified-code handoff checks also assert return-point
credit happens once during concurrent verification.

The combined local launcher/agent/operations smoke test passed. Backend runtime
and UI dependency audits reported zero vulnerabilities at preparation time.
Existing staff/personal/message/match-popup and operations React fixtures passed
against this source. PWA manifest and Android manifest parse checks passed. Native
SDK compilation, signing, visual/device testing, store approval and actual outside
provider activation are not covered. See `UPGRADES_ONLY.md` for exact scope.
