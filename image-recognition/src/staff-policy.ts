import { randomUUID } from "node:crypto";
import type { State, StaffAudit } from "./state.js";
import type { Item } from "./schema.js";
export const atDesk = (item: Item) => Boolean(item.custody && !item.custody.releasedAt);
export const disputed = (s: State, itemId: string) => s.staffCases.some(c => c.itemId === itemId && c.kind === "dispute" && c.status !== "resolved");
export function audit(s: State, actorId: string, action: string, note: string, refs: Pick<StaffAudit, "itemId" | "claimId" | "caseId" | "safetyId"> = {}) {
  s.staffAudit.push({ id: randomUUID(), actorId, action, note, ...refs, at: new Date().toISOString() });
  s.staffAudit = s.staffAudit.slice(-5000);
}
export function releaseCustody(item: Item, at = new Date().toISOString()) {
  item.system.closed_at=at;
  if (item.custody && !item.custody.releasedAt) item.custody.releasedAt = at;
}

export function personalItem(item: Item) {
  const { custody, ...safe } = item;
  return { ...safe, custody: custody ? { desk: custody.desk, receivedAt: custody.receivedAt, releasedAt: custody.releasedAt } : undefined };
}

export function creditReturn(s:State,item:Item){if(item.reward_credited||!item.owner_id||!s.claims.some(c=>c.itemId===item.id&&c.userId!==item.owner_id&&c.handoffVerifiedAt))return;const u=s.users.find(u=>u.id===item.owner_id);if(u){u.returnPoints=(u.returnPoints??0)+10;item.reward_credited=true;}}
