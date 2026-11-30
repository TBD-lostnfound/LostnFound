# Dashboard depth and motion

Apply `FoundYou_Dashboard_3D_Style.patch` **after** the dashboards/messages patch,
on the existing `Gyajunior-patch-7` working branch. Do not reapply the earlier patch.
This is a UI-only follow-up; it changes no API, account, claim, storage or photo rules.

My reports gets a warm layered header with a floating backpack illustration.
Messages gets a navy header with raised chat artwork. Both use CSS perspective,
stacked shadows, depth on navigation cards, and actual account overview counts.
Report cards use a responsive two-column layout on desktop and one column on phones.
All existing edit, return, claim and conversation controls remain available.

The illustrations use existing Lucide icons and CSS, not a WebGL renderer or a new
asset/model dependency. They are decorative and hidden from assistive technology.
Overview counts come from the existing account response; a dash appears while loading.
Messages remain plain text, and neither messages nor private evidence are sent to AI.

Use **Pause motion** to stop the decorative floating effect. Device reduced-motion
settings disable that movement and hover transitions automatically. The visual
illustration remains visible with motion off. Reports and conversations do not bob.

```bash
git apply --check FoundYou_Dashboard_3D_Style.patch
git apply FoundYou_Dashboard_3D_Style.patch
npm --prefix ui run build
```

Restart the UI and open `/account/reports` and `/account/messages`. Check a narrow
phone-sized window, pause/resume, report editing, switching conversations and sending
a message. The production build and React DOM interaction checks passed during
preparation. The isolated browser could not reach the local preview server, so actual
rendering still needs a visual check on your device before committing the design.

## Finder and claimant characters

`FoundYou_Chat_Characters.patch` applies after the 3D styling patch. It replaces
only the Messages header illustration with two rounded robot characters: an orange
finder and a lavender claimant. The speech bubbles are illustrative, not real
messages or live typing indicators. The characters bob, blink and gesture gently;
the same Pause motion control and reduced-motion settings stop those animations.
The reports illustration and the real conversation controls remain as before.

The artwork is editable SVG and CSS inside `RobotConversation.tsx` and
`robotConversation.css`; it needs no image download, AI request or new dependency.
Its still artwork was rendered and inspected independently of the browser. The UI
build and existing report/message interaction checks also passed. Check the complete
page on your device, including a narrow window, before committing.
