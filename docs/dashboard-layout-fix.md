# Dashboard and report layout fix

Apply this follow-up only after `FoundYou_Combined_Upgrades.patch`. It is not the
combined feature patch and does not require the earlier ZIP. Place
`FoundYou_Dashboard_Layout_Fix.patch` in your `LostnFound` folder and run:

```bash
git apply --check FoundYou_Dashboard_Layout_Fix.patch &&
git apply FoundYou_Dashboard_Layout_Fix.patch &&
npm --prefix ui run selfcheck &&
npm --prefix ui run build
```

Refresh http://localhost:5174. If the app is stopped, start it with `npm run dev`.
No dependency reinstall or backend restart is needed for these frontend changes.

## Changes

- Replaced the inline photo-draft label that painted overlapping card fragments
  with a separate block and aligned checkbox/text grid.
- Aligned checkbox/radio controls across report, account, staff and community
  forms. Text inputs/selects retain full width; checkboxes no longer stretch.
- Added consistent spacing between report field groups and full-width pickup
  and serial inputs. Kept location suggestions beside the actual location field,
  inside an optional expandable section.
- Grouped report mode and sharing preferences with clear labels. Existing crop,
  photo recovery, serial, location and sharing handlers remain connected.
- Kept the photo panel's content near the viewport top on desktop instead of
  centering it against the full height of a long form. Mobile still stacks it.
- Normalized dashboard buttons, form fields, review notes, card boundaries and
  navigation wrapping while retaining the existing navy/orange theme and 3D art.
- Kept selected conversation text dark on its light selection background.
- Accounted for the local-mode banner in the agent page height so its composer
  fits the viewport.

## Validation

The UI functional check and production build passed. Existing personal dashboard,
conversation and staff interaction fixtures were exercised. Browser checks used
synthetic accounts/items and intercepted API fixtures, not real user data.

Chromium layout checks covered 25 page routes at 1440, 768 and 390 pixels, plus
320-pixel checks for the report form, messages, staff operations and lost-item
form. They checked document overflow, visible form/control bounds, checkbox sizes
and page errors; report upload/crop/analysis was exercised in the browser. A
focused follow-up checks selected-conversation text contrast and shared controls.
Screenshots were reviewed internally. These checks are not a guarantee for every
browser, device, font or possible content length.

No backend/API, authentication, staff-role, moderation, storage or data-retention
rules are changed by this layout patch. No accounts, uploads, real environment
settings or credentials are included.
