import { Hono } from "hono";
import { z } from "zod";
import { deleteCookie } from "hono/cookie";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import {
  identity,
  csrf,
  passwordHash,
  verifyPassword,
  digest,
  opaque,
  startSession,
} from "./auth.js";
import { transaction, readState, takeLimit, type State } from "./state.js";
import { FinderReport } from "./schema.js";
import {
  applyReport,
  publicItem,
  notify,
  processOneAnalysis,
} from "./pipeline/ingest.js";
import { CAMPUS_AREAS } from "./pipeline/areas.js";
import { rank, typeForSearch } from "../../shared/matching.js";
import { ITEM_TYPES, COLORS } from "./schema.js";
import { registerMessages, messageSummary } from "./messages.js";
import { registerCommunity } from "./community-routes.js";
import { registerPickup } from "./pickup.js";
import { registerPreview } from "./preview.js";
import { publicClaim, contactBlocked, enqueueMail, kickMail } from "./community.js";
import { registerStaff } from "./staff.js";
import { audit, atDesk, disputed, releaseCustody, personalItem } from "./staff-policy.js";
import {campusVerified,localDelivery} from "./local-mail.js";
import {registerOperations} from "./operations-routes.js";
import {registerCommerce} from "./commerce.js";
import {registerSSO} from "./sso.js";
import {registerExtensions} from "./extensions.js";
const credentials = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{3,32}$/),
  password: z.string().min(12).max(128),
});
const claimInput = z.object({
  itemId: z.string().max(80),
  evidence: z.string().trim().min(10).max(2000),
});
const searchInput = z.object({
  item_type: z.string().min(1).max(60),
  colors: z
    .array(z.enum([...COLORS, "multicolor"]))
    .max(16)
    .default([]),
  keywords: z.string().trim().max(200).default(""),
  area: z
    .string()
    .max(200)
    .refine((v) => v === "" || CAMPUS_AREAS.includes(v))
    .default(""),
  brand: z.string().max(100).optional(),
  lost_after: z.iso.datetime({ offset: true }).optional(),
  alerts: z.boolean().default(false),
});
const staff = (id: string) => config.staffIds.includes(id);
export const accounts = new Hono();
accounts.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  const user = await identity(c);
  if (
    !["GET", "HEAD"].includes(c.req.method) &&
    !c.req.path.startsWith("/api/account/auth/")
  ) {
    if (!user) return c.json({ error: "Sign in first." }, 401);
    if (!csrf(c, user.session))
      return c.json({ error: "Session changed. Refresh and try again." }, 403);
  }
  return next();
});
accounts.get("/session", async (c) => {
  const auth = await identity(c);
  return c.json(
    auth
      ? {
          user: {
            id: auth.user.id,
            username: auth.user.username,
            staff: staff(auth.user.id),
          },
          csrf: auth.session.csrf, localTest:localDelivery(),
        }
      : { user: null },
  );
});
registerStaff(accounts);
registerOperations(accounts);
registerExtensions(accounts);
registerCommerce(accounts);
registerSSO(accounts);
registerMessages(accounts);
registerCommunity(accounts);
registerPickup(accounts);
registerPreview(accounts);
accounts.post("/auth/register", async (c) => {
  if (!(await takeLimit("register-global", 30, 3600000)))
    return c.json({ error: "Too many registrations. Try later." }, 429);
  const parsed = credentials.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        error:
          "Use a 3–32 character username and a password of 12–128 characters.",
      },
      400,
    );
  const recovery = opaque();
  const user = {
    id: randomUUID(),
    username: parsed.data.username,
    password: await passwordHash(parsed.data.password),
    recovery: digest(recovery),
    createdAt: new Date().toISOString(),
  };
  const created = await transaction((s) => {
    if (s.users.some((u) => u.username === user.username)) return false;
    s.users.push(user);
    return true;
  });
  if (!created) return c.json({ error: "Choose another username." }, 409);
  const token = await startSession(c, user.id);
  return c.json(
    { user: { id: user.id, username: user.username }, csrf: token, recovery },
    201,
  );
});
accounts.post("/auth/login", async (c) => {
  const parsed = credentials.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json({ error: "Incorrect username or password." }, 401);
  if (
    !(await takeLimit(`login:${parsed.data.username}`, 8, 900000)) ||
    !(await takeLimit("login-global", 300, 900000))
  )
    return c.json(
      { error: "Too many attempts. Try again in 15 minutes." },
      429,
    );
  const user = (await readState()).users.find(
    (x) => x.username === parsed.data.username,
  );
  const valid = await verifyPassword(
    parsed.data.password,
    user?.password ?? "unknown:00",
  );
  if (!user || !valid)
    return c.json({ error: "Incorrect username or password." }, 401);
  return c.json({
    user: { id: user.id, username: user.username },
    csrf: await startSession(c, user.id),
  });
});
accounts.post("/auth/recover", async (c) => {
  if (!(await takeLimit("recovery-global", 50, 900000)))
    return c.json({ error: "Try again later." }, 429);
  const input = credentials
    .extend({ recovery: z.string().min(32).max(100) })
    .safeParse(await c.req.json().catch(() => null));
  if (!input.success)
    return c.json(
      { error: "Enter your username, recovery key, and new password." },
      400,
    );
  const hash = await passwordHash(input.data.password);
  const recovery = opaque();
  const changed = await transaction((s) => {
    const user = s.users.find(
      (u) =>
        u.username === input.data.username &&
        u.recovery === digest(input.data.recovery),
    );
    if (!user) return false;
    user.password = hash;
    user.recovery = digest(recovery);
    s.sessions = s.sessions.filter((x) => x.userId !== user.id);
    return true;
  });
  return changed
    ? c.json({ recovery })
    : c.json({ error: "Incorrect recovery details." }, 401);
});
accounts.post("/logout", async (c) => {
  const auth = (await identity(c))!;
  await transaction((s) => {
    s.sessions = s.sessions.filter((x) => x.hash !== auth.session.hash);
  });
  deleteCookie(c, "foundyou_session", { path: "/" });
  return c.json({ ok: true });
});
accounts.post("/queue/process", async (c) => {
  const auth = (await identity(c))!;
  if (!(await takeLimit(`queue:${auth.user.id}`, 10, 3600000)))
    return c.json({ error: "Try again later." }, 429);
  return c.json({ processed: await processOneAnalysis(auth.user.id) });
});
accounts.get("/dashboard", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const s = await readState();
  const uid = auth.user.id;
  const visible = s.claims.filter(
    (x) =>
      x.userId === uid ||
      s.items.some((i) => i.id === x.itemId && i.owner_id === uid),
  );
  return c.json({
    user: { id: uid, username: auth.user.username, staff: staff(uid), campusVerified: campusVerified(auth.user) },
    items: s.items.filter((x) => x.owner_id === uid).map(personalItem),
    claims: visible.map((x) => ({
      ...publicClaim(x),
      staffManaged: Boolean(s.items.find(i => i.id === x.itemId && atDesk(i))) && !staff(uid),
      underReview: disputed(s, x.itemId),
      pickup: x.pickup ? { ...x.pickup, proposedByMe: x.pickup.proposedBy === uid } : undefined,
      ...messageSummary(s, x.id, uid),
      reportStatus: s.items.find(i => i.id === x.itemId)?.system.status,
      item: s.items.find((i) => i.id === x.itemId)
        ? publicItem(s.items.find((i) => i.id === x.itemId)!)
        : null,
      isFinder: s.items.some(
        (i) => i.id === x.itemId && i.owner_id === uid,
      ),
    })),
    searches: s.searches.filter((x) => x.userId === uid),
    alerts: s.alerts
      .filter((x) => x.userId === uid)
      .slice(-200)
      .reverse()
      .map((x) => ({
        ...x,
        item:
          s.items.find((i) => i.id === x.itemId)?.system.status === "available"
            ? publicItem(s.items.find((i) => i.id === x.itemId)!)
            : null,
      })),
    unassignedCount: 0,
  });
});
accounts.patch("/items/:id", async (c) => {
  const auth = (await identity(c))!;
  const input = z
    .object({
      revision: z.number().int().positive(),
      report: FinderReport.optional(),
      status: z.enum(["available", "withdrawn", "resolved"]).optional(),
    })
    .safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: "Check the report fields." }, 400);
  const result = await transaction((s) => {
    const item = s.items.find(
      (x) =>
        x.id === c.req.param("id") &&
        (x.owner_id === auth.user.id || staff(auth.user.id)),
    );
    if (!item || item.deletion_pending) return { code: 404 as const };
    if ((item.revision ?? 1) !== input.data.revision)
      return { code: 409 as const };
    if (
      input.data.status === "available" &&
      s.claims.some(
        (x) =>
          x.itemId === item.id && ["approved", "returned"].includes(x.status),
      )
    )
      return { code: 409 as const };
    if (
      input.data.report &&
      Date.parse(input.data.report.found_at) > Date.now() + 60000
    )
      return { code: 409 as const };
    if (input.data.status && atDesk(item) && !staff(auth.user.id)) return { code: 409 as const };
    if (input.data.status === "resolved" && (disputed(s, item.id) ||
      s.claims.some(x => x.itemId === item.id && x.userId === auth.user.id && x.status === "approved"))) return { code: 409 as const };
    if(item.finder_report?.report_mode==="sighting"&&input.data.report?.report_mode==="collected"&&!input.data.report.collected_confirmed)return {code:409 as const};
    if (input.data.report) applyReport(item, input.data.report);
    if (input.data.status) {
      item.system.status = input.data.status;
      item.system.closed_at=input.data.status==="available"?undefined:new Date().toISOString();
      if (input.data.status !== "available")
        for (const claim of s.claims.filter(
          (x) => x.itemId === item.id && x.status === "pending",
        ))
          claim.status = "rejected";
      if (input.data.status === "resolved")
        for (const claim of s.claims.filter(
          (x) => x.itemId === item.id && x.status === "approved",
        ))
          claim.status = "returned";
    }
    if (input.data.status === "resolved") releaseCustody(item);
    if (staff(auth.user.id)) audit(s, auth.user.id, "item.updated", `Report updated${input.data.status ? `: ${input.data.status}` : ""}.`, { itemId: item.id });
    item.revision = (item.revision ?? 1) + 1;
    notify(s);
    return { code: 200 as const, item };
  });
  return c.json(
    result.code === 200
      ? { item: personalItem(result.item!) }
      : {
          error:
            result.code === 409
              ? "The report changed, is held at a campus desk, or needs staff review. Refresh before editing."
              : "Report not found.",
        },
    result.code,
  );
});
accounts.post("/items/:id/retry-analysis", async (c) => {
  const auth = (await identity(c))!;
  if (!(await takeLimit(`retry:${auth.user.id}`, 5, 86400000)))
    return c.json({ error: "Daily retry limit reached." }, 429);
  const ok = await transaction((s) => {
    const item = s.items.find(
      (x) =>
        x.id === c.req.param("id") &&
        (x.owner_id === auth.user.id || staff(auth.user.id)),
    );
    if (!item || item.analysis_status !== "failed") return false;
    item.analysis_status = "pending";
    item.analysis_attempts = 0;
    item.analysis_retry_at = Date.now();
    return true;
  });
  return ok
    ? c.json({ ok: true })
    : c.json({ error: "Report not ready for retry." }, 409);
});
accounts.post("/claims", async (c) => {
  const auth = (await identity(c))!;
  if (!(await takeLimit(`claims:${auth.user.id}`, 15, 86400000)))
    return c.json({ error: "Daily claim limit reached." }, 429);
  const p = claimInput.safeParse(await c.req.json().catch(() => null));
  if (!p.success)
    return c.json(
      {
        error:
          "Give a reference and at least 10 characters of identifying details.",
      },
      400,
    );
  const claim = {
    id: opaque(),
    itemId: p.data.itemId,
    userId: auth.user.id,
    evidence: p.data.evidence,
    status: "pending" as const,
    createdAt: new Date().toISOString(),
  };
  const error = await transaction((s) => {
    const item = s.items.find(
      (x) =>
        x.id === claim.itemId &&
        x.finder_report?.report_mode !== "sighting" && !x.deletion_pending &&
        x.system.status === "available" &&
        x.owner_id &&
        x.owner_id !== auth.user.id,
    );
    if (item && contactBlocked(s, claim)) return "This account cannot contact the finder.";
    if (!item)
      return "This item cannot accept claims. Older reports need staff assignment.";
    if (
      s.claims.some(
        (x) =>
          x.itemId === claim.itemId &&
          ((x.userId === auth.user.id && x.status === "pending") ||
            x.status === "approved" ||
            x.status === "returned"),
      )
    )
      return "A claim is already open or approved.";
    s.claims.push(claim);
    enqueueMail(s, item.owner_id, claim, "claims", `new-claim/${claim.id}`);
    return null;
  });
  kickMail();
  return error ? c.json({ error }, 409) : c.json({ claim }, 201);
});
accounts.patch("/claims/:id", async (c) => {
  const auth = (await identity(c))!;
  const p = z
    .object({ action: z.enum(["approve", "reject", "returned"]) })
    .safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "Choose an action." }, 400);
  const ok = await transaction((s) => {
    const claim = s.claims.find((x) => x.id === c.req.param("id"));
    const item = claim && s.items.find((x) => x.id === claim.itemId);
    if (
      !claim ||
      !item ||
      !(item.owner_id === auth.user.id || staff(auth.user.id))
    )
      return false;
    if (claim.userId === auth.user.id) return false;
    // Administrative overrides use the audited staff route with a decision note.
    if (staff(auth.user.id) && item.owner_id !== auth.user.id) return false;
    if (atDesk(item) && !staff(auth.user.id)) return false;
    if (["approve", "returned"].includes(p.data.action) && disputed(s, item.id)) return false;
    if (p.data.action === "approve" && contactBlocked(s, claim)) return false;
    if (p.data.action === "returned") {
      if (claim.status !== "approved") return false;
      claim.status = "returned";
      item.system.status = "resolved";
      releaseCustody(item);
    } else {
      if (claim.status !== "pending" || item.system.status !== "available")
        return false;
      if (p.data.action === "approve") {
        if (
          s.claims.some((x) => x.itemId === item.id && x.status === "approved")
        )
          return false;
        claim.status = "approved";
        for (const other of s.claims.filter(
          (x) =>
            x.itemId === item.id && x.id !== claim.id && x.status === "pending",
        )) {
          other.status = "rejected";
          enqueueMail(s, other.userId, other, "claims", `claim/${other.id}/rejected`);
        }
      } else claim.status = "rejected";
    }
    enqueueMail(s, claim.userId, claim, "claims", `claim/${claim.id}/${claim.status}`);
    item.revision = (item.revision ?? 1) + 1;
    return true;
  });
  kickMail();
  return ok
    ? c.json({ ok: true })
    : c.json({ error: "Claim not available for that action." }, 409);
});
accounts.get("/claims/:id/item", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const s = await readState();
  const claim = s.claims.find(
    (x) =>
      x.id === c.req.param("id") &&
      x.userId === auth.user.id &&
      ["approved", "returned"].includes(x.status),
  );
  const item =
    claim &&
    s.items.find(
      (x) => x.id === claim.itemId && x.system.status !== "withdrawn",
    );
  return item
    ? c.json({
        item: {
          ...publicItem(item),
          description: item.caption,
          image_url: item.image_url,
          pickup_location:
            item.pickup_location ||
            "Ask the finder to update the pickup location.",
        },
      })
    : c.json({ error: "An approved claim is required." }, 403);
});
accounts.post("/searches", async (c) => {
  const auth = (await identity(c))!;
  const p = searchInput.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "Check search fields." }, 400);
  const type = p.data.item_type;
  const allowed = [
    "charger",
    "purse_or_wallet",
    "id_card",
    "jacket",
    "notebook",
    "textbook",
    ...ITEM_TYPES,
  ];
  if (!allowed.includes(type))
    return c.json({ error: "Unknown item type." }, 400);
  const saved = {
    ...p.data,
    item_type: typeForSearch(p.data.item_type),
    id: opaque(),
    userId: auth.user.id,
    createdAt: new Date().toISOString(),
  };
  const ok = await transaction((s) => {
    if (s.searches.filter((x) => x.userId === auth.user.id).length >= 20)
      return false;
    s.searches.push(saved);
    notify(s);
    return true;
  });
  return ok
    ? c.json({ search: saved }, 201)
    : c.json({ error: "Keep at most 20 saved searches." }, 409);
});
accounts.get("/searches/:id/results", async (c) => {
  const auth = await identity(c);
  if (!auth) return c.json({ error: "Sign in first." }, 401);
  const s = await readState();
  const search = s.searches.find(
    (x) => x.id === c.req.param("id") && x.userId === auth.user.id,
  );
  return search
    ? c.json({ items: rank(s.items.filter(i=>!i.deletion_pending&&(!config.safetyEnabled||i.photo_safety?.status==="approved")), search).slice(0, 20).map(publicItem) })
    : c.json({ error: "Not found." }, 404);
});
accounts.delete("/searches/:id", async (c) => {
  const auth = (await identity(c))!;
  await transaction((s) => {
    const id = c.req.param("id");
    s.searches = s.searches.filter(
      (x) => !(x.id === id && x.userId === auth.user.id),
    );
    s.alerts = s.alerts.filter(
      (x) => !(x.searchId === id && x.userId === auth.user.id),
    );
  });
  return c.json({ ok: true });
});
accounts.patch("/alerts/read", async (c) => {
  const auth = (await identity(c))!;
  await transaction((s) => {
    for (const a of s.alerts.filter((x) => x.userId === auth.user.id))
      a.read = true;
  });
  return c.json({ ok: true });
});
// Legacy records have no provable account owner. Only an explicitly configured staff UUID may assign one.
accounts.post("/staff/assign", async (c) => {
  const auth = (await identity(c))!;
  if (!staff(auth.user.id))
    return c.json({ error: "Staff access required." }, 403);
  const p = z
    .object({ itemId: z.string(), userId: z.string() })
    .safeParse(await c.req.json().catch(() => null));
  if (!p.success)
    return c.json({ error: "Specify item and account IDs." }, 400);
  const ok = await transaction((s) => {
    const x = s.items.find((i) => i.id === p.data.itemId && !i.owner_id);
    if (!x || !s.users.some((u) => u.id === p.data.userId)) return false;
    x.owner_id = p.data.userId;
    x.revision = (x.revision ?? 0) + 1;
    audit(s, auth.user.id, "item.assigned", "Legacy finder confirmed and assigned.", { itemId: x.id });
    return true;
  });
  return ok
    ? c.json({ ok: true })
    : c.json({ error: "Unassigned item or account not found." }, 404);
});
