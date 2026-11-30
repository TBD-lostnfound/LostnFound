import type { Hono } from "hono";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { identity } from "./auth.js";
import { config } from "./config.js";
import { transaction, readState } from "./state.js";
import { publicItem } from "./pipeline/ingest.js";
import { contactBlocked, enqueueMail, kickMail, limit } from "./community.js";
import { audit, atDesk, disputed, releaseCustody } from "./staff-policy.js";
const note = z.string().trim().min(10).max(1500);
const ref = z.string().min(1).max(100);
export function registerStaff(accounts: Hono) {
  // Runs before every staff handler, including the older safety/assignment endpoints.
  accounts.use("/staff/*", async (c, next) => {
    const auth = await identity(c);
    if (!auth) return c.json({ error: "Sign in first." }, 401);
    if (!config.staffIds.includes(auth.user.id)) return c.json({ error: "Staff access required. Your personal account is still available.", code: "staff_access_required" }, 403);
    await next();
  });
  accounts.get("/staff/dashboard", async c => {
    const auth = (await identity(c))!, s = await readState();
    const user = (id?: string) => { const u = s.users.find(u => u.id === id); return u ? { id: u.id, username: u.username } : null; };
    const items = s.items.map(i => ({ ...publicItem(i), status: i.system.status, revision: i.revision ?? 1,
      finder: user(i.owner_id), pickup_location: i.pickup_location ?? "", custody: i.custody,
      createdAt: i.system.created_at, image_url: i.image_url,
      claimCount: s.claims.filter(c => c.itemId === i.id).length,
      handoffVerifiedAt: s.claims.find(c => c.itemId === i.id && c.handoffVerifiedAt)?.handoffVerifiedAt ?? null }));
    const claims = s.claims.map(x => ({ id: x.id, itemId: x.itemId, user: user(x.userId),
      status: x.status, createdAt: x.createdAt, handoffVerifiedAt: x.handoffVerifiedAt,
      pickup: x.pickup, revision: s.items.find(i => i.id === x.itemId)?.revision ?? 1,
      disputed: disputed(s, x.itemId) }));
    return c.json({ user: { id: auth.user.id, username: auth.user.username }, items, claims,
      cases: s.staffCases, safety: s.safetyReports,
      staff: s.users.filter(u => config.staffIds.includes(u.id)).map(u => ({ id: u.id, username: u.username })),
      audit: s.staffAudit.slice(-200).reverse(),
      counts: { safety: s.safetyReports.filter(r => r.status === "open").length,
        cases: s.staffCases.filter(x => x.status !== "resolved").length,
        pendingClaims: s.claims.filter(x => x.status === "pending").length,
        held: s.items.filter(i => atDesk(i) && i.system.status === "available").length,
        returns: s.items.filter(i => i.system.status === "resolved").length } });
  });
  accounts.get("/staff/claims/:id", async c => {
    const s = await readState(), claim = s.claims.find(x => x.id === c.req.param("id")), item = claim && s.items.find(i => i.id === claim.itemId);
    if (!claim || !item) return c.json({ error: "Claim not found." }, 404);
    return c.json({ claim: { id: claim.id, evidence: claim.evidence, status: claim.status, itemId: claim.itemId },
      item: { ...publicItem(item), description: item.caption, image_url: item.image_url, pickup_location: item.pickup_location } });
  });
  accounts.post("/claims/:id/dispute", async c => {
    const auth = (await identity(c))!;
    const p = z.object({ reason: note }).strict().safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Explain the claim issue in 10–1,500 characters." }, 400);
    const id = randomUUID(), now = new Date().toISOString();
    const status = await transaction(s => {
      const claim = s.claims.find(x => x.id === c.req.param("id")), item = claim && s.items.find(i => i.id === claim.itemId);
      if (!claim || !item || (claim.userId !== auth.user.id && item.owner_id !== auth.user.id)) return 404;
      if (s.staffCases.some(x => x.claimId === claim.id && x.status !== "resolved")) return 409;
      if (!limit(s, `dispute:${auth.user.id}`, 3, 86400000)) return 429;
      s.staffCases.push({ id, itemId: item.id, claimId: claim.id, openedBy: auth.user.id, kind: "dispute", reason: p.data.reason,
        status: "open", assignedTo: null, resolution: "", revision: 1, createdAt: now, updatedAt: now });
      audit(s, auth.user.id, "dispute.opened", "Participant requested staff review.", { itemId: item.id, claimId: claim.id, caseId: id });
      return 201;
    });
    return status === 201 ? c.json({ id, reviewersConfigured: config.staffIds.length > 0 }, 201) :
      c.json({ error: status === 409 ? "This claim already has an unresolved review case." : "Review request unavailable. Check the details or try later." }, status as 404 | 409 | 429);
  });
  accounts.post("/staff/cases", async c => {
    const auth = (await identity(c))!;
    const p = z.object({ itemId: ref, claimId: ref.optional(), reason: note }).strict().safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Choose an item and explain why it needs review." }, 400);
    const id = randomUUID(), now = new Date().toISOString();
    const status = await transaction(s => {
      if (!s.items.some(i => i.id === p.data.itemId)) return 404;
      if (p.data.claimId && !s.claims.some(x => x.id === p.data.claimId && x.itemId === p.data.itemId)) return 404;
      if (s.staffCases.some(x => x.itemId === p.data.itemId && x.claimId === p.data.claimId && x.status !== "resolved")) return 409;
      s.staffCases.push({ ...p.data, id, kind: p.data.claimId ? "dispute" : "item_review", openedBy: auth.user.id,
        status: "open", assignedTo: auth.user.id, resolution: "", revision: 1, createdAt: now, updatedAt: now });
      audit(s, auth.user.id, "case.opened", p.data.reason, { itemId: p.data.itemId, claimId: p.data.claimId, caseId: id });
      return 201;
    });
    return status === 201 ? c.json({ id }, 201) : c.json({ error: "Item/claim not found or an open case already exists." }, status as 404 | 409);
  });
  accounts.patch("/staff/cases/:id", async c => {
    const auth = (await identity(c))!;
    const p = z.object({ revision: z.number().int().positive(), status: z.enum(["open", "in_review", "resolved"]), assignedTo: z.uuid().nullable(), note }).strict().safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Choose a status, reviewer and review note (10–1,500 characters)." }, 400);
    const status = await transaction(s => {
      const x = s.staffCases.find(x => x.id === c.req.param("id")); if (!x) return 404;
      if (p.data.status === "resolved") {
        const claim = s.claims.find(c => c.id === x.claimId), item = s.items.find(i => i.id === x.itemId);
        if (claim?.userId === auth.user.id || item?.owner_id === auth.user.id) return 403;
      }
      if (x.revision !== p.data.revision) return 409;
      if (p.data.assignedTo && (!config.staffIds.includes(p.data.assignedTo) || !s.users.some(u => u.id === p.data.assignedTo))) return 400;
      x.status = p.data.status; x.assignedTo = p.data.assignedTo; x.resolution = p.data.status === "resolved" ? p.data.note : "";
      x.updatedAt = new Date().toISOString(); x.revision++;
      audit(s, auth.user.id, `case.${x.status}`, p.data.note, { itemId: x.itemId, claimId: x.claimId, caseId: x.id });
      return 200;
    });
    return status === 200 ? c.json({ ok: true }) : c.json({ error: status === 403 ? "Another staff reviewer must resolve a case involving your own account." : "Case changed or reviewer is unavailable. Refresh before retrying." }, status as 400 | 403 | 404 | 409);
  });
  accounts.patch("/staff/claims/:id", async c => {
    const auth = (await identity(c))!;
    const p = z.object({ revision: z.number().int().positive(), action: z.enum(["approve", "reject", "reopen", "returned"]), note }).strict().safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Choose a claim action and explain the decision." }, 400);
    const status = await transaction(s => {
      const claim = s.claims.find(x => x.id === c.req.param("id")), item = claim && s.items.find(i => i.id === claim.itemId);
      if (!claim || !item) return 404;
      // A staff member must not adjudicate their own claim or own found-item report.
      if (claim.userId === auth.user.id || item.owner_id === auth.user.id) return 403;
      if ((item.revision ?? 1) !== p.data.revision || (item.system.status !== "available" && !(item.system.status === "withdrawn" && p.data.action === "reject"))) return 409;
      const action = p.data.action;
      if (["approve", "returned"].includes(action) && disputed(s, item.id)) return 409;
      if (action === "approve") {
        if (claim.status !== "pending" || contactBlocked(s, claim) || s.claims.some(x => x.itemId === item.id && ["approved", "returned"].includes(x.status))) return 409;
        claim.status = "approved";
        for (const other of s.claims.filter(x => x.itemId === item.id && x.id !== claim.id && x.status === "pending")) {
          other.status = "rejected"; enqueueMail(s, other.userId, other, "claims", `claim/${other.id}/rejected`);
        }
      } else if (action === "reject") {
        if (!["pending", "approved"].includes(claim.status)) return 409;
        claim.status = "rejected"; delete claim.handoff;
        if (claim.pickup) { claim.pickup.status = "cancelled"; claim.pickup.revision++; }
      } else if (action === "reopen") {
        if (claim.status !== "rejected" || s.claims.some(x => x.itemId === item.id && ["approved", "returned"].includes(x.status))) return 409;
        claim.status = "pending";
      } else {
        if (claim.status !== "approved") return 409;
        claim.status = "returned"; item.system.status = "resolved"; releaseCustody(item);
        if (claim.pickup) { claim.pickup.status = "completed"; claim.pickup.revision++; }
      }
      item.revision = (item.revision ?? 1) + 1;
      audit(s, auth.user.id, `claim.${action}`, p.data.note, { itemId: item.id, claimId: claim.id });
      enqueueMail(s, claim.userId, claim, "claims", `staff-decision/${claim.id}/${item.revision}`);
      enqueueMail(s, item.owner_id, claim, "claims", `staff-finder/${claim.id}/${item.revision}`);
      return 200;
    });
    kickMail();
    return status === 200 ? c.json({ ok: true }) : c.json({ error: status === 403 ? "Another staff reviewer must decide a claim involving your own account." : "Claim changed, has an unresolved dispute, or is unavailable for this action." }, status as 403 | 404 | 409);
  });
  accounts.put("/staff/items/:id/custody", async c => {
    const auth = (await identity(c))!;
    const p = z.object({ revision: z.number().int().positive(), desk: z.string().trim().min(3).max(200), reference: z.string().trim().max(100), note, physicallyReceived: z.literal(true) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: "Confirm physical receipt and enter the campus desk and receipt note." }, 400);
    const status = await transaction(s => {
      const item = s.items.find(i => i.id === c.req.param("id")); if (!item) return 404;
      if ((item.revision ?? 1) !== p.data.revision || item.system.status !== "available") return 409;
      const old = item.custody;
      item.custody = { desk: p.data.desk, reference: p.data.reference, note: p.data.note,
        receivedAt: old && !old.releasedAt ? old.receivedAt : new Date().toISOString(), receivedBy: old && !old.releasedAt ? old.receivedBy : auth.user.id };
      if(item.finder_report?.report_mode==="sighting"){item.finder_report.report_mode="collected";item.finder_report.collected_confirmed=true;}
      item.pickup_location = p.data.desk; item.revision = (item.revision ?? 1) + 1;
      audit(s, auth.user.id, old && !old.releasedAt ? "custody.updated" : "custody.received", p.data.note, { itemId: item.id });
      return 200;
    });
    return status === 200 ? c.json({ ok: true }) : c.json({ error: "Item changed or is no longer available. Refresh before recording custody." }, status as 404 | 409);
  });
}
