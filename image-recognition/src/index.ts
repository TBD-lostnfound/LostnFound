import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { relative } from "node:path";
import { config } from "./config.js";
import { FinderReport } from "./schema.js";
import { ingestPhoto } from "./pipeline/ingest.js";
import { normalizePhoto } from "./pipeline/image.js";
import { postprocess } from "./pipeline/postprocess.js";
import { extract } from "./pipeline/vision.js";
import { readFoundMeta } from "./pipeline/metadata.js";
import { getImage, getItem, listItems } from "./store.js";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const num = (v: unknown) => (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true, model: config.visionModel, key_set: !!config.openrouterKey }));

app.post("/api/items", async (c) => {
  const body = await c.req.parseBody();
  const photo = body.photo;
  if (!(photo instanceof File)) return c.json({ error: "Send the image as multipart field 'photo'." }, 400);
  if (photo.size > MAX_UPLOAD_BYTES) return c.json({ error: "Photo is over 15 MB." }, 413);
  if (photo.size === 0 || !photo.type.startsWith("image/")) {
    return c.json({ error: "Choose a non-empty image file." }, 400);
  }
  let report: FinderReport | undefined;
  if (body.report !== undefined) {
    if (typeof body.report !== "string") return c.json({ error: "Invalid report." }, 400);
    try {
      const parsed = FinderReport.safeParse(JSON.parse(body.report));
      if (!parsed.success) return c.json({ error: "Please check your report details." }, 400);
      report = parsed.data;
    } catch {
      return c.json({ error: "Report must contain valid JSON." }, 400);
    }
  }
  try {
    const item = await ingestPhoto(Buffer.from(await photo.arrayBuffer()), {
      lat: num(body.device_lat), lng: num(body.device_lng),
      time: typeof body.device_time === "string" ? body.device_time : undefined,
    }, report);
    return c.json(item, 201);
  } catch (e) {
    console.error(e);
    return c.json({ error: e instanceof Error ? e.message : "Ingest failed" }, 502);
  }
});

// Reads a photo and returns what the vision model sees, without saving anything, so the
// finder can check and correct it before submitting.
app.post("/api/items/analyze", async (c) => {
  const body = await c.req.parseBody();
  const photo = body.photo;
  if (!(photo instanceof File)) return c.json({ error: "Send the image as multipart field 'photo'." }, 400);
  if (photo.size > MAX_UPLOAD_BYTES) return c.json({ error: "Photo is over 15 MB." }, 413);
  if (photo.size === 0 || !photo.type.startsWith("image/")) {
    return c.json({ error: "Choose a non-empty image file." }, 400);
  }
  try {
    const bytes = Buffer.from(await photo.arrayBuffer());
    // Read when the photo was taken before normalizing strips the EXIF data.
    const meta = await readFoundMeta(bytes, {});
    const x = postprocess((await extract(await normalizePhoto(bytes))).extraction);
    return c.json({
      category: x.category, item_type: x.item_type, item_type_other: x.item_type_other,
      colors: x.colors, brand: x.brand, caption: x.caption,
      taken_at: meta.time_source === "exif" ? meta.found_at : null,
    });
  } catch (e) {
    console.error(e);
    return c.json({ error: "Could not read the photo." }, 502);
  }
});

app.get("/api/items", async (c) => c.json(await listItems()));
app.get("/api/items/:id", async (c) => {
  const item = await getItem(c.req.param("id"));
  return item ? c.json(item) : c.json({ error: "not found" }, 404);
});

app.get("/images/:name", async (c) => {
  const jpeg = await getImage(c.req.param("name"));
  return jpeg ? c.body(new Uint8Array(jpeg), 200, { "Content-Type": "image/jpeg" }) : c.json({ error: "not found" }, 404);
});
app.use("/*", serveStatic({ root: relative(process.cwd(), config.publicDir) }));

export const server = serve({ fetch: app.fetch, port: config.port }, () => {
  console.log(`FoundYou image recognition on http://localhost:${config.port} (vision: ${config.visionModel}, key ${config.openrouterKey ? "set" : "MISSING"})`);
});
