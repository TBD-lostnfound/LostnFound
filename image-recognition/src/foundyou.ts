// FoundYou accounts on the server: sign-in for students and lost and found locations, guest sessions for
// signed-out visitors, and one endpoint that applies changes (searches, claims, messages, check-in, returns).
// The rules themselves live in shared/foundyou.ts, so the website and the server always agree.
//
// Students: Emory email + a FoundYou password (12+ characters), stored as a scrypt hash.
// Locations: one account per location. For the class demo any password signs in; the first sign-in asks for
// a new password, which is saved (hashed) but not yet required. Real temporary passwords are future work.
// Guests: a signed-out visitor gets an anonymous session so they can report a found item or use the assistant.
// If they then sign in, what they reported moves to their account.
import type { Context, Hono } from "hono";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { identity, passwordHash, verifyPassword, startSession, opaque, digest } from "./auth.js";
import { readState, transaction, takeLimit, type State, type User } from "./state.js";
import {
  applyOp, categoryOf, deskById, dropOffCode, emptyData, isEmoryEmail, viewFor, DESKS,
  type Actor, type FyData, type Item as FyItem, type Op,
} from "../../shared/foundyou.js";

const MIN_PASSWORD = 12;

/** Who this account is, in the terms the rules use. */
export function actorOf(user: User): Actor {
  if (user.role === "desk" && user.deskId) return { role: "admin", userId: user.id, deskId: user.deskId };
  if (user.role === "student") return { role: "student", userId: user.id, name: user.name ?? "", email: user.email ?? "" };
  return { role: "guest", userId: user.id };
}

/** Add any newly reported items (with photos) to the FoundYou data, as "not handed in yet". */
function materialize(s: State): FyData {
  const d = s.fy ?? (s.fy = emptyData());
  for (const desk of DESKS) if (!deskById(d, desk.id)) d.desks.push(structuredClone(desk));
  const known = new Set(d.items.map((i) => i.id));
  for (const x of s.items) {
    if (known.has(x.id) || x.system.status === "withdrawn") continue;
    const words = x.caption || x.item_type.replace(/_/g, " ");
    const item: FyItem = {
      id: x.id, code: dropOffCode(x.id), real: true,
      title: (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 80),
      category: categoryOf(x.item_type), colors: x.colors ?? [],
      foundArea: x.area || "Other", foundDetail: x.finder_report?.location ?? "",
      foundAt: (x.found_at || x.system.created_at).slice(0, 10),
      stage: "reported", reportedBy: x.owner_id, reportedByMe: false, finderNotes: [],
      photoUrl: `/api/items/${encodeURIComponent(x.id)}/preview`,
    };
    d.items.unshift(item);
  }
  return d;
}

/** A guest who signs in keeps what they reported. */
function adoptGuest(s: State, guestId: string | undefined, userId: string) {
  if (!guestId || guestId === userId || s.users.find((u) => u.id === guestId)?.role !== "guest") return;
  for (const it of s.items) if (it.owner_id === guestId) it.owner_id = userId;
  for (const it of s.fy?.items ?? []) if (it.reportedBy === guestId) it.reportedBy = userId;
}

const studentSignup = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().min(MIN_PASSWORD).max(128),
});
const studentLogin = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().min(1).max(128) });
const staffLogin = z.object({ deskId: z.string().max(40), password: z.string().min(1).max(128) });
const newPassword = z.object({ current: z.string().max(128).optional(), next: z.string().min(MIN_PASSWORD).max(128) });

const json = async (c: Context) => c.req.json().catch(() => null);

