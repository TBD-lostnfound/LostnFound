// Demo mode for the class showcase. On by default; DEMO_MODE=false turns it off.
// - No real sign-ups: everyone uses one of two shared demo accounts, started with one click.
// - Reported items and photos are real and stored as usual, so people can see their report saved.
// - The demo admin (the ESC desk) is treated as staff, so it can see full photos for check-in.
// - Demo reports are deleted after DEMO_KEEP_DAYS (default 7) so the site doesn't fill up.
import type { Hono } from "hono";
import { z } from "zod";
import { config } from "./config.js";
import { digest, opaque, startSession } from "./auth.js";
import { readState, transaction } from "./state.js";
import { deleteImage } from "./store.js";

export const DEMO_USERS = {
  student: { id: "00000000-0000-4000-8000-0000000d0001", username: "demo-student" },
  admin: { id: "00000000-0000-4000-8000-0000000d0002", username: "demo-esc-desk" },
} as const;
export type DemoRole = keyof typeof DEMO_USERS;

export const demoRole = (userId: string): DemoRole | null =>
  userId === DEMO_USERS.student.id ? "student" : userId === DEMO_USERS.admin.id ? "admin" : null;

/** Call once at startup. The demo admin gets the same rights as configured staff. */
export function enableDemo() {
  if (!config.demoMode) return;
  if (!config.staffIds.includes(DEMO_USERS.admin.id)) config.staffIds.push(DEMO_USERS.admin.id);
  console.log("Demo mode on: real sign-ups are off, demo accounts are available.");
}

export function registerDemo(accounts: Hono) {
  // Turn off real account creation and sign-in while the demo is public.
  accounts.use("/auth/*", async (c, next) => {
    if (config.demoMode && !c.req.path.endsWith("/auth/demo"))
      return c.json({ error: "This demo uses demo accounts. Choose one on the sign-in page." }, 403);
    return next();
  });

  accounts.post("/auth/demo", async (c) => {
    if (!config.demoMode) return c.json({ error: "Not found." }, 404);
    const parsed = z.object({ role: z.enum(["student", "admin"]) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Choose the student or admin demo." }, 400);
    const demo = DEMO_USERS[parsed.data.role];
    await transaction((s) => {
      if (s.users.some((u) => u.id === demo.id)) return;
      // The password can never match, so nobody can sign in to these accounts any other way.
      s.users.push({ id: demo.id, username: demo.username, password: `disabled:${opaque()}`, recovery: digest(opaque()), createdAt: new Date().toISOString() });
    });
    return c.json({ user: { id: demo.id, username: demo.username }, role: parsed.data.role, csrf: await startSession(c, demo.id) });
  });
}

/** Delete demo reports (and anything attached to them) once they're older than the keep period.
 *  Only reports made through the demo accounts: anything stored before demo mode is never touched. */
export async function cleanupDemoItems(now = Date.now()) {
  if (!config.demoMode) return 0;
  const cutoff = now - config.demoKeepDays * 86400000;
  const demoOwners = new Set<string>([DEMO_USERS.student.id, DEMO_USERS.admin.id]);
  const old = (await readState()).items
    .filter((i) => demoOwners.has(i.owner_id ?? "") && Date.parse(i.system.created_at) < cutoff).map((i) => i.id);
  if (!old.length) return 0;
  await transaction((s) => {
    const gone = new Set(old);
    const claims = new Set(s.claims.filter((x) => gone.has(x.itemId)).map((x) => x.id));
    s.items = s.items.filter((i) => !gone.has(i.id));
    s.claims = s.claims.filter((x) => !claims.has(x.id));
    s.messages = s.messages.filter((m) => !claims.has(m.claimId));
    s.alerts = s.alerts.filter((a) => !gone.has(a.itemId));
  });
  for (const id of old) await deleteImage(id).catch(() => {});
  console.log(`Demo cleanup: removed ${old.length} report(s).`);
  return old.length;
}
