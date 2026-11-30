import { renderPreview } from "./preview.js";
import { processMail } from "./community.js";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { config } from "./config.js";
import { FinderReport, ITEM_TYPES, CATEGORY_OF, COLORS } from "./schema.js";
import {
  ingestPhoto,
  publicItem,
  processOneAnalysis,
} from "./pipeline/ingest.js";
import { normalizePhoto } from "./pipeline/image.js";
import { postprocess } from "./pipeline/postprocess.js";
import { extract } from "./pipeline/vision.js";
import { readFoundMeta } from "./pipeline/metadata.js";
import { getImage } from "./store.js";
import { identity, csrf, internal, opaque, digest, canViewPhoto } from "./auth.js";
import { readState, transaction, takeLimit } from "./state.js";
import { accounts } from "./account.js";
import { cleanupDemoItems, enableDemo } from "./demo.js";
import { CAMPUS_AREAS } from "./pipeline/areas.js";
enableDemo();
const app = new Hono();
app.use(
  "*",
  bodyLimit({
    maxSize: 16 * 1024 * 1024,
    onError: (c) => c.json({ error: "Request is too large." }, 413),
  }),
);
app.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  if (
    !["GET", "HEAD"].includes(c.req.method) &&
    !c.req.path.startsWith("/api/internal/")
  ) {
    if (c.req.header("origin") !== new URL(config.publicOrigin).origin)
      return c.json(
        { error: "Use the FoundYou website to make this request." },
        403,
      );
  }
  await next();
});
app.onError((e, c) => {
  console.error("Request failed:", e.message);
  return c.json(
    { error: "We could not complete that request. Please try again." },
    500,
  );
});
app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/api/account", accounts);
app.get("/api/items/types", (c) =>
  c.json({
    item_types: ITEM_TYPES.map((value) => ({
      value,
      label: value.replace(/_or_/g, " or ").replace(/_/g, " "),
      category: CATEGORY_OF[value],
    })),
    colors: [...COLORS, "multicolor"],
    areas: CAMPUS_AREAS,
  }),
);
app.use("/api/items", async (c, next) => {
  const auth = await identity(c);
  if (!auth)
    return c.json({ error: "Sign in to report or search for an item." }, 401);
  if (c.req.method !== "GET" && !csrf(c, auth.session))
    return c.json({ error: "Refresh your session and try again." }, 403);
  await next();
});
app.use("/api/items/*", async (c, next) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  if (c.req.method !== "GET" && !csrf(c, auth.session))
    return c.json({ error: "Refresh your session and try again." }, 403);
  await next();
});
async function photoFrom(c: Context) {
  const body = await c.req.parseBody();
  const photo = body.photo;
  if (
    !(photo instanceof File) ||
    photo.size === 0 ||
    photo.size > 15 * 1024 * 1024 ||
    !photo.type.startsWith("image/")
  )
    return null;
  return { body, bytes: Buffer.from(await photo.arrayBuffer()) };
}
app.post("/api/items/analyze", async (c) => {
  const auth = (await identity(c))!;
  if (!(await takeLimit(`analyze:${auth.user.id}`, 30, 3600000)))
    return c.json(
      {
        error:
          "Photo reading limit reached. Enter the details manually or try later.",
      },
      429,
    );
  const photo = await photoFrom(c);
  if (!photo)
    return c.json({ error: "Choose a non-empty photo under 15 MB." }, 400);
  try {
    const jpeg = await normalizePhoto(photo.bytes);
    const meta = await readFoundMeta(photo.bytes, {});
    const vision = await extract(jpeg);
    const x = postprocess(vision.extraction);
    const id = opaque();
    const taken_at = meta.time_source === "exif" ? meta.found_at : null;
    await transaction((s) => {
      s.analyses = s.analyses
        .filter((a) => a.userId !== auth.user.id)
        .slice(-500);
      s.analyses.push({
        id,
        userId: auth.user.id,
        photoHash: digest(jpeg.toString("base64")),
        expires: Date.now() + 30 * 60000,
        extraction: vision.extraction,
        model: vision.model,
        latency_ms: vision.latency_ms,
        cost_usd: vision.cost_usd,
        taken_at,
      });
    });
    return c.json({
      analysis_id: id,
      item_type: x.item_type,
      item_type_other: x.item_type_other,
      colors: x.colors,
      brand: x.brand,
      caption: x.caption,
      taken_at,
    });
  } catch {
    return c.json(
      {
        error:
          "Photo reading is unavailable. Choose an item type and colors to save a manual report.",
      },
      502,
    );
  }
});
app.post("/api/items", async (c) => {
  const auth = (await identity(c))!;
  if (!(await takeLimit(`upload:${auth.user.id}`, 60, 3600000)))
    return c.json({ error: "Report limit reached. Try later." }, 429);
  const photo = await photoFrom(c);
  if (!photo)
    return c.json({ error: "Choose a non-empty photo under 15 MB." }, 400);
  let raw: unknown;
  try {
    raw =
      typeof photo.body.report === "string"
        ? JSON.parse(photo.body.report)
        : null;
  } catch {
    return c.json({ error: "Report must be valid JSON." }, 400);
  }
  const p = FinderReport.safeParse(raw);
  if (!p.success) return c.json({ error: "Check the report details." }, 400);
  if (Date.parse(p.data.found_at) > Date.now() + 60000)
    return c.json({ error: "The found date cannot be in the future." }, 400);
  const requestId = c.req.header("idempotency-key") ?? "";
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))
    return c.json({ error: "Refresh the form before submitting." }, 400);
  try {
    const item = await ingestPhoto(
      photo.bytes,
      auth.user.id,
      requestId,
      p.data,
      typeof photo.body.analysis_id === "string"
        ? photo.body.analysis_id
        : undefined,
    );
    return c.json({ id: item.id, analysis_status: item.analysis_status }, 201);
  } catch (e) {
    console.error("Report save:", (e as Error).message);
    return c.json(
      {
        error:
          (e as Error).message.startsWith("Choose ") ||
          (e as Error).message.startsWith("The photo preview") ||
          (e as Error).message.startsWith("This submission")
            ? (e as Error).message
            : "Your report could not be saved. Please try again.",
      },
      400,
    );
  }
});
app.get("/api/items", async (c) =>
  c.json(
    (await readState()).items
      .filter((i) => i.system.status === "available")
      .map(publicItem),
  ),
);
app.get("/api/items/:id", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const state = await readState();
  const item = state.items.find(i => i.id === c.req.param("id"));
  if (!item) return c.json({ error: "Not found." }, 404);
  const allowed = canViewPhoto(auth.user.id, item, state);
  if (item.system.status !== "available" && !allowed)
    return c.json({ error: "This item is no longer available." }, 404);
  return c.json({
    ...publicItem(item),
    photo_access: allowed ? "granted" : "approval_required",
    preview_url: !item.preview_hidden || allowed ? `/api/items/${encodeURIComponent(item.id)}/preview` : "",
    ...(allowed ? {
      image_url: item.image_url,
      description: item.caption,
      location_detail: item.finder_report?.location ?? item.area,
      pickup_location: item.pickup_location ?? "",
    } : {}),
  });
});
app.get("/api/items/:id/preview", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const state = await readState();
  const item = state.items.find(i => i.id === c.req.param("id"));
  if (!item || (item.system.status !== "available" && !canViewPhoto(auth.user.id, item, state)))
    return c.json({ error: "This item is no longer available." }, 404);
  if (item.preview_hidden && !canViewPhoto(auth.user.id, item, state)) return c.json({ error: "The finder has not shared this preview." }, 403);
  const original = await getImage(`${item.id}.jpg`);
  if (!original) return c.json({ error: "Photo not found." }, 404);
  // Fixed small preview, without metadata. Full image bytes keep their own approval gate.
  const preview = await renderPreview(original, item.preview_edit);
  return c.body(new Uint8Array(preview), 200, { "Content-Type": "image/jpeg" });
});
app.get("/images/:name", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const name = c.req.param("name");
  const s = await readState();
  const item = s.items.find((i) => `${i.id}.jpg` === name);
  const allowed = item && canViewPhoto(auth.user.id, item, s);
  if (!allowed) return c.json({ error: "Approved access is required." }, 403);
  const bytes = await getImage(name);
  return bytes
    ? c.body(new Uint8Array(bytes), 200, { "Content-Type": "image/jpeg" })
    : c.json({ error: "Not found." }, 404);
});
app.get("/api/internal/items", async (c) =>
  internal(c)
    ? c.json((await readState()).items)
    : c.json({ error: "Not found." }, 404),
);
app.post("/api/internal/notifications/process", async c => {
  if (!internal(c)) return c.json({ error: "Not found." }, 404);
  return c.json({ accepted: await processMail() });
});
app.post("/api/internal/chat-limit", async (c) => {
  if (!internal(c)) return c.json({ error: "Not found" }, 404);
  const { userId } = await c.req.json();
  if (
    typeof userId !== "string" ||
    !(await readState()).users.some((x) => x.id === userId)
  )
    return c.json({ error: "Not found" }, 404);
  return (await takeLimit(`chat:${userId}`, 60, 3600000))
    ? c.json({ ok: true })
    : c.json({ error: "Limit reached" }, 429);
});
app.post("/api/internal/process-analysis", async (c) => {
  if (!internal(c)) return c.json({ error: "Not found." }, 404);
  return c.json({ processed: await processOneAnalysis() });
});
export const server = serve({ fetch: app.fetch, port: config.port }, () =>
  console.log(`FoundYou image service on port ${config.port}`),
);
let working = false;
const timer = setInterval(async () => {
  if (working || !config.openrouterKey) return;
  working = true;
  try {
    await processOneAnalysis();
  } catch (e) {
    console.error("Analysis retry failed:", (e as Error).message);
  } finally {
    working = false;
  }
}, 60000);
timer.unref();
const mailTimer = setInterval(() => { void processMail().catch(() => {}); }, 30000);
mailTimer.unref();
// Demo mode: delete old demo reports once at startup, then every hour.
void cleanupDemoItems().catch((e) => console.error("Demo cleanup failed:", (e as Error).message));
const demoTimer = setInterval(() => { void cleanupDemoItems().catch((e) => console.error("Demo cleanup failed:", (e as Error).message)); }, 3600000);
demoTimer.unref();
server.on("close", () => { clearInterval(timer); clearInterval(mailTimer); clearInterval(demoTimer); });
