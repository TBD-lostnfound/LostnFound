import { ITEM_TYPES, COLORS, AREA_ENUM } from "./lists.js";
import { rank, TYPE_MAP } from "../../shared/matching.js";
export const WEIGHTS = { color: 3, brand: 3, keyword: 2 };
export interface SearchArgs {
  item_type?: string;
  colors?: string[];
  brand?: string;
  keywords?: string;
  area?: string;
  lost_after?: string;
  lost_before?: string;
}
export function cleanSearchArgs(raw: any): SearchArgs {
  const out: SearchArgs = {};
  const a = raw && typeof raw === "object" ? raw : {};
  for (const k of [
    "item_type",
    "brand",
    "keywords",
    "area",
    "lost_after",
    "lost_before",
  ] as const)
    if (typeof a[k] === "string" && a[k].trim()) out[k] = a[k].trim();
  const colors = Array.isArray(a.colors)
    ? a.colors
        .filter((x: unknown) => typeof x === "string" && x.trim())
        .map((x: string) => x.trim())
    : [];
  if (colors.length) out.colors = colors;
  return out;
}
async function records() {
  const base = (
    process.env.IMAGE_BACKEND_URL ?? "http://localhost:8790"
  ).replace(/\/$/, "");
  const response = await fetch(`${base}/api/internal/items`, {
    headers: {
      Authorization: `Bearer ${process.env.IMAGE_SERVICE_TOKEN ?? ""}`,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Item search is temporarily unavailable.");
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("Invalid item list");
  return data.map((x: any) => ({
    ...x,
    item_type:
      TYPE_MAP[x.item_type] ??
      (ITEM_TYPES.includes(x.item_type) ? x.item_type : "other"),
  }));
}
export async function search_items(
  raw: SearchArgs,
): Promise<{
  error?: string;
  results?: any[];
  broader_search_available?: boolean;
  hint?: string;
}> {
  const args = cleanSearchArgs(raw);
  if (!args.item_type || !ITEM_TYPES.includes(args.item_type))
    return { error: "item_type is required and must be one of the fixed list" };
  const all = await records();
  const results = rank(all, args)
    .slice(0, 5)
    .map((r: any) => ({
      id: r.id,
      item_type: r.item_type,
      colors: r.colors,
      area: r.area ?? "",
      date: r.found_at.slice(0, 10),
    }));
  return {
    results,
    ...(!results.length && args.area
      ? {
          broader_search_available: true,
          hint: "Ask whether to search all campus areas. Do not broaden without their answer.",
        }
      : {}),
  };
}
export async function get_item(args: { id?: string }) {
  const r = (await records()).find(
    (x: any) => x.id === args?.id && x.system.status === "available",
  );
  if (!r) return { error: "not found" };
  return {
    item: {
      id: r.id,
      category: r.category,
      item_type: r.item_type,
      colors: r.colors,
      brand: r.brand ?? null,
      description: [r.colors.join(" "), r.brand, r.item_type.replace(/_/g, " ")]
        .filter(Boolean)
        .join(" "),
      area: r.area ?? "",
      location_detail: null,
      found_at: r.found_at,
      image_url: "",
    },
  };
}
export async function runTool(name: string, args: any) {
  if (name === "search_items") return search_items(args);
  if (name === "get_item") return get_item(args);
  return { error: "Unknown tool" };
}
export const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "search_items",
      description:
        "Find up to five possible matches. Colors, brand, and synonyms rank results. If there are no local matches, offer a campus-wide search.",
      parameters: {
        type: "object",
        properties: {
          item_type: { type: "string", enum: ITEM_TYPES },
          colors: { type: "array", items: { type: "string", enum: COLORS } },
          brand: { type: "string" },
          keywords: { type: "string" },
          area: { type: "string", enum: AREA_ENUM },
          lost_after: { type: "string" },
          lost_before: { type: "string" },
        },
        required: ["item_type"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_item",
      description:
        "Get a safe summary for a possible match. The app can show a small preview to signed-in searchers; full-size photos and private pickup details require finder-approved access.",
      parameters: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
    },
  },
];
