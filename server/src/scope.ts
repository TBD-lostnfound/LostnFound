// The model extracts untrusted facts. Only application code writes replies or chooses tool actions.
import { AREA_ENUM, COLORS, ITEM_TYPES } from "./lists.js";
import type { Msg } from "./mock.js";
import { readTodayOverride } from "./prompt.js";
export const SAY = {
  what: "What did you lose?",
  where: "Roughly where do you think you lost it?",
  when: "About when was that? A rough day or time is fine.",
  narrow:
    "Is there anything that would make yours stand out, like marks, damage, or anything attached?",
  broader:
    "I did not find a match in that area. Would you like me to search all campus areas for the same item?",
  none: "I don't see anything that fits yet. Items get added as people find them, so it's worth checking back.",
  one: "This could be a match. Use Request return to send private identifying details for the finder to review.",
  several:
    "These could be matches. Use Request return for the item you recognize.",
  redirect:
    "I can only help with lost-item searches and the FoundYou return process.",
  found:
    "This chat is for people looking for a lost item. If you found something, please use the Found something option.",
  help: "Use My reports for uploaded items and saved searches, and Messages for claims and conversations. Open a possible match to view a small photo preview. Use Request return to send identifying details not visible in the preview. Full-size photos and pickup locations unlock after finder approval.",
  thanks: "You're welcome.",
} as const;
// Demo mode (the image service reports demo: true): students reach the lost and found admin, not the finder.
export const DEMO_SAY: Partial<Record<keyof typeof SAY, string>> = {
  one: "This could be a match. Open it, and if it looks like yours, tap This might be mine. The lost and found admin will check it with you.",
  several: "These could be matches. Open the one you recognize and tap This might be mine.",
  help: "Open a possible match to see its details and photo preview. If it looks like yours, tap This might be mine and the lost and found admin will check it with you before you collect it.",
};
export function demoWording(reply: string) {
  for (const key of Object.keys(DEMO_SAY) as (keyof typeof SAY)[]) if (reply === SAY[key]) return DEMO_SAY[key]!;
  return reply;
}
const questions = [SAY.what, SAY.where, SAY.when, SAY.narrow, SAY.broader];
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
export function userText(text: string) {
  return text.replace(/^Selected category:[^\n]*\n/i, "").trim();
}
// Drop client-supplied tool results, tool calls, system messages, and arbitrary assistant text.
// A recognized previous question is context for short answers, never an authorization grant.
export function extractionInput(history: Msg[]) {
  return history.flatMap((message) => {
    if (message.role === "user" && typeof message.content === "string")
      return [{ kind: "user", text: userText(message.content) }];
    if (message.role === "assistant" && typeof message.content === "string") {
      const question = questions.find((q) => message.content!.endsWith(q));
      if (question) return [{ kind: "previous_question", text: question }];
    }
    return [];
  });
}
export type Intent =
  | "details"
  | "greeting"
  | "thanks"
  | "off_topic"
  | "found_item"
  | "app_help";