export function registerFoundYou(accounts: Hono) {
  // The older username sign-in (/auth/register, /auth/login) stays for the automated self-checks; the website
  // only uses the routes below.

  accounts.post("/auth/fy/guest", async (c) => {
    const current = await identity(c);
    if (current) return c.json({ csrf: current.session.csrf });
    if (!(await takeLimit("guest-global", 2000, 3600000))) return c.json({ error: "Too many visitors right now. Try again soon." }, 429);
    const id = randomUUID();
    await transaction((s) => {
      s.users.push({ id, username: `guest-${id}`, password: `disabled:${opaque()}`, recovery: digest(opaque()), createdAt: new Date().toISOString(), role: "guest" });
    });
    return c.json({ csrf: await startSession(c, id) });
  });

  accounts.post("/auth/fy/student/register", async (c) => {
    if (!(await takeLimit("register-global", 60, 3600000))) return c.json({ error: "Too many new accounts. Try later." }, 429);
    const p = studentSignup.safeParse(await json(c));
    if (!p.success) return c.json({ error: `Enter your name, your Emory email and a password of at least ${MIN_PASSWORD} characters.` }, 400);
    if (!isEmoryEmail(p.data.email)) return c.json({ error: "Use your Emory email (name@emory.edu)." }, 400);
    const guest = (await identity(c))?.user.id;
    const user: User = { id: randomUUID(), username: p.data.email, password: await passwordHash(p.data.password), recovery: digest(opaque()),
      createdAt: new Date().toISOString(), role: "student", name: p.data.name, email: p.data.email };
    const created = await transaction((s) => {
      if (s.users.some((u) => u.role === "student" && u.email === user.email)) return false;
      s.users.push(user);
      adoptGuest(s, guest, user.id);
      return true;
    });
    if (!created) return c.json({ error: "There's already an account with that email. Sign in instead." }, 409);
    return c.json({ csrf: await startSession(c, user.id) });
  });

  accounts.post("/auth/fy/student/login", async (c) => {
    const p = studentLogin.safeParse(await json(c));
    if (!p.success) return c.json({ error: "Enter your Emory email and password." }, 400);
    if (!(await takeLimit(`login:${p.data.email}`, 8, 900000)) || !(await takeLimit("login-global", 300, 900000)))
      return c.json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    const user = (await readState()).users.find((u) => u.role === "student" && u.email === p.data.email);
    const ok = await verifyPassword(p.data.password, user?.password ?? "unknown:00");
    if (!user || !ok) return c.json({ error: "That email and password don't match. Check them, or create an account." }, 401);
    const guest = (await identity(c))?.user.id;
    await transaction((s) => adoptGuest(s, guest, user.id));
    return c.json({ csrf: await startSession(c, user.id) });
  });

  accounts.post("/auth/fy/staff/login", async (c) => {
    const p = staffLogin.safeParse(await json(c));
    const desk = p.success ? DESKS.find((d) => d.id === p.data.deskId) : undefined;
    if (!p.success || !desk) return c.json({ error: "Choose your location and enter its password." }, 400);
    if (!(await takeLimit(`staff:${desk.id}`, 30, 900000))) return c.json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    // Class demo: any password works (see the note at the top of this file).
    const id = await transaction((s) => {
      let u = s.users.find((x) => x.role === "desk" && x.deskId === desk.id);
      if (!u) {
        u = { id: randomUUID(), username: desk.username, password: `unset:${opaque()}`, recovery: digest(opaque()), createdAt: new Date().toISOString(), role: "desk", deskId: desk.id };
        s.users.push(u);
      }
      return u.id;
    });
    return c.json({ csrf: await startSession(c, id) });
  });

  // Change password. Students confirm their current one; a location sets its new one at first sign-in.
  accounts.post("/fy/password", async (c) => {
    const auth = (await identity(c))!;
    const p = newPassword.safeParse(await json(c));
    if (!p.success) return c.json({ error: `Use at least ${MIN_PASSWORD} characters.` }, 400);
    const { user } = auth;
    if (user.role === "student" && !(await verifyPassword(p.data.current ?? "", user.password)))
      return c.json({ error: "Your current password isn't right." }, 400);
    if (user.role !== "student" && user.role !== "desk") return c.json({ error: "Sign in first." }, 401);
    const hash = await passwordHash(p.data.next);
    await transaction((s) => {
      const u = s.users.find((x) => x.id === user.id); if (u) u.password = hash;
      if (user.role === "desk" && user.deskId) { const d = materialize(s); if (!d.welcomed.includes(user.deskId)) d.welcomed.push(user.deskId); }
    });
    return c.json({ ok: true });
  });

  // A student deletes their account: their searches and messages go; items they found stay (they're real
  // things at a desk) but are no longer linked to them.
  accounts.post("/fy/account/delete", async (c) => {
    const { user } = (await identity(c))!;
    if (user.role !== "student") return c.json({ error: "Only student accounts can be deleted here." }, 400);
    await transaction((s) => {
      const d = materialize(s);
      const gone = new Set(d.searches.filter((x) => x.userId === user.id).map((x) => x.id));
      d.searches = d.searches.filter((x) => !gone.has(x.id));
      d.threads = d.threads.filter((t) => !gone.has(t.searchId));
      for (const it of d.items) if (it.reportedBy === user.id) delete it.reportedBy;
      for (const it of s.items) if (it.owner_id === user.id) delete it.owner_id;
      s.users = s.users.filter((u) => u.id !== user.id);
      s.sessions = s.sessions.filter((x) => x.userId !== user.id);
    });
    return c.json({ ok: true });
  });

  // Everything this person may see, in one go. The pages poll this every few seconds.
  accounts.get("/fy/state", async (c) => {
    const auth = await identity(c);
    const s = await readState();
    const data = materialize(s);
    const actor: Actor = auth ? actorOf(auth.user) : { role: "guest", userId: "" };
    const u = auth?.user;
    return c.json({
      csrf: auth?.session.csrf ?? null,
      userId: auth?.user.id ?? null,
      session: actor.role === "student" ? { role: "student", email: actor.email }
        : actor.role === "admin" ? { role: "admin", email: u!.username, deskId: actor.deskId } : null,
      student: actor.role === "student" ? { name: actor.name, email: actor.email } : null,
      data: viewFor(data, actor),
    });
  });

  accounts.post("/fy/op", async (c) => {
    const auth = (await identity(c))!;
    const body = await json(c);
    const op = body?.op as Op | undefined;
    if (!op || typeof op.type !== "string" || typeof op.opId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(op.opId))
      return c.json({ error: "That change wasn't understood. Refresh and try again." }, 400);
    if (!(await takeLimit(`op:${auth.user.id}`, 600, 3600000))) return c.json({ error: "Too many changes. Try again soon." }, 429);
    const actor = actorOf(auth.user);
    const error = await transaction((s) => {
      const draft = structuredClone(materialize(s));
      const problem = applyOp(draft, actor, op);
      if (!problem) s.fy = draft;
      return problem;
    });
    return error ? c.json({ error }, 400) : c.json({ ok: true });
  });
}
