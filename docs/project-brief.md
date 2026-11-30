# FoundYou presentation outline and rollout work

## What the app does

Finders report a collected item or an uncollected sighting. Image recognition helps
fill a report; manual entry remains possible. Searchers use chat or a form to find
possible matches and then provide private evidence. Finders or authorized staff
review claims, participants chat, agree a pickup, and verify a handoff code.

## What changed

1. Reliability: unique IDs/atomic state, retry-safe submissions and messages,
   cached photo analysis, manual fallback, deployment checks and health monitoring.
2. Privacy: private originals/evidence, staff-only review, opted-in screened
   previews, text covers, optional coarse public summaries and retention controls.
3. Usability: separated dashboards, messages and staff workspace, non-chat lost
   reports, similar-item suggestions, crop-before-analysis and opt-in photo recovery.
4. Operations: configurable campus desks, internal sensitive-item routing,
   optional email/SSO/CAPTCHA/billing integrations, usage guards and review queues.

## Demonstration sequence

Use synthetic belongings/data. Show a fresh photo's crop choice, manual correction,
photo recovery after refresh, a private versus public lost report, a similar-item
suggestion, private claim evidence, back-and-forth chat, pickup agreement and code
handoff. Then show staff review/desk configuration and the operations panel.
Explain that recognition, a photo or a campus-email badge alone does not prove
ownership. Distinguish fake test providers from any genuinely configured service.

## Honest limits

No official Emory partnership or institutional SSO activation is claimed. Automated
moderation/OCR can miss private or inappropriate content. Native host sources need
compilation/device validation. A local test run does not demonstrate deployed
uptime or real-student usability/recognition accuracy. Payments remain optional
and disabled without a configured provider; reward pledges are not escrow.

## Rollout tasks to assign manually

| Task | Suggested owner | Evidence of completion |
| --- | --- | --- |
| Local browser and actual iPhone HEIC walkthrough | Product/developer | Devices, cases, failures and follow-up fixes |
| Recruit consenting students and desk staff | Product/research | Consent process and anonymous completed task logs |
| Review moderation/text-cover misses | Privacy reviewer | Ground-truth labels and measured missed/false covers |
| Validate desk coordinates/hours/intake rules | Campus liaison | Authorization and a reviewed desk configuration |
| Obtain institutional SSO approval | Institutional administrator | Registered client/issuer and live callback test |
| Activate mail and retry scheduler | Operations | Real inbox receipt, provider logs and job execution |
| Validate optional funding terms | Business administrator | Test-mode checkout, cancellation and webhook checks |
| Compile native prototypes and review store policies | Mobile developer | Signed device builds and documented limitations |
| Production health/spend/retention review | Operations | Alert test, provider budget setup and cleanup dry run |

No Linear tasks were created and nobody was contacted automatically.
