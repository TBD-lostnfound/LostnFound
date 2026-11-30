# Small photos in the possible-match popup

Apply `FoundYou_Match_Preview_Photos.patch` after the previous dashboard/agent
patches on the existing working branch. Restart the image service, agent and UI.
This changes the preview policy intentionally: signed-in searchers can see a small
photo of an available item before submitting a claim. It does not approve ownership.

## What the popup shows

- A fresh authenticated item lookup supplies its preview URL. The frontend accepts
  only a same-origin photo/preview path for that exact item; AI text and browser
  drafts do not supply the image URL used in the popup.
- `GET /api/items/:id/preview` requires a valid account session. Available reports
  get a small JPEG, at most 320 × 240 pixels, preserving aspect ratio and without
  enlarging a smaller original. Metadata is omitted. Size query parameters cannot
  request the original. No public bucket/object access is added.
- Only the finder, configured staff or an approved claimant can access the stored
  full-size `/images/...` photo, private report details and pickup information.
  When an item is returned/withdrawn, other accounts cannot fetch its preview.
- Photos are generated from the existing stored image with Sharp, not another AI
  request. There is no storage migration, new package, secret or deployment setting.
- Missing/broken images leave the description and Request return control available,
  with a Retry item photo button. Reopening the popup refreshes the viewer's access.

Small previews can still reveal visible marks or text; resizing is not redaction.
Finders should avoid including ID numbers or bystanders. Claimants should provide
private identifying details not shown in the preview; the finder still reviews
the evidence before handing over an item. Home, About, report-form and help wording
now distinguish preview access from full-size photo/pickup access.

## Verify locally

```bash
npm --prefix image-recognition run typecheck
npm --prefix image-recognition run selfcheck
npm --prefix server run typecheck
npm --prefix server run selfcheck
npm --prefix ui run build
```

Checks cover sign-in, small image dimensions/metadata, fixed sizing, full-size and
private-detail gates, approved access, and unavailable-item preview restrictions.
Report/agent AI calls in the automated tests are simulated.

Use a second signed-in account to search a sample report. Click its match card or
Review matches: the popup should show the small photo immediately, without a claim.
Confirm pickup/private details stay absent, submit a claim, approve as finder, then
reopen the popup to see approved details. Check a narrow window on your own device.
The existing popup trigger and claim/dashboard/chat flows remain as before.
