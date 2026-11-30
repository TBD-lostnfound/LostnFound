import { createHash, createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { config } from "./config.js";
import { transaction, type State, type Claim, type MailJob } from "./state.js";

import {localDelivery,captureMail} from "./local-mail.js";
import {operationsAlert} from "./operations.js";
export const mailConfigured = () => Boolean((localDelivery() || (config.emailMode === "resend" && config.resendKey && config.emailFrom)) && config.serviceToken.length >= 32);
export function secretHash(scope: string, value: string) {
  if (config.serviceToken.length < 32) throw new Error("Service token configuration is required.");
  return createHmac("sha256", config.serviceToken).update(`${scope}\0${value}`).digest("hex");
}
export const equalHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const privateKey = () => createHash("sha256").update(secretHash("handoff-key", "v1")).digest();
export function threadAccess(s: State, id: string, uid: string) {
  const claim = s.claims.find(c => c.id === id), item = claim && s.items.find(i => i.id === claim.itemId);
  return claim && item && (claim.userId === uid || item.owner_id === uid || config.staffIds.includes(uid)) ? { claim, item } : null;
}
export function peerId(s: State, claim: Claim, uid: string) {
  const owner = s.items.find(i => i.id === claim.itemId)?.owner_id;
  return uid === claim.userId ? owner : uid === owner ? claim.userId : undefined;
}
export function contactBlocked(s: State, claim: Claim) {
  const owner = s.items.find(i => i.id === claim.itemId)?.owner_id;
  return s.users.some(u => (u.id === owner && u.blockedUsers?.includes(claim.userId)) ||
    (u.id === claim.userId && Boolean(owner && u.blockedUsers?.includes(owner))));
}
export const publicClaim = (claim: Claim) => {
  // Never spread handoff ciphertext/hash or internal participant IDs into dashboard responses.
  const { handoff, ...safe } = claim;
  return safe;
};
export function limit(s: State, key: string, max: number, duration: number, now = Date.now()) {
  const old = s.limits[key];
  if (old && old.until > now && old.count >= max) return false;
  s.limits[key] = { count: old && old.until > now ? old.count + 1 : 1, until: old && old.until > now ? old.until : now + duration };
  return true;
}
export function enqueueMail(s: State, userId: string | undefined, claim: Claim, kind: MailJob["kind"], eventId: string, sequence?: number) {
  const user = s.users.find(u => u.id === userId);
  if (!user?.campusEmail || !user.preferences?.[kind] || user.mutedClaims?.includes(claim.id) || contactBlocked(s, claim)) return;
  if (s.mailJobs.some(j => j.id === eventId)) return;
  const now = Date.now();
  s.mailJobs.push({ id: eventId, userId: user.id, claimId: claim.id, kind, sequence, created: now, retryAt: now, attempts: 0 });
  // Keep pending jobs plus a bounded, short-lived deduplication history.
  s.mailJobs = s.mailJobs.filter(j => now - j.created < 23 * 3600000).slice(-5000);
}
export async function sendMail(payload: { from: string; to: string[]; subject: string; text: string }, id: string) {
  if (!mailConfigured()) throw new Error("Email delivery is not configured.");
  if(localDelivery()){await captureMail(payload,id);return;}
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json", "Idempotency-Key": id },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Email delivery is temporarily unavailable.");
  const result = await response.json().catch(() => null) as { id?: string } | null;
  if (!result?.id) throw new Error("Email provider did not confirm acceptance.");
}
let processing = false;
export async function processMail() {
  if (processing || !mailConfigured()) return 0;
  processing = true;
  let sent = 0;
  try {
    // Bounded work for a request or scheduler. No email contents/keys in logs.
    for (let n = 0; n < 5; n++) {
      const lease = randomUUID(), now = Date.now();
      const job = await transaction(s => {
        for (const j of s.mailJobs.filter(j => !j.done && j.retryAt <= now && (j.leaseUntil ?? 0) <= now)) {
          const user = s.users.find(u => u.id === j.userId), claim = s.claims.find(c => c.id === j.claimId);
          const badUser=!user?.campusEmail||!user.preferences?.[j.kind]||(!localDelivery()&&user.verificationMethod==="local_test");
          const badClaim=["messages","claims"].includes(j.kind)&&(!claim||user?.mutedClaims?.includes(j.claimId)||contactBlocked(s,claim));
          const match=j.kind==="matches"?s.alerts.find(a=>a.id===j.alertId&&a.userId===j.userId&&!a.read):undefined;
          const badMatch=j.kind==="matches"&&(!match||!s.searches.some(q=>q.id===j.searchId&&q.userId===j.userId&&q.alerts)||!s.items.some(i=>i.id===j.itemId&&i.system.status==="available"&&!i.deletion_pending&&(!config.safetyEnabled||i.photo_safety?.status==="approved")));
          if (badUser||badClaim||badMatch||(j.kind==="operations"&&!config.staffIds.includes(j.userId))||
            now-j.created>=23*3600000||j.attempts>=10||(j.sequence!==undefined&&(s.messageReads[`${j.claimId}:${j.userId}`]??0)>=j.sequence)) {j.done=true;delete j.payload;continue;}
          const message=j.kind==="messages"?"new message":j.kind==="matches"?"possible match for a saved search":j.kind==="operations"?"staff operations alert":"claim or pickup update";
          j.payload ??= {from:config.emailFrom||"FoundYou local test",to:[user!.campusEmail!],subject:"A new update in FoundYou",
            text:`You have a ${message} in FoundYou. Sign in to review it:\n${config.publicOrigin}/${j.kind==="operations"?"staff/operations":j.kind==="matches"?"account/reports/searches":"account/messages"}\n\nManage notifications in Account settings.`};
          if(j.payload.to[0]!==user!.campusEmail){j.done=true;delete j.payload;continue;}
          j.lease = lease; j.leaseUntil = now + 30000; j.attempts++;
          return { ...j };
        }
        return null;
      });
      if (!job) break;
      let accepted = false;
      try { await sendMail(job.payload!, job.id); accepted = true; sent++; } catch { /* Durable retry below. */ }
      await transaction(s => {
        const j = s.mailJobs.find(j => j.id === job.id && j.lease === lease);
        if (!j) return;
        if (accepted) j.done = true;
        else operationsAlert(s,"email_retry","Email delivery failed and is queued for retry. Check the sending domain, provider key and provider delivery logs.");
        j.leaseUntil = 0; j.retryAt = Date.now() + Math.min(3600000, 30000 * 2 ** j.attempts);
      });
    }
  } finally { processing = false; }
  return sent;
}
// Side effects are always outside state transactions; a mail outage never undoes a message.
export function kickMail() { void processMail().catch(() => {}); }