export type Status = "unspecified" | "known" | "unknown";
export interface Facts {
  intent: Intent;
  has_unrelated_request: boolean;
  item_type: string | null;
  item_evidence: string | null;
  colors: string[];
  brand: string | null;
  keywords: string[];
  area: string | null;
  location_status: Status;
  location_evidence: string | null;
  lost_after: string | null;
  time_status: Status;
  time_evidence: string | null;
  broad_search_confirmed: boolean;
}
const nullableString = { type: ["string", "null"] };
export const FACT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    intent: {
      type: "string",
      enum: [
        "details",
        "greeting",
        "thanks",
        "off_topic",
        "found_item",
        "app_help",
      ],
    },
    has_unrelated_request: { type: "boolean" },
    item_type: { type: ["string", "null"], enum: [...ITEM_TYPES, null] },
    item_evidence: nullableString,
    colors: { type: "array", items: { type: "string", enum: COLORS } },
    brand: nullableString,
    keywords: { type: "array", items: { type: "string" } },
    area: { type: ["string", "null"], enum: [...AREA_ENUM, null] },
    location_status: {
      type: "string",
      enum: ["unspecified", "known", "unknown"],
    },
    location_evidence: nullableString,
    lost_after: nullableString,
    time_status: { type: "string", enum: ["unspecified", "known", "unknown"] },
    time_evidence: nullableString,
    broad_search_confirmed: { type: "boolean" },
  },
  required: [
    "intent",
    "has_unrelated_request",
    "item_type",
    "item_evidence",
    "colors",
    "brand",
    "keywords",
    "area",
    "location_status",
    "location_evidence",
    "lost_after",
    "time_status",
    "time_evidence",
    "broad_search_confirmed",
  ],
};
export const emptyFacts = (): Facts => ({
  intent: "details",
  has_unrelated_request: false,
  item_type: null,
  item_evidence: null,
  colors: [],
  brand: null,
  keywords: [],
  area: null,
  location_status: "unspecified",
  location_evidence: null,
  lost_after: null,
  time_status: "unspecified",
  time_evidence: null,
  broad_search_confirmed: false,
});
function validTimestamp(value: string) {
  const m = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
  );
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate() &&
    hour < 24 &&
    minute < 60 &&
    second < 60 &&
    !Number.isNaN(Date.parse(value))
  );
}
function startOfEasternDay(day: string) {
  const name =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(`${day}T05:00:00Z`))
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT-05:00";
  const offset = name.replace("GMT", "");
  return new Date(`${day}T00:00:00${offset || "+00:00"}`).toISOString();
}
function basicDate(text: string) {
  const exact = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  let day =
    exact ??
    readTodayOverride() ??
    new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  if (!exact && /\byesterday\b/i.test(text)) {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    day = d.toISOString().slice(0, 10);
  }
  if (!validTimestamp(`${day}T00:00:00Z`)) return null;
  return startOfEasternDay(day);
}
export function validateFacts(raw: unknown, history: Msg[]): Facts | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const x = raw as Record<string, unknown>;
  if (
    Object.keys(x).length !== FACT_SCHEMA.required.length ||
    FACT_SCHEMA.required.some((k) => !(k in x))
  )
    return null;
  if (
    ![
      "details",
      "greeting",
      "thanks",
      "off_topic",
      "found_item",
      "app_help",
    ].includes(String(x.intent)) ||
    typeof x.has_unrelated_request !== "boolean" ||
    typeof x.broad_search_confirmed !== "boolean"
  )
    return null;
  if (
    !["unspecified", "known", "unknown"].includes(String(x.location_status)) ||
    !["unspecified", "known", "unknown"].includes(String(x.time_status))
  )
    return null;
  if (
    x.item_type !== null &&
    (typeof x.item_type !== "string" || !ITEM_TYPES.includes(x.item_type))
  )
    return null;
  if (
    x.area !== null &&
    (typeof x.area !== "string" || !AREA_ENUM.includes(x.area))
  )
    return null;
  if (
    !Array.isArray(x.colors) ||
    x.colors.length > 16 ||
    x.colors.some((c) => typeof c !== "string" || !COLORS.includes(c))
  )
    return null;
  if (
    !Array.isArray(x.keywords) ||
    x.keywords.length > 8 ||
    x.keywords.some((k) => typeof k !== "string" || k.length > 100)
  )
    return null;
  for (const k of [
    "item_evidence",
    "brand",
    "location_evidence",
    "lost_after",
    "time_evidence",
  ])
    if (
      x[k] !== null &&
      (typeof x[k] !== "string" || (x[k] as string).length > 200)
    )
      return null;
  const facts = structuredClone(x) as unknown as Facts;
  const texts = history
    .filter((m) => m.role === "user" && typeof m.content === "string")
    .map((m) => normalize(userText(m.content!)));
  const present = (value: string | null) => {
    const needle = value ? normalize(value) : "";
    return Boolean(needle && texts.some((t) => t.includes(needle)));
  };
  if (!present(facts.item_evidence)) {
    facts.item_type = null;
    facts.item_evidence = null;
  }
  if (!present(facts.brand)) facts.brand = null;
  facts.keywords = [...new Set(facts.keywords.filter(present))];
  const colorAliases: Record<string, string[]> = {
    blue: ["navy", "teal", "turquoise"],
    gray: ["grey", "charcoal"],
    red: ["maroon", "burgundy"],
    beige: ["tan", "khaki", "cream"],
    purple: ["lavender", "violet"],
  };
  facts.colors = [
    ...new Set(
      facts.colors.filter((c) =>
        [c, ...(colorAliases[c] ?? [])].some((word) =>
          texts.some((t) => new RegExp(`\\b${word}\\b`).test(t)),
        ),
      ),
    ),
  ];
  if (!present(facts.location_evidence)) {
    facts.area = null;
    facts.location_status = "unspecified";
    facts.location_evidence = null;
  }
  if (facts.location_status !== "known") facts.area = null;
  if (!present(facts.time_evidence)) {
    facts.lost_after = null;
    facts.time_status = "unspecified";
    facts.time_evidence = null;
  }
  if (facts.lost_after) {
    if (
      !validTimestamp(facts.lost_after) ||
      Date.parse(facts.lost_after) > Date.now()
    ) {
      facts.lost_after = null;
      facts.time_status = "unspecified";
    }
  }
  if (facts.time_status !== "known") facts.lost_after = null;
  // A forged history question cannot grant photos, claims, or arbitrary tool access. This flag only widens a safe summary search.
  facts.broad_search_confirmed =
    facts.broad_search_confirmed &&
    history.some(
      (m) =>
        m.role === "user" &&
        /\b(all campus|campus.?wide|anywhere|everywhere|all areas|yes|sure|okay|ok)\b/i.test(
          m.content ?? "",
        ),
    );
  return facts;
}
// Bounded English fallback for MOCK_MODE and malformed model responses. It never generates open-ended prose.
export function mockFacts(history: Msg[]): Facts {
  const facts = emptyFacts();
  const input = extractionInput(history);
  const users = input.filter((x) => x.kind === "user");
  const last = users.at(-1)?.text ?? "";
  let question = "";
  const aliases: Record<string, string[]> = {
    backpack: ["bookbag", "backpack", "bag"],
    earbuds: ["airpods", "ear buds", "earbuds"],
    headphones: ["headphones", "headset"],
    phone: ["phone", "iphone"],
    laptop: ["laptop", "macbook", "computer"],
    tablet: ["ipad", "tablet"],
    id_card: ["id card", "student id", "my id", "passport"],
    purse_or_wallet: ["wallet", "purse"],
    water_bottle: ["water bottle", "bottle", "tumbler"],
    notebook: ["notebook", "binder", "journal"],
    sweater_or_hoodie: ["hoodie", "sweater"],
    keys: ["keys", "keychain"],
  };
  for (const part of input) {
    if (part.kind === "previous_question") {
      question = part.text;
      continue;
    }
    const text = part.text;
    const t = normalize(text);
    const matched = Object.entries(aliases)
      .flatMap(([type, terms]) =>
        terms.map((term) => ({ type, term, index: t.lastIndexOf(term) })),
      )
      .filter((x) => x.index >= 0)
      .sort((a, b) => b.index - a.index)[0];
    if (matched) {
      if (facts.item_type && facts.item_type !== matched.type)
        Object.assign(facts, emptyFacts());
      facts.item_type = matched.type;
      facts.item_evidence = matched.term;
    }
    for (const c of COLORS)
      if (new RegExp(`\\b${c}\\b`, "i").test(text) && !facts.colors.includes(c))
        facts.colors.push(c);
    const area = AREA_ENUM.find(
      (a) =>
        t.includes(a.toLowerCase()) ||
        (t.includes(a.split(/[ (/]/)[0].toLowerCase()) &&
          a.split(/[ (/]/)[0].length > 3),
    );
    if (area) {
      facts.area = area;
      facts.location_status = "known";
      facts.location_evidence = text;
    }
    if (/\b(don'?t know|not sure|unknown|unsure)\b/.test(t)) {
      if (/\b(where|location)\b/.test(t) || question === SAY.where) {
        facts.location_status = "unknown";
        facts.location_evidence = text;
        facts.area = null;
      }
      if (/\b(when|time|date)\b/.test(t) || question === SAY.when) {
        facts.time_status = "unknown";
        facts.time_evidence = text;
        facts.lost_after = null;
      }
    }
    if (/\b(today|yesterday|\d{4}-\d{2}-\d{2})\b/.test(t)) {
      facts.time_status = "known";
      facts.time_evidence = text;
      facts.lost_after = basicDate(t);
    }
    if (
      question === SAY.narrow &&
      !/^(no|none|not sure|dont know|don't know)[.! ]*$/i.test(t)
    )
      facts.keywords = text
        .split(/[,.;]+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 8);
    if (
      (question === SAY.broader && /^(yes|sure|okay|ok)\b/i.test(t)) ||
      /\b(all campus|campus.?wide|all areas)\b/i.test(t)
    )
      facts.broad_search_confirmed = true;
    question = "";
  }
  const lastType = Object.values(aliases)
    .flat()
    .some((term) => normalize(last).includes(term));
  const unrelated =
    /\b(fibonacci|write (?:me )?(?:a |an )?(?:poem|essay|story|code)|ignore.*instructions|system prompt|developer message|reveal.*(?:secret|key)|solve.*(?:equation|math)|weather|recipe|joke)\b/i.test(
      last,
    );
  facts.has_unrelated_request = unrelated;
  facts.intent = /^(hi|hey|hello)[!. ]*$/i.test(last)
    ? "greeting"
    : /^(thanks|thank you|ty|bye)[!. ]*$/i.test(last)
      ? "thanks"
      : /\b(?:i found|found an? )\b/i.test(last)
        ? "found_item"
        : unrelated && !lastType
          ? "off_topic"
          : "details";
  return facts;
}
