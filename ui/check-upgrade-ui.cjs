const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  { JSDOM } = require("jsdom");
const root = __dirname,
  React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { indexedDB } = require("fake-indexeddb");
const NodeFile = globalThis.File;
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost:5174/found/report",
  pretendToBeVisual: true,
});
for (const n of [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
  "Event",
  "location",
  "history",
  "localStorage",
])
  globalThis[n] = n === "window" ? dom.window : dom.window[n];
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.indexedDB = indexedDB;
globalThis.URL.createObjectURL = () => "blob:fixture";
globalThis.URL.revokeObjectURL = () => {};
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
dom.window.scrollTo = () => {};
const catalog = {
    photo_reading_available: true,
    item_types: [
      { value: "backpack", label: "Backpack", category: "bags" },
      { value: "wallet", label: "Wallet", category: "wallets_ids_cards" },
    ],
    colors: ["blue", "black"],
    areas: ["Woodruff Library", "Cox Hall"],
  },
  calls = [];
let jpeg;
globalThis.fetch = async (url, opt = {}) => {
  const p = new URL(url, "http://localhost:5174").pathname,
    body = opt.body;
  calls.push({ p, opt });
  let data;
  if (p === "/api/public/bot-config") data = { enabled: false, siteKey: "" };
  else if (p === "/api/account/session")
    data = {
      user: { id: "fixture-user", username: "fixture-user", staff: true },
      csrf: "fixture",
    };
  else if (p === "/api/items/types") data = catalog;
  else if (p === "/api/public/campus/desks") data = { desks: [] };
  else if (p === "/api/items/prepare")
    data = { jpeg, taken_at: "2026-09-20T10:00:00-04:00", location_hint: null };
  else if (p === "/api/items/analyze")
    data = {
      analysis_id: "preview-fixture",
      item_type: "backpack",
      colors: ["blue"],
      brand: null,
      caption: "A blue backpack.",
      taken_at: null,
    };
  else if (p === "/api/public/community")
    data = {
      notice: "Only explicitly shared coarse summaries.",
      lost: [],
      found: [],
      history: [],
      sponsors: [],
      payments: { donations: false, subscriptions: false },
    };
  else if (p === "/api/account/lost-posts")
    data =
      opt.method === "POST"
        ? { id: "lost-post" }
        : { posts: [], returnPoints: 0 };
  else if (p === "/api/account/dashboard") data = { items: [] };
  else if (p === "/api/account/find-matches")
    data = { items: [], canBroaden: true };
  else throw Error("Unexpected UI fixture request " + p);
  return { ok: true, status: 200, json: async () => structuredClone(data) };
};
(async () => {
  const sharp = require("../image-recognition/node_modules/sharp");
  jpeg = (
    await sharp({
      create: { width: 120, height: 80, channels: 3, background: "blue" },
    })
      .jpeg()
      .toBuffer()
  ).toString("base64");
  const out = path.join(root, "node_modules/.cache/upgrade-ui.cjs");
  await require("esbuild").build({
    stdin: {
      contents:
        'export {default as ReportItem} from "./src/reportItem";export {default as FeatureHub} from "./src/FeatureHub";export {refreshSession,clearAccountDrafts} from "./src/api";export * from "./src/photoDraft";',
      resolveDir: root,
      loader: "tsx",
    },
    outfile: out,
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    loader: { ".css": "empty" },
    external: ["react", "react/jsx-runtime"],
  });
  const ui = require(out);
  await ui.refreshSession();
  let app;
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 35));
    });
  const text = () => document.body.textContent;
  const button = (t) =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === t,
    );
  const click = async (b) => {
    assert.ok(b);
    await act(async () => b.click());
    await settle();
  };
  const input = async (el, v) => {
    const proto =
      el.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : el.tagName === "SELECT"
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
      el.dispatchEvent(
        new Event(el.tagName === "SELECT" ? "change" : "input", {
          bubbles: true,
        }),
      );
    });
    await settle();
  };
  async function mount(Component, props = {}) {
    if (app) await act(async () => app.unmount());
    document.body.innerHTML = '<div id="root"></div>';
    app = createRoot(document.getElementById("root"));
    await act(async () => app.render(React.createElement(Component, props)));
    await settle();
  }
  await mount(ui.ReportItem);
  const file = new NodeFile([Buffer.from(jpeg, "base64")], "object.jpg", {
      type: "image/jpeg",
    }),
    picker = document.querySelector("input[type=file]");
  Object.defineProperty(picker, "files", { value: [file], configurable: true });
  await act(async () =>
    picker.dispatchEvent(new Event("change", { bubbles: true })),
  );
  await settle();
  assert.match(text(), /Select the object before AI reads it/);
  assert.equal(
    calls.filter((x) => x.p === "/api/items/analyze").length,
    0,
    "No paid analysis before crop choice",
  );
  const keep = [...document.querySelectorAll("label")]
    .find((l) => l.textContent.includes("Save this photo draft"))
    .querySelector("input");
  await click(keep);
  await click(button("Use whole photo and continue"));
  assert.equal(calls.filter((x) => x.p === "/api/items/analyze").length, 1);
  await settle();
  const key = "foundyou:fixture-user:report-photo",
    stored = await ui.loadPhotoDraft(key);
  assert(stored?.source && stored.photo);
  assert.equal(stored.cropPending, false);
  await mount(ui.ReportItem);
  assert.match(text(), /photo and text draft were restored/i);
  assert.equal(
    document.querySelector("input[type=file]").files.length,
    0,
    "Binary draft restores without file re-selection",
  );
  await ui.clearAccountDrafts();
  assert.equal(await ui.loadPhotoDraft(key), undefined);
  await ui.savePhotoDraft("expired", {
    source: file,
    sourceName: file.name,
    cropPending: true,
    takenAt: null,
    hint: "",
    expires: Date.now() - 1,
  });
  await ui.prunePhotoDrafts();
  assert.equal(await ui.loadPhotoDraft("expired"), undefined);
  await mount(ui.FeatureHub, { section: "form" });
  assert.match(text(), /Report and search without chat/);
  const publicBox = [...document.querySelectorAll("label")]
    .find((l) => l.textContent.includes("I choose to publish"))
    .querySelector("input");
  assert.equal(publicBox.checked, false);
  await click(button("Search reports"));
  assert.match(text(), /No matches found/);
  await click(button("Broaden search to all campus areas"));
  const body = JSON.parse(
    calls.filter((x) => x.p === "/api/account/find-matches").at(-1).opt.body,
  );
  assert.equal(body.broaden, true);
  assert.equal(body.keywords, "");
  await mount(ui.FeatureHub, { section: "feed" });
  assert.match(text(), /No publicly shared lost reports/);
  assert.equal(document.querySelector("textarea"), null);
  assert.ok(document.querySelector('a[href="/lost/form"]'));
  await act(async () => app.unmount());
  dom.window.close();
  fs.unlinkSync(out);
  console.log(
    "PASS: crop choice precedes AI; one analysis after choice; opt-in IndexedDB photo/text restore without file re-selection; sign-out cleanup and expiry; non-chat form and broadening; public sharing defaults off; public feed has no private form. React DOM/API fixtures.",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
