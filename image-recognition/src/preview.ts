import sharp, { type OverlayOptions } from "sharp";
import { z } from "zod";
import type { Hono } from "hono";
import type { PreviewEdit } from "./schema.js";
import { identity } from "./auth.js";
import { config } from "./config.js";
import { transaction } from "./state.js";
const rect = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().min(.01).max(1), height: z.number().min(.01).max(1) }).strict()
  .refine(r => r.x + r.width <= 1.000001 && r.y + r.height <= 1.000001);
const edit = z.object({ crop: rect, blur: z.array(rect).max(12) }).strict();
export function registerPreview(accounts: Hono) {
  accounts.put("/items/:id/preview", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ revision: z.number().int().positive(), edit, visible: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Keep crop and blur rectangles inside the photo (up to 12 areas)." }, 400);
    const status = await transaction(s => {
      const item = s.items.find(i => i.id === c.req.param("id") && (i.owner_id === auth.user.id || config.staffIds.includes(auth.user.id)));
      if (!item || item.deletion_pending) return 404;
      if ((item.revision ?? 1) !== input.data.revision) return 409;
      item.preview_hidden = !input.data.visible;
      if (item.finder_report) item.finder_report.share_preview = input.data.visible;
      item.preview_edit = input.data.edit; item.revision = (item.revision ?? 1) + 1;
      return 200;
    });
    return status === 200 ? c.json({ ok: true }) : c.json({ error: status === 409 ? "Report changed. Refresh before editing its preview." : "Report not found." }, status as 404 | 409);
  });
}
// Redact before downsampling. The original stays immutable and separately access-controlled.
export async function renderPreview(original: Buffer, edit?: PreviewEdit) {
  const normalized = await sharp(original, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const w = normalized.info.width, h = normalized.info.height;
  const crop = edit?.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const left = Math.min(w - 1, Math.floor(crop.x * w)), top = Math.min(h - 1, Math.floor(crop.y * h));
  const width = Math.max(1, Math.min(w - left, Math.floor(crop.width * w)));
  const height = Math.max(1, Math.min(h - top, Math.floor(crop.height * h)));
  const base = await sharp(normalized.data).extract({ left, top, width, height }).toBuffer();
  const overlays: OverlayOptions[] = [];
  for (const r of edit?.blur ?? []) {
    const x = Math.max(left, Math.floor(r.x * w)), y = Math.max(top, Math.floor(r.y * h));
    const right = Math.min(left + width, Math.ceil((r.x + r.width) * w)), bottom = Math.min(top + height, Math.ceil((r.y + r.height) * h));
    if (right <= x || bottom <= y) continue;
    // Strong blur plus an opaque cover: blur alone can leave large names/numbers legible.
    const patch = await sharp({ create: { width: right - x, height: bottom - y, channels: 3, background: "#302f3a" } }).blur(10).png().toBuffer();
    overlays.push({ input: patch, left: x - left, top: y - top });
  }
  const redacted = overlays.length ? await sharp(base).composite(overlays).toBuffer() : base;
  return sharp(redacted).resize({ width: 320, height: 240, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 65 }).toBuffer();
}
