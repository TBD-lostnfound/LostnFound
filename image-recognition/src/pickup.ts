import type { Hono } from "hono";
import { randomBytes, randomInt, randomUUID, createCipheriv, createDecipheriv } from "node:crypto";
import { z } from "zod";
import { identity } from "./auth.js";
import { config } from "./config.js";
import { transaction } from "./state.js";
import { threadAccess, peerId, contactBlocked, limit, secretHash, equalHash, privateKey, enqueueMail, kickMail } from "./community.js";
import { creditReturn, audit, atDesk, disputed, releaseCustody } from "./staff-policy.js";
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function seal(code: string, claimId: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", privateKey(), iv);
  cipher.setAAD(Buffer.from(claimId));
  const bytes = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), bytes].map(b => b.toString("base64url")).join(".");
}
function unseal(value: string, claimId: string) {
  const [iv, tag, bytes] = value.split(".").map(v => Buffer.from(v, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", privateKey(), iv); cipher.setAAD(Buffer.from(claimId)); cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(bytes), cipher.final()]).toString("utf8");
}
export function registerPickup(accounts: Hono) {
  accounts.post("/claims/:id/pickup", async c => {
    const auth = (await identity(c))!;
    const input = z.discriminatedUnion("action", [
      z.object({ action: z.literal("propose"), revision: z.number().int().nonnegative(), at: z.iso.datetime({ offset: true }), location: z.string().trim().min(3).max(200), note: z.string().trim().max(500).default("") }).strict(),
      z.object({ action: z.enum(["accept", "decline", "cancel"]), revision: z.number().int().positive() }).strict(),
    ]).safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Check the pickup date, location, and current proposal." }, 400);
    const event = randomUUID();
    const status = await transaction(s => {
      const t = threadAccess(s, c.req.param("id"), auth.user.id), peer = t && peerId(s, t.claim, auth.user.id);
      if (!t || !peer) return 404;
      if (t.claim.status !== "approved" || t.item.system.status !== "available" || disputed(s, t.item.id) || contactBlocked(s, t.claim)) return 409;
      const old = t.claim.pickup, p = input.data;
      if ((old?.revision ?? 0) !== p.revision) return 409;
      if (!limit(s, `pickup:${auth.user.id}`, 20, 3600000)) return 429;
      if (p.action === "propose") {
        const time = Date.parse(p.at);
        if (time <= Date.now() || time > Date.now() + 90 * 86400000) return 400;
        t.claim.pickup = { revision: p.revision + 1, status: "proposed", proposedBy: auth.user.id, at: p.at, location: p.location, note: p.note };
      } else {
        if (!old || !["proposed", "confirmed"].includes(old.status)) return 409;
        if (p.action === "accept" && (old.status !== "proposed" || old.proposedBy === auth.user.id || Date.parse(old.at) <= Date.now())) return 409;
        if (p.action === "decline" && (old.status !== "proposed" || old.proposedBy === auth.user.id)) return 409;
        if (p.action === "cancel" && old.status !== "confirmed" && old.proposedBy !== auth.user.id) return 409;
        old.status = p.action === "accept" ? "confirmed" : "cancelled"; old.revision++;
      }
      enqueueMail(s, peer, t.claim, "claims", `pickup/${event}`);
      return 200;
    });
    kickMail();
    return status === 200 ? c.json({ ok: true }) : c.json({ error: "Pickup changed or is unavailable. Refresh the conversation and try again." }, status as 400 | 404 | 409 | 429);
  });
  accounts.post("/claims/:id/handoff/code", async c => {
    const auth = (await identity(c))!;
    if (config.serviceToken.length < 32) return c.json({ error: "Handoff codes need a configured service token." }, 503);
    const input = z.object({ rotate: z.boolean().default(false) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Invalid code request." }, 400);
    const id = c.req.param("id"), now = Date.now();
    const code = Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join("");
    const sealed = seal(code, id), hash = secretHash(`handoff:${id}`, code);
    const result = await transaction(s => {
      const t = threadAccess(s, id, auth.user.id);
      if (!t || t.claim.userId !== auth.user.id) return { status: 404 as const };
      if (t.claim.status !== "approved" || t.item.system.status !== "available" || disputed(s, t.item.id) || contactBlocked(s, t.claim)) return { status: 409 as const };
      if (!input.data.rotate && t.claim.handoff && t.claim.handoff.expires > now && !t.claim.handoff.usedAt)
        return { status: 200 as const, sealed: t.claim.handoff.sealed, expires: t.claim.handoff.expires };
      if (!limit(s, `code-create:${auth.user.id}`, 5, 3600000)) return { status: 429 as const };
      t.claim.handoff = { hash, sealed, expires: now + 24 * 3600000 };
      // Rotation does not reset the verifier's wrong-attempt lock.
      return { status: 200 as const, sealed, expires: t.claim.handoff.expires };
    });
    if (result.status !== 200) return c.json({ error: "Code unavailable. Only the approved claimant can request it. Try later if rate limited." }, result.status);
    try { return c.json({ code: unseal(result.sealed!, id), expires: result.expires }); }
    catch { return c.json({ error: "This code cannot be opened after a key change. Generate a replacement code." }, 409); }
  });
  accounts.post("/claims/:id/handoff/verify", async c => {
    const auth = (await identity(c))!;
    if (config.serviceToken.length < 32) return c.json({ error: "Handoff codes need a configured service token." }, 503);
    const input = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{8}$/) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Enter the eight-character handoff code." }, 400);
    const status = await transaction(s => {
      const t = threadAccess(s, c.req.param("id"), auth.user.id);
      if (!t || !(t.item.owner_id === auth.user.id || config.staffIds.includes(auth.user.id)) || t.claim.userId === auth.user.id) return 404;
      if (t.claim.status !== "approved" || t.item.system.status !== "available" || disputed(s, t.item.id) || contactBlocked(s, t.claim)) return 409;
      if (atDesk(t.item) && !config.staffIds.includes(auth.user.id)) return 403;
      if (!limit(s, `code-verify:${t.claim.id}`, 5, 900000)) return 429;
      const h = t.claim.handoff;
      if (!h || h.usedAt || h.expires <= Date.now() || !equalHash(h.hash, secretHash(`handoff:${t.claim.id}`, input.data.code))) return 400;
      const now = new Date().toISOString();
      h.usedAt = now; h.sealed = "";
      t.claim.handoffVerifiedAt = now; t.claim.status = "returned";
      if (t.claim.pickup) { t.claim.pickup.status = "completed"; t.claim.pickup.revision++; }
      creditReturn(s,t.item);
      t.item.system.status = "resolved"; releaseCustody(t.item, now);
      audit(s, auth.user.id, "handoff.verified", "Approved claimant handoff code verified.", { itemId: t.item.id, claimId: t.claim.id });
      t.item.revision = (t.item.revision ?? 1) + 1;
      enqueueMail(s, t.claim.userId, t.claim, "claims", `handoff/${t.claim.id}`);
      return 200;
    });
    kickMail();
    return status === 200 ? c.json({ ok: true }) : c.json({ error: status === 429 ? "Too many code attempts. Wait 15 minutes." : "Code invalid, expired, used, or unavailable for this claim." }, status as 400 | 403 | 404 | 409 | 429);
  });
}
