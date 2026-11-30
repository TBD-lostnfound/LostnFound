> This version adds account sign-in and the `/account` dashboard. Read [the upgrade guide](../docs/upgrade.md)
> for current access controls, environment variables, migration, alerts, and smoke tests. Older design notes
> below describe the initial reporting/search UI; signed-in searchers can view small previews, while full-size photos and private pickup details require finder-approved access.

# Website UI

This folder contains the FoundYou website UI, built with React, TypeScript, and Vite. Icons come from `lucide-react`.

- `src/HomePage.tsx` — homepage component.
- `src/lostItemCategory.tsx` — lost item category page.
- `src/agentPage.tsx` — agent chat page.
- `src/main.tsx` — React entry point; renders the page based on the URL pathname.
- `src/globals.css` — the shared "Daylight" design: colors and font as CSS variables (`--fy-…`), the shared header, logo, back link, progress bar and buttons (`fy-…` classes), and the shared animations.
- `src/HomePage.css` — homepage styling.
- `src/SiteHeader.tsx` — logo and main navigation shared by the homepage and About page.
- `src/AboutPage.tsx` / `src/AboutPage.css` — About page and its styling.
- `src/reportItem.tsx` / `src/reportItem.css` — found item form and its styling.
- `src/lostItemCategory.css` — lost item category page styling.
- `src/agentPage.css` — agent chat page styling. Its class names all start with `agent-` so they don't affect the other pages.

Pages and navigation:

| URL | Component | Purpose |
| --- | --- | --- |
| `/` | `HomePage` | Homepage with the two report buttons and a How it works section for both the lost and found flows. |
| `/about` | `AboutPage` | What FoundYou is, the problem it solves (including waste from unclaimed items), what makes it different, and trust and safety. Each waste figure links to its source. Send feedback is not connected yet. |
| `/found/report` | `ReportItem` | Found item photo and details form. |
| `/lost/category` | `LostItemCategory` | First step of the lost item flow, showing six item categories. |
| `/lost/agent` | `AgentPage` | Chat with the FoundYou agent to describe the lost item and see possible matches. |

The pages use the Plus Jakarta Sans font, loaded from Google Fonts in `index.html`. Orange buttons always use dark text so they stay readable. All animations turn off when the device has reduce motion enabled.

Clicking **I Lost Something** on the homepage navigates to `/lost/category`. **See how it works** scrolls to the How it works section. You can also open that URL directly. Navigation currently uses `window.location.assign`, and `main.tsx` chooses the component without a routing library. Other paths currently render the homepage.

The category page displays Bookbag, Laptop & Technology, Water Bottle, Clothes & Apparel, Wallet, ID & Keys, and Other. The chosen category is passed to the agent as a hint in the first message; with Other, the agent asks what the item is. Bookbag is currently selected by default. Click a card to select it; Continue opens the agent page at `/lost/agent` with that category. Back to home and Go Back return to the homepage, and the FoundYou logo on every page links to the homepage. **About** in the navigation opens `/about`. Sign In still has a placeholder handler. **I Found Something** opens `/found/report`. The found item form is photo first. As soon as a photo is chosen, it is sent to `/api/items/analyze`, which returns what the AI sees (item, colors, description) without saving anything; the form shows this under **What we see**. Finders can open **Edit item type**, a type-to-search box over the agent's item types (everyday words such as iPad or AirPods suggest Tablet or Earbuds; anything with no match becomes Other and the typed words are added to the note), and **Edit colors** to change the colors (swatches from the fixed `colors` list in `docs/foundyou-tool-contract.md`, an exact-shade picker mapped to the closest listed color, or a description such as navy, which maps to blue), and can correct anything else in **Anything we got wrong or missed?**. If the photo can't be read, the color picker opens instead. **Where did you find it?** is a campus-area dropdown with an optional detail, sent as `Woodruff Library, 2nd floor`, the format the photo reader maps to a campus area. When it was found is shown in **What we see** ("Found on Friday, November 20 at 2:40 PM"). It defaults to today; if the photo records when it was taken (EXIF), `/api/items/analyze` returns it as `taken_at` and the form uses it, marked **From your photo**. **Edit time** opens Today/Yesterday shortcuts, a date picker for the last 90 days and an optional time. When the time came from the photo, Edit time first asks "Wait! Are you sure it was found at a different time?" with **Change date and time** and **Date and time is correct**. Changing the date clears the photo's time, and a missing time stays date-only. Submit sends the photo and a JSON `report` field as multipart data to `/api/items`, then shows the saved reference. Colors are only included when the finder changed or picked them, so otherwise the AI's colors are kept. The button is disabled while the photo is being read, while uploading, and after success; a failed request keeps the form available for retry.

The agent page opens on an empty chat and sends messages to `/api/chat`, preserving the assistant/tool history between turns. The sidebar shows the selected category and the colors/area from the latest actual search; an omitted area is shown as "All campus areas". Match cards come from `get_item` tool results. Clicking one opens a native dialog with its photo, description, recorded location/date, brand, and reference. "Review matches shown in this chat" opens the distinct items already returned in the conversation, rather than claiming to browse the whole inventory. Escape or Close dismisses the dialog. Photos use the website's `/images/` proxy. Back returns to the category page. FoundYou suggests candidates and does not determine ownership.

Install Node.js with npm, then run these commands from the repository root:

```sh
cd ui
npm install
npm run dev
```

Open the URL printed by Vite (normally http://localhost:5174).

Keep the development server running while editing the UI. Saved changes appear automatically in the browser. Press Control + C to stop the server. `npm install` installs all listed dependencies, including `lucide-react`.

Run `npm run build` to typecheck and create a production build.

Run `npm run preview` after building to preview the production build locally. When hosting the UI, configure the host to serve `index.html` for page routes such as `/lost/category` so direct visits and refreshes work.

The older React application lives in `../app/`; `ui/` is the website used by the current deployment.

Checks from the repository root:

```sh
npm --prefix ui run build
npm --prefix server run typecheck
npm --prefix server run selfcheck
npm --prefix image-recognition run typecheck
npm --prefix image-recognition run selfcheck
```

Both selfchecks use fake responses; the report-flow check also uses temporary storage and performs no paid AI requests. For a manual smoke test, start all three services, submit a sample photo with a known campus location and no time, check that the form shows a reference, search for it in chat, and open its match card. Check retry behavior with the image service stopped. Sign-in, claim confirmation, and notifications remain separate work; use sample photos because access controls are not implemented yet.

Account settings are at `/account/reports/settings`. Messages include contact
controls, read receipts, expiring typing activity, approved pickup proposals and
handoff codes. My reports includes a crop/privacy-cover editor for search previews.
Email setup and manual checks are in [community-upgrade.md](../docs/community-upgrade.md).

Staff use a separate workspace at `/staff` with overview, safety, claims, campus
inventory, cases and returns pages. `/account/reports/staff` is a compatibility
entry to that workspace. Personal dashboards now show only the user's own activity,
even for staff. See [staff-workspace.md](../docs/staff-workspace.md).
