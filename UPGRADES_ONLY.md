# Combined FoundYou upgrades — for the original repository

This combined source patch applies directly to GitHub main commit
`24402a17a114a7e71d759ae9228607bb1da3b6c6` of
`TBD-lostnfound/LostnFound`. It includes both the earlier local-build upgrades and
the additional features. The separately downloaded ZIP and the earlier
`FoundYou_Additional_Upgrades.patch` are **not prerequisites**.

It contains changed/new source, tests and configuration templates only. It does
not contain your real `.env`, credentials, uploaded photos or account database.
Do not also apply the earlier patches after applying this combined patch.

## Apply locally

Stop the running FoundYou services with Ctrl+C. Put
`FoundYou_Combined_Upgrades.patch` inside your original `LostnFound` folder.
From that folder in VS Code, run:

```bash
git apply --check FoundYou_Combined_Upgrades.patch &&
git apply FoundYou_Combined_Upgrades.patch &&
npm run setup &&
npm run check
```

Then run `npm run dev` and open http://localhost:5174.

The `--check` step makes no changes. If it reports conflicts, stop and inspect the
checkout version (`git log -1 --oneline` and `git status --short --branch`); do not
force the patch or discard your local work. Setup preserves existing accounts and
valid service tokens. Additive state migration preserves reports, claims and
conversations. No runtime data file is part of the patch.

`npm run setup` is for local, loopback-only use. It preserves existing provider
keys/settings and fills missing local configuration. It refuses a cloud bucket or
non-local browser origin. Existing real provider configuration can still make paid
calls when you use the running app; automated self-checks use fake providers.
`START_HERE.md` describes the local account bootstrap, service launcher, photo
screening, monitoring, email and retention controls.

**Existing reports:** automatic photo screening is enabled by default. Previously
unscreened photos can wait for screening or staff review before appearing in
search. They are not deleted by this change. Staff can review them under
`/staff/operations`. Full-size access for owners and approved claimants remains
separately controlled.

## Where to find the upgrades

| Route or flow | Behavior |
| --- | --- |
| `/lost/form` | Complete non-chat lost-item search/report form, private identifying description and serial, optional reward pledge, and explicit public-summary consent. A no-match result can broaden to all campus areas. |
| `/community` | Public, opt-in coarse lost/found/sighting summaries. No names, private notes, serials, exact pickup details or photo bytes. “I found a similar item” requires sign-in and one of that finder's own collected reports. It starts no automatic ownership approval. |
| `/community/mine` | Private lost reports, suggested found reports, status/sharing controls, permanent lost-report deletion, public sharing controls for owned found reports and private return points. |
| `/community/history` | Coarse opted-in completed returns. This is not a public message history or a guarantee that a return was correct. |
| `/community/tools` | Private label OCR for serial-number suggestions and configured pickup-desk suggestions. The OCR result is not saved automatically or used to grant a claim. |
| `/found/report` | Every photo is normalized before a whole-photo/crop choice. Analysis waits for that choice. The chosen image is both analyzed and saved; cached analysis still matches the submitted image. Optional photo draft recovery uses IndexedDB with a 24-hour logical expiry. |
| `/found/report` — mode | “Collected” and “Last seen here — not collected” are distinct. Sightings cannot accept claims, do not appear as held-item search matches, and only enter the public feed with consent. A finder must confirm physical collection before conversion; staff desk receipt also records collection. |
| `/staff/operations` | Staff can configure authorized desks, coordinates, hours, sensitive-item intake and approved sponsor listings. Revision checks prevent one staff member's stale settings from overwriting another's. |
| Staff review queues | IDs/cards, medication, jewelry and laptops automatically create an internal review case and generic operations alert. This never claims that Emory or campus safety was contacted. |
| `/community/support` | Optional donation, sponsorship contribution and supporter subscription checkout. Core recovery functions remain free. A generic supporter badge needs signed provider events. Payment does not grant staff access or affect claim decisions. |
| Production mobile website | Install manifest and minimal offline notice. API responses, account pages and photos are not cached by the service worker. |
| `mobile/android`, `mobile/ios` | Native host source prototypes for the HTTPS site. They require SDKs, compilation, signing and device testing. They are not completed store releases or a rewritten offline-native application. See `mobile/README.md`. |

## Photo draft privacy

