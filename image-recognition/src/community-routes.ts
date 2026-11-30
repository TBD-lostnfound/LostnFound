import type { Hono } from "hono";
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { identity } from "./auth.js";
import { config } from "./config.js";
import { readState, transaction, takeLimit } from "./state.js";
import { threadAccess, peerId, contactBlocked, limit, mailConfigured, secretHash, equalHash, sendMail } from "./community.js";

import {localDelivery,campusVerified} from "./local-mail.js";
import { audit } from "./staff-policy.js";
export function registerCommunity(accounts: Hono) {
  accounts.get("/settings", async c => {
    const auth = await identity(c);
    if (!auth) return c.json({ error: "Sign in first." }, 401);
    const s = await readState(), user = s.users.find(u => u.id === auth.user.id)!;
    return c.json({ emailConfigured: mailConfigured(), localDelivery:localDelivery(), isStaff:config.staffIds.includes(auth.user.id), campusDomains: config.campusDomains,
      email: user.campusEmail ?? "", verificationMethod:user.verificationMethod??"email", verifiedAt: user.campusVerifiedAt ?? null,
      preferences: user.preferences ?? { messages: false, claims: false },
      pendingEmail: user.emailChallenge && user.emailChallenge.expires > Date.now() ? user.emailChallenge.email : "",
      blocked: (user.blockedUsers ?? []).map(id => ({ id, username: s.users.find(u => u.id === id)?.username ?? "Account" })),
      mailStatus: { pending: s.mailJobs.filter(j => j.userId === user.id && !j.done).length } });
  });
  accounts.post("/email/request", async c => {
    const auth = (await identity(c))!;
    if (!mailConfigured()) return c.json({ error: "Email delivery is not configured. Ask the app administrator to enable it." }, 503);
    const input = z.object({ email: z.email().trim().toLowerCase().max(254) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success || !config.campusDomains.includes(input.data.email.split("@")[1]))
      return c.json({ error: "Use an email address on an allowed campus domain." }, 400);
    if (!(await takeLimit(`email-request:${auth.user.id}`, 3, 3600000)) || !(await takeLimit("email-request-global", 100, 3600000)))
      return c.json({ error: "Too many verification requests. Try again in an hour." }, 429);
    const code = String(randomInt(100000, 1000000)), id = randomUUID();
    const challenge = { id, email: input.data.email, hash: secretHash(`email:${auth.user.id}:${input.data.email}`, code), expires: Date.now() + 600000, attempts: 0 };
    await transaction(s => { s.users.find(u => u.id === auth.user.id)!.emailChallenge = challenge; });
    try {
      await sendMail({ from: config.emailFrom, to: [challenge.email], subject: "Verify your campus email for FoundYou",
        text: `Your FoundYou verification code is ${code}. It expires in 10 minutes. Enter it only in FoundYou. This verifies mailbox control, not enrollment or item ownership. If you did not request this, ignore this email.` }, `verification/${id}`);
    } catch {
      await transaction(s => { const user = s.users.find(u => u.id === auth.user.id)!; if (user.emailChallenge?.id === id) delete user.emailChallenge; });
      return c.json({ error: "The email provider could not accept this request. Please try later." }, 503);
    }
    return c.json({ ok: true, message: "Verification email accepted by the provider. Check your inbox and spam folder." });
  });
  accounts.post("/email/verify", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ code: z.string().regex(/^\d{6}$/) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Enter the six-digit verification code." }, 400);
    const ok = await transaction(s => {
      const user = s.users.find(u => u.id === auth.user.id)!, challenge = user.emailChallenge;
      if (!challenge || challenge.expires <= Date.now() || challenge.attempts >= 5) return false;
      challenge.attempts++;
      if (!equalHash(challenge.hash, secretHash(`email:${user.id}:${challenge.email}`, input.data.code))) return false;
      if (s.users.some(u => u.id !== user.id && u.campusEmail === challenge.email)) return false;
      user.campusEmail = challenge.email; user.campusVerifiedAt = new Date().toISOString(); user.verificationMethod=localDelivery()?"local_test":"email"; delete user.emailChallenge;
      return true;
    });
    return ok ? c.json({ ok: true }) : c.json({ error: "Code is invalid, expired, or unavailable. Request a new code if needed." }, 400);
  });
  accounts.patch("/settings", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ messages: z.boolean(), claims: z.boolean(), matches:z.boolean().optional(), operations:z.boolean().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Choose your notification preferences." }, 400);
    const ok = await transaction(s => {
      const user = s.users.find(u => u.id === auth.user.id)!;
      if ((input.data.messages || input.data.claims || input.data.matches || input.data.operations) && (!user.campusEmail || !mailConfigured())) return false;
      if(input.data.operations&&!config.staffIds.includes(user.id))return false;
      user.preferences = input.data;
      return true;
    });
    return ok ? c.json({ ok: true }) : c.json({ error: "Verify a campus email and configure email delivery before enabling notifications." }, 409);
  });
  accounts.delete("/email", async c => {
    const auth = (await identity(c))!;
    await transaction(s => { const u = s.users.find(u => u.id === auth.user.id)!;
      delete u.campusEmail; delete u.campusVerifiedAt; delete u.verificationMethod; delete u.emailChallenge; u.preferences = { messages: false, claims: false };
      for (const j of s.mailJobs.filter(j => j.userId === u.id)) { j.done = true; delete j.payload; }
    });
    return c.json({ ok: true });
  });
  accounts.post("/claims/:id/contact", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ action: z.enum(["block", "unblock", "mute", "unmute"]) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Choose a contact action." }, 400);
    const result = await transaction(s => {
      const t = threadAccess(s, c.req.param("id"), auth.user.id), peer = t && peerId(s, t.claim, auth.user.id);
      if (!t || !peer) return false;
      const u = s.users.find(u => u.id === auth.user.id)!;
      u.blockedUsers ??= []; u.mutedClaims ??= [];
      const action = input.data.action;
      if (action === "block" && !u.blockedUsers.includes(peer)) u.blockedUsers.push(peer);
      if (action === "unblock") u.blockedUsers = u.blockedUsers.filter(x => x !== peer);
      if (action === "mute" && !u.mutedClaims.includes(t.claim.id)) u.mutedClaims.push(t.claim.id);
      if (action === "unmute") u.mutedClaims = u.mutedClaims.filter(x => x !== t.claim.id);
      delete s.typing[`${t.claim.id}:${u.id}`]; delete s.typing[`${t.claim.id}:${peer}`];
      return true;
    });
    return result ? c.json({ ok: true }) : c.json({ error: "Conversation participant not found." }, 404);
  });
  accounts.post("/unblock", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ userId: z.uuid() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Choose an account." }, 400);
    await transaction(s => { const u = s.users.find(u => u.id === auth.user.id)!; u.blockedUsers = (u.blockedUsers ?? []).filter(id => id !== input.data.userId); });
    return c.json({ ok: true });
  });
  accounts.post("/claims/:id/report", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ reason: z.enum(["spam", "harassment", "false_claim", "other"]), details: z.string().trim().min(5).max(1000), messageId: z.uuid().optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Choose a reason and describe the problem (5–1,000 characters)." }, 400);
    const id = randomUUID();
    const result = await transaction(s => {
      const t = threadAccess(s, c.req.param("id"), auth.user.id), peer = t && peerId(s, t.claim, auth.user.id);
      if (!t || !peer) return 404;
      if (input.data.messageId && !s.messages.some(m => m.id === input.data.messageId && m.claimId === t.claim.id && m.senderId === peer)) return 400;
      if (s.safetyReports.some(r => r.claimId === t.claim.id && r.reporterId === auth.user.id && r.status === "open")) return 409;
      if (!limit(s, `safety:${auth.user.id}`, 5, 86400000)) return 429;
      s.safetyReports.push({ id, claimId: t.claim.id, reporterId: auth.user.id, reportedId: peer, ...input.data, createdAt: new Date().toISOString(), status: "open" });
      return 201;
    });
    return result === 201 ? c.json({ id }, 201) : c.json({ error: result === 409 ? "An open report already exists for this conversation." : "Report could not be saved. Check the details or try later." }, result as 400 | 404 | 409 | 429);
  });
  accounts.get("/staff/safety", async c => {
    const auth = await identity(c);
    if (!auth || !config.staffIds.includes(auth.user.id)) return c.json({ error: "Staff access required." }, 403);
    return c.json({ reports: (await readState()).safetyReports.slice(-200).reverse() });
  });
  accounts.patch("/staff/safety/:id", async c => {
    const auth = (await identity(c))!;
    if (!config.staffIds.includes(auth.user.id)) return c.json({ error: "Staff access required." }, 403);
    const input = z.object({ status: z.enum(["open", "reviewed"]), revision: z.number().int().positive().optional(), note: z.string().trim().min(10).max(1500).optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Choose a review status." }, 400);
    const status = await transaction(s => {
      const r = s.safetyReports.find(r => r.id === c.req.param("id")); if (!r) return 404;
      if (r.reporterId === auth.user.id || r.reportedId === auth.user.id) return 403;
      if (input.data.revision !== undefined && (r.revision ?? 1) !== input.data.revision) return 409;
      r.status = input.data.status; r.reviewedBy = auth.user.id; r.revision = (r.revision ?? 1) + 1;
      r.reviewNote = input.data.note ?? "Reviewed by configured staff.";
      audit(s, auth.user.id, `safety.${r.status}`, r.reviewNote, { claimId: r.claimId, safetyId: r.id });
      return 200;
    });
    return status === 200 ? c.json({ ok: true }) : c.json({ error: status === 403 ? "Another staff reviewer must review a report involving your own account." : "Report changed or was not found. Refresh before retrying." }, status as 403 | 404 | 409);
  });
  accounts.post("/claims/:id/typing", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ typing: z.boolean() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Invalid typing state." }, 400);
    const status = await transaction(s => {
      const t = threadAccess(s, c.req.param("id"), auth.user.id);
      if (!t || !peerId(s, t.claim, auth.user.id)) return 404;
      const key = `${t.claim.id}:${auth.user.id}`;
      if (!input.data.typing) { delete s.typing[key]; return 200; }
      if (contactBlocked(s, t.claim) || t.item.system.status === "withdrawn" || t.claim.status === "rejected" ||
        (t.claim.status === "pending" && t.item.system.status !== "available")) return 409;
      if (!limit(s, `typing:${auth.user.id}`, 40, 60000)) return 429;
      // Expiring activity is not a durable online-presence claim.
      const now = Date.now();
      for (const [k, expires] of Object.entries(s.typing)) if (expires < now) delete s.typing[k];
      s.typing[key] = now + 7000;
      return 200;
    });
    return status === 200 ? c.json({ ok: true }) : c.json({ error: "Typing status unavailable." }, status as 404 | 409 | 429);
  });
}
