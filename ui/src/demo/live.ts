// Bridge between the demo pages and the real FoundYou backend.
// Real: reported items and their photos (anyone's reports, stored on the server).
// Demo: who is signed in (one of two shared demo accounts) and everything done with an account,
// which stays in this browser tab (see store.ts).
import { refreshSession, session } from "../api";
import { update, type Category, type Item } from "./store";

export type DemoRole = "student" | "admin";

/** Is the backend running in demo mode? Null if it can't be reached (the demo then runs on made-up data only). */
export async function backendDemoMode(): Promise<boolean | null> {
  try { return Boolean((await refreshSession() as { demo?: boolean }).demo); } catch { return null; }
}

/** Switch the real backend session to a demo account, so the Found form and assistant work as that person. */
export async function startDemoSession(role: DemoRole) {
  const r = await fetch("/api/account/auth/demo", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Demo sign-in is unavailable.");
  await refreshSession();
}

export async function endDemoSession() {
  if (!session().user) return;
  await fetch("/api/account/logout", { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": session().csrf ?? "" } }).catch(() => {});
  await refreshSession().catch(() => {});
}

// Real item types grouped into the demo's simpler categories.
export const CATEGORY: Record<string, Category> = {
  wallet: "wallet", card_holder_or_lanyard: "wallet", payment_card: "wallet", handbag_or_purse: "bag",
  student_id: "id", gov_id_or_passport: "id", other_card: "id",
  phone: "phone", laptop: "laptop", tablet: "laptop", earbuds: "earbuds", headphones: "earbuds", keys: "keys",
  backpack: "bag", tote_bag: "bag", gym_or_duffel_bag: "bag", laptop_sleeve: "bag", pouch_or_pencil_case: "bag",
  water_bottle: "bottle", mug_or_tumbler: "bottle", umbrella: "umbrella",
};
export const categoryOf = (itemType: string): Category => CATEGORY[itemType] ?? "other";
const SENSITIVE = new Set(["student_id", "gov_id_or_passport", "other_card", "payment_card", "wallet", "phone", "laptop"]);

/** Every real report gets a stable drop-off code made from its id, so the Found form and check-in agree. */
export function dropOffCode(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `F-${String(1000 + (h % 9000))}`;
}

type PublicItem = { id: string; item_type: string; colors: string[]; brand?: string | null; area: string; found_at: string; description: string };

function toDemoItem(x: PublicItem, mine: boolean): Item {
  const words = x.description || x.item_type.replace(/_/g, " ");
  return {
    id: x.id, code: dropOffCode(x.id), real: true,
    title: words.charAt(0).toUpperCase() + words.slice(1),
    category: CATEGORY[x.item_type] ?? "other", colors: x.colors ?? [],
    foundArea: x.area || "Other", foundDetail: "", foundAt: (x.found_at || new Date().toISOString()).slice(0, 10),
    stage: "reported", sensitive: SENSITIVE.has(x.item_type), questions: [], reportedByMe: mine, finderNotes: [],
    photoUrl: `/api/items/${encodeURIComponent(x.id)}/preview`,
  };
}

/** Load real reports and add any new ones to this tab's demo data. Items already there keep their demo progress. */
export async function syncRealItems() {
  const all: PublicItem[] = await fetch("/api/items", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : []));
  const mine = new Set<string>();
  try {
    const dash = await fetch("/api/account/dashboard", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null));
    for (const it of dash?.items ?? []) mine.add(it.id);
  } catch { /* not signed in: nothing is "mine" */ }
  update((d) => {
    const known = new Set(d.items.map((i) => i.id));
    for (const x of all) if (!known.has(x.id)) d.items.unshift(toDemoItem(x, mine.has(x.id)));
    for (const it of d.items) if (it.real && mine.has(it.id)) it.reportedByMe = true;
    d.live = true;
  });
}