Photo recovery is off until the finder opts in. Avoid enabling it on a shared
device. Source/chosen photos and existing text draft can be restored after a
refresh. Discard, successful submission and signing out clear the saved photo.
Expired drafts become unavailable after 24 hours and are purged when the app
next opens; a closed browser cannot run a background physical-deletion timer.
Browser storage may be unavailable or evicted. If storage cleanup fails, use the
browser's site-data controls. Local device storage is not a cloud backup.

## Location and custody

Photo metadata can suggest a coarse campus area when it is near a configured
desk. It does not automatically prove where the item was found. The optional
current-location button asks permission and computes nearby desks on the device;
it does not save device coordinates. Confirm the actual found area and keep it
separate from the current holding/pickup location. Sensitive items should follow
an authorized institution's procedure; configured desks are not evidence of a
partnership. The distance is a straight-line estimate, not directions or a live
opening-hours check.

## Optional outside integrations

All are disabled when their keys/settings are blank. The ordinary local flows
and first ZIP's simulated-email inbox do not require them.

### CAPTCHA

Register a Cloudflare Turnstile widget for the actual browser hostname. Set both
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in the real root `.env` and restart.
Server validation checks success, hostname, action and token replay; the secret
never goes to the browser. It protects account entry, new reports, similar-item
suggestions, serial scans, checkouts and agent chat. Configure/test the correct
hostname before enabling. A missing half of the configuration fails closed.

### Institutional SSO

Obtain institutional approval and a registered OIDC client. Configure:

```dotenv
OIDC_ISSUER=https://YOUR-APPROVED-ISSUER
OIDC_CLIENT_ID=your-registered-client-id
OIDC_CLIENT_SECRET=your-private-client-secret
```

Register the exact callback URL:
`PUBLIC_ORIGIN` + `/api/account/auth/sso/callback`.
The implementation uses authorization code + PKCE, a browser-bound expiring state,
nonce and verified signed ID tokens. Institutional identities are keyed by issuer
and subject. Existing password accounts are not silently merged by email. Staff
access is still assigned by account UUID; SSO or a verified mailbox never makes
someone staff. This is a generic integration: **an Emory client/issuer/approval
has not been supplied or tested**. Native-host SSO brokerage is not completed;
use a browser for institutional sign-in.

### Payments and funding

Configure your own Stripe business/account, terms, supported payment methods and
webhook endpoint. Start with test mode:

```dotenv
STRIPE_SECRET_KEY=your-private-test-key
STRIPE_WEBHOOK_SECRET=your-test-signing-secret
STRIPE_SUBSCRIPTION_PRICE=your-recurring-price-id
```

Forward test webhook events to `/api/integrations/stripe`. Subscribe to:
`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.expired`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`.
Configure Stripe's customer portal for cancellation/payment management. Check the
exact recurring price/currency/terms in Stripe before enabling subscriptions.

The backend creates hosted checkouts with retry keys. A success-page redirect is
not proof of payment. Signed events confirm payment; duplicate events are ignored
and older subscription events do not reactivate a cancelled badge. Subscription
checkout is prevented while a recent checkout or active subscription already
exists. No funds were moved or provider accounts configured while preparing the
patch. Sponsorship contributions never automatically publish a sponsor name.
Rewards are voluntary pledges only: no escrow, bounty marketplace or automated
finder payout is implemented. Return points have no monetary value and are
credited once for a distinct code-confirmed handoff, without a public leaderboard.

## Retention and validation

The first build's optional retention policy remains off by default. When enabled,
it also removes old resolved/withdrawn lost-form reports and their suggestions.
Return points survive report-photo cleanup. Open staff cases still protect found
reports from scheduled deletion. Cloud backups/version policies remain separate.

`npm run check` includes the existing backend suites plus new real crop/serial OCR,
public-feed privacy, manual matching/DST, sighting restrictions, internal routing,
configured desks, CAPTCHA replay, signed payment event and OIDC security tests.
UI fixtures exercise crop-before-analysis and local photo restoration. External
providers in tests are fake; no paid requests, email or financial transfers run.

Still requiring outside participation: real student/staff usability sessions,
difficult-photo accuracy studies, institutional partnership/SSO approval, live
provider/domain activation, native SDK/device/store validation and actual cloud
monitoring/scheduler activation. Planned work is not reported as completed study
results. `docs/real-user-test-plan.md` and `docs/project-brief.md` support that work.

Provider references for setup: [Turnstile validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [OIDC client library](https://github.com/panva/openid-client), [Stripe webhooks](https://docs.stripe.com/webhooks). In a cloud deployment, configure these settings/secrets on the appropriate backend service; a local `.env` is never uploaded by the deployment allowlist.
