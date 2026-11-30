import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { z } from "zod";
import { config } from "./config.js";
import { identity } from "./auth.js";
import { readState, transaction, type State, type ClaimMessage } from "./state.js";

import { peerId, contactBlocked, enqueueMail, kickMail } from "./community.js";
import {campusVerified} from "./local-mail.js";
const PAGE_SIZE = 50;
const access = (s: State, claimId: string, userId: string) => {
  const claim = s.claims.find(c => c.id === claimId);
  const item = claim && s.items.find(i => i.id === claim.itemId);
  return claim && item && (claim.userId === userId || item.owner_id === userId ||
    config.staffIds.includes(userId)) ? { claim, item } : null;
};
const canReply = (thread: NonNullable<ReturnType<typeof access>>) =>
  thread.item.system.status !== "withdrawn" &&
  (thread.claim.status === "returned" || thread.claim.status === "approved" ||
    (thread.claim.status === "pending" && thread.item.system.status === "available"));
const closedReason = (thread: NonNullable<ReturnType<typeof access>>) =>
  canReply(thread) ? null : thread.claim.status === "rejected" ?
    "This claim was rejected. You can revisit its messages, but replies are disabled." :
    thread.item.system.status === "withdrawn" ?
      "This report was withdrawn. You can still revisit the conversation history." :
      "This item is no longer available to this claim. Your conversation history is still here.";
export const messageSummary = (s: State, claimId: string, userId: string) => {
  const messages = s.messages.filter(m => m.claimId === claimId);
  const through = s.messageReads[`${claimId}:${userId}`] ?? 0;
  const last = messages.at(-1);
  return {
    messageCount: messages.length,
    unreadCount: messages.filter(m => m.senderId !== userId && m.sequence > through).length,
    lastMessage: last ? { text: last.text.slice(0, 100), createdAt: last.createdAt } : null,
  };
};

