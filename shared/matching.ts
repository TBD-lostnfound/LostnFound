export const TYPE_MAP: Record<string, string> = {
  charger_or_cable: "charger",
  smartwatch_or_tracker: "watch",
  wallet: "purse_or_wallet",
  handbag_or_purse: "purse_or_wallet",
  card_holder_or_lanyard: "id_card",
  student_id: "id_card",
  gov_id_or_passport: "id_card",
  payment_card: "id_card",
  other_card: "id_card",
  jacket_or_coat: "jacket",
  notebook_or_binder: "notebook",
  book_or_textbook: "textbook",
  mug_or_tumbler: "water_bottle",
};
const synonyms: Record<string, string> = {
  airpods: "earbuds",
  earphones: "earbuds",
  bookbag: "backpack",
  rucksack: "backpack",
  ipad: "tablet",
  macbook: "laptop",
  hoodie: "sweater",
  sweatshirt: "sweater",
  navy: "blue",
  grey: "gray",
  maroon: "red",
  binder: "notebook",
  tumbler: "bottle",
};
const searchable = new Set([
  "earbuds",
  "headphones",
  "phone",
  "laptop",
  "tablet",
  "charger",
  "calculator",
  "watch",
  "backpack",
  "tote_bag",
  "purse_or_wallet",
  "jacket",
  "sweater_or_hoodie",
  "hat",
  "scarf",
  "gloves",
  "glasses",
  "sunglasses",
  "jewelry",
  "keys",
  "id_card",
  "water_bottle",
  "umbrella",
  "notebook",
  "textbook",
  "other",
]);
export const typeForSearch = (value: string) =>
  TYPE_MAP[value] ?? (searchable.has(value) ? value : "other");
export const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => synonyms[w] ?? w);
export interface Criteria {
  item_type?: string;
  colors?: string[];
  brand?: string;
  keywords?: string;
  area?: string;
  lost_after?: string;
}
export function rank<
  T extends {
    id: string;
    item_type: string;
    colors: string[];
    brand: string | null;
    caption: string;
    area: string | null;
    found_at: string;
    system: { status: string };
    finder_report?:{report_mode?:string};
    deletion_pending?: boolean;
    photo_safety?: {status:string};
  },
>(items: T[], args: Criteria) {
  const after = args.lost_after ? Date.parse(args.lost_after) : NaN;
  const dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(args.lost_after??"");
  const day = dateOnly ? args.lost_after! : Number.isNaN(after)
    ? ""
    : new Date(after).toLocaleDateString("en-CA", {
        timeZone: "America/New_York",
      });
  return items
    .filter(
      (x) =>
        x.system.status === "available" && x.finder_report?.report_mode!=="sighting" && !x.deletion_pending && (!x.photo_safety || x.photo_safety.status==="approved") &&
        typeForSearch(x.item_type) === typeForSearch(args.item_type ?? "") &&
        (!args.area || x.area === args.area) &&
        (Number.isNaN(after) ||
          (/^\d{4}-\d{2}-\d{2}$/.test(x.found_at)
            ? x.found_at >= day
            : dateOnly ? new Date(x.found_at).toLocaleDateString("en-CA",{timeZone:"America/New_York"})>=day : Date.parse(x.found_at) >= after)),
    )
    .map((item) => {
      const have = new Set(words(item.caption));
      let score =
        item.colors.filter((c) => args.colors?.includes(c)).length * 3;
      if (args.brand && item.brand?.toLowerCase() === args.brand.toLowerCase())
        score += 3;
      for (const w of new Set(words(args.keywords ?? "")))
        if (have.has(w)) score += 2;
      return { item, score };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        Date.parse(b.item.found_at) - Date.parse(a.item.found_at) ||
        a.item.id.localeCompare(b.item.id),
    )
    .map((x) => x.item);
}
