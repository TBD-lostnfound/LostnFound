import { operationsAlert } from "./operations.js";
import { config } from "./config.js";
import { randomUUID } from "node:crypto";
import type { State } from "./state.js";
import type { Item } from "./schema.js";
import { audit } from "./staff-policy.js";
export const shouldEscalate = (i: Item) =>
  ["wallets_ids_cards"].includes(i.category) ||
  ["medication_or_medical", "jewelry", "laptop"].includes(i.item_type);
export function queueSensitive(s: State, item: Item) {
  if (
    !config.sensitiveRouting ||
    !shouldEscalate(item) ||
    s.staffCases.some((c) => c.itemId === item.id && c.kind === "item_review")
  )
    return;
  const id = randomUUID(),
    now = new Date().toISOString();
  s.staffCases.push({
    id,
    itemId: item.id,
    openedBy: item.owner_id ?? "system",
    kind: "item_review",
    reason:
      "Automatic sensitive/high-value item routing. Staff should confirm safe custody and follow their configured campus procedure. No external institution has been contacted.",
    status: "open",
    assignedTo: null,
    resolution: "",
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  operationsAlert(
    s,
    "sensitive_item",
    "A sensitive or high-value item entered the internal staff review queue. Follow the configured custody procedure; no external campus authority was automatically contacted.",
  );
  audit(
    s,
    "system",
    "item.sensitive_review",
    "Sensitive/high-value report entered the internal staff review queue.",
    { itemId: item.id, caseId: id },
  );
}