// Registered inside the existing account router, behind session/CSRF/origin checks.
export function registerMessages(accounts: Hono) {
  accounts.get("/claims/:id/messages", async c => {
    const auth = await identity(c);
    if (!auth) return c.json({ error: "Sign in first." }, 401);
    const s = await readState();
    const thread = access(s, c.req.param("id"), auth.user.id);
    if (!thread) return c.json({ error: "Conversation not found." }, 404);
    const beforeRaw = c.req.query("before"), afterRaw = c.req.query("after");
    if ((beforeRaw !== undefined && afterRaw !== undefined) ||
      [beforeRaw, afterRaw].some(v => v !== undefined && (!/^\d{1,15}$/.test(v) || !Number.isSafeInteger(Number(v)))) ||
      (beforeRaw !== undefined && Number(beforeRaw) === 0)) return c.json({ error: "Invalid message cursor." }, 400);
    const peer = peerId(s, thread.claim, auth.user.id), blocked = contactBlocked(s, thread.claim);
    const user = s.users.find(u => u.id === auth.user.id)!;
    const peerKey = peer ? `${thread.claim.id}:${peer}` : "";
    const all = s.messages.filter(m => m.claimId === thread.claim.id);
    const messages = afterRaw !== undefined ? all.filter(m => m.sequence > Number(afterRaw)).slice(0, PAGE_SIZE) :
      (beforeRaw !== undefined ? all.filter(m => m.sequence < Number(beforeRaw)) : all).slice(-PAGE_SIZE);
    return c.json({
      claimId: thread.claim.id,
      status: thread.claim.status,
      canReply: canReply(thread) && !blocked,
      canManageContact: Boolean(peer),
      blockedByMe: Boolean(peer && user.blockedUsers?.includes(peer)),
      contactRestricted: blocked,
      muted: Boolean(user.mutedClaims?.includes(thread.claim.id)),
      peerVerified: Boolean(peer && s.users.some(u=>u.id===peer&&campusVerified(u))),
      peerTypingUntil: peer && !blocked ? s.typing[peerKey] ?? 0 : 0,
      peerTyping: Boolean(peer && !blocked && (s.typing[peerKey] ?? 0) > Date.now()),
      peerReadThrough: peer && !blocked ? s.messageReads[peerKey] ?? 0 : 0,
      peerReadAt: peer && !blocked ? s.messageReadTimes[peerKey] ?? null : null,
      closedReason: blocked ? "Messaging is blocked between these accounts. Conversation history remains available." : closedReason(thread),
      hasOlder: Boolean(messages.length && all[0].sequence < messages[0].sequence),
      hasNewer: Boolean(messages.length && all.at(-1)!.sequence > messages.at(-1)!.sequence),
      messages: messages.map(m => ({
        id: m.id, sequence: m.sequence, text: m.text, createdAt: m.createdAt,
        isMine: m.senderId === auth.user.id,
        senderRole: m.senderId === thread.item.owner_id ? "Finder" :
          m.senderId === thread.claim.userId ? "Claimant" : "Staff",
      })),
    });
  });
  accounts.post("/claims/:id/messages", async c => {
    const auth = (await identity(c))!;
    const input = z.object({
      text: z.string().trim().min(1).max(2000), clientId: z.uuid(),
    }).strict().safeParse(await c.req.json().catch(() => null));
    if (!input.success)
      return c.json({ error: "Write a message of 1–2,000 characters and retry." }, 400);
    const message: ClaimMessage = {
      id: randomUUID(), claimId: c.req.param("id"), senderId: auth.user.id,
      clientId: input.data.clientId, text: input.data.text, sequence: 0,
      createdAt: new Date().toISOString(),
    };
    const result = await transaction(s => {
      const thread = access(s, message.claimId, auth.user.id);
      if (!thread) return { status: 404 as const, error: "Conversation not found." };
      const existing = s.messages.find(m => m.claimId === message.claimId &&
        m.senderId === message.senderId && m.clientId === message.clientId);
      if (existing) return existing.text === message.text ?
        { status: 200 as const, id: existing.id } :
        { status: 409 as const, error: "This send attempt already contains a different message." };
      const messages = s.messages.filter(m => m.claimId === message.claimId);
      if (contactBlocked(s, thread.claim)) return { status: 409 as const, error: "Messaging is blocked between these accounts." };
      if (!canReply(thread))
        return { status: 409 as const, error: closedReason(thread)! };
      const now = Date.now(), key = `messages:${auth.user.id}`;
      const limit = s.limits[key];
      if (limit && limit.until > now && limit.count >= 30)
        return { status: 429 as const, error: "Too many messages. Please wait a minute." };
      s.limits[key] = { count: limit && limit.until > now ? limit.count + 1 : 1,
        until: limit && limit.until > now ? limit.until : now + 60000 };
      // sequence and message creation share the same local lock / GCS transaction.
      const sequence = (messages.at(-1)?.sequence ?? 0) + 1;
      s.messages.push({ ...message, sequence });
      delete s.typing[`${message.claimId}:${message.senderId}`];
      const peer = peerId(s, thread.claim, auth.user.id);
      if (peer) enqueueMail(s, peer, thread.claim, "messages", `message/${message.id}`, sequence);
      else for (const userId of [thread.item.owner_id, thread.claim.userId])
        enqueueMail(s, userId, thread.claim, "messages", `message/${message.id}/${userId}`, sequence);
      return { status: 201 as const, id: message.id };
    });
    kickMail();
    return "error" in result ? c.json({ error: result.error }, result.status) :
      c.json({ id: result.id }, result.status);
  });
  accounts.post("/claims/:id/messages/read", async c => {
    const auth = (await identity(c))!;
    const input = z.object({ through: z.number().int().nonnegative() }).strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Invalid read position." }, 400);
    const result = await transaction(s => {
      const id = c.req.param("id");
      if (!access(s, id, auth.user.id)) return 404;
      const last = s.messages.filter(m => m.claimId === id).at(-1)?.sequence ?? 0;
      if (input.data.through > last) return 400;
      const key = `${id}:${auth.user.id}`;
      if (input.data.through > (s.messageReads[key] ?? 0)) {
        s.messageReads[key] = input.data.through;
        s.messageReadTimes[key] = new Date().toISOString();
      }
      return 200;
    });
    return result === 200 ? c.json({ ok: true }) :
      c.json({ error: result === 404 ? "Conversation not found." : "Invalid read position." }, result);
  });
}
