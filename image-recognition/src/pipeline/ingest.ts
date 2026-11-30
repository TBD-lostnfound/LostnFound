import { saveImage, deleteImage, getImage, nextId } from "../store.js";
import {
  CATEGORY_OF,
  type FinderReport,
  type Item,
  type Extraction,
} from "../schema.js";
import { CAMPUS_AREAS } from "./areas.js";
import { normalizePhoto } from "./image.js";
import { postprocess } from "./postprocess.js";
import { extract, PROMPT_VERSION } from "./vision.js";
import { digest, opaque } from "../auth.js";
import {
  readState,
  transaction,
  type State,
  type AnalysisRecord,
} from "../state.js";
import { rank, typeForSearch } from "../../../shared/matching.js";
import {queueSensitive} from "../escalation.js";
import {config} from "../config.js";
export const label = (type: string) =>
  type.replace(/_or_/g, " or ").replace(/_/g, " ");
export const publicItem = (x: Item) => ({
  id: x.id,
  category: x.category,
  item_type: typeForSearch(x.item_type),
  colors: x.colors,
  brand: x.category === "wallets_ids_cards" ? null : x.brand,
  area: x.area ?? "",
  found_at: x.found_at,
  description: [x.colors.join(" "), x.category === "wallets_ids_cards" ? null : x.brand, label(typeForSearch(x.item_type))]
    .filter(Boolean)
    .join(" "),
  image_url: "",
});
export function notify(s: State) {
  for (const search of s.searches.filter((x) => x.alerts)) {
    const matches = rank(s.items.filter(i=>!i.deletion_pending&&(!config.safetyEnabled||i.photo_safety?.status==="approved")), { ...search, colors: search.colors });
    for (const item of matches) {
      if (
        item.owner_id === search.userId ||
        s.alerts.some((a) => a.searchId === search.id && a.itemId === item.id)
      )
        continue;
      const alertId=opaque();
      s.alerts.push({
        id: alertId,
        userId: search.userId,
        searchId: search.id,
        itemId: item.id,
        read: false,
        createdAt: new Date().toISOString(),
      });
      const user=s.users.find(u=>u.id===search.userId);
      if(user?.campusEmail&&user.preferences?.matches)s.mailJobs.push({id:`match/${alertId}`,userId:user.id,claimId:"",kind:"matches",searchId:search.id,itemId:item.id,alertId,created:Date.now(),retryAt:Date.now(),attempts:0});
    }
  }
  // Bound the inbox without losing deduplication for searches: only retain searches/items within policy below.
}
export function applyReport(item: Item, report: FinderReport) {
  item.finder_report = report;
  if (report.share_preview !== undefined) item.preview_hidden = !report.share_preview;
  item.found_at = report.found_at;
  item.pickup_location = item.custody && !item.custody.releasedAt ? item.custody.desk : report.pickup_location ?? "";
  const location = report.location.toLowerCase();
  item.area =
    CAMPUS_AREAS.find(
      (a) =>
        location === a.toLowerCase() ||
        location.startsWith(`${a.toLowerCase()},`),
    ) ?? null;
  const x = item.original_ai ? postprocess(item.original_ai) : null;
  item.item_type = report.item_type ?? x?.item_type ?? item.item_type;
  item.category = CATEGORY_OF[item.item_type];
  item.item_type_other =
    x && x.item_type === item.item_type ? x.item_type_other : null;
  item.colors = report.colors ?? x?.colors ?? item.colors;
  item.color_primary = item.colors[0] ?? null;
  // Public descriptions consistently reflect confirmed fields; the full AI caption remains private.
  item.caption = [
    `${item.colors.join(" ")} ${item.brand ?? ""} ${item.item_type_other ?? label(item.item_type)}.`
      .replace(/\s+/g, " ")
      .trim(),
    report.color_description,
    report.details,
  ]
    .filter(Boolean)
    .join(" ");
  item.system.time_source = "finder";
  item.system.location_source = "finder";
  item.system.found_lat = null;
  item.system.found_lng = null;
}
export async function ingestPhoto(
  photo: Buffer,
  userId: string,
  requestId: string,
  report: FinderReport,
  analysisId?: string,
): Promise<Item> {
  const jpeg = await normalizePhoto(photo);
  const fingerprint = digest(jpeg.toString("base64") + JSON.stringify(report));
  const existing = (await readState()).items.find(
    (x) => x.owner_id === userId && x.request_id === requestId,
  );
  if (existing) {
    if (existing.request_fingerprint !== fingerprint)
      throw new Error(
        "This submission was already saved with different details. Check My reports before editing it.",
      );
    return existing;
  }
  let cached: AnalysisRecord | undefined;
  if (analysisId) {
    cached = (await readState()).analyses.find(
      (x) =>
        x.id === analysisId &&
        x.userId === userId &&
        x.expires > Date.now() &&
        x.photoHash === digest(jpeg.toString("base64")),
    );
    if (!cached)
      throw new Error(
        "The photo preview expired or changed. Read the photo again before submitting.",
      );
  }
  // A failed preview is a genuine manual fallback; submission never retries a paid call.
  if (!cached && (!report.item_type || !report.colors?.length))
    throw new Error(
      "Choose an item type and at least one color for a manual report.",
    );
  const x = cached ? postprocess(cached.extraction) : null;
  const id = await nextId();
  const item: Item = {
    id,
    owner_id: userId,
    request_id: requestId,
    request_fingerprint: fingerprint,
    revision: 1,
    photo_safety:config.safetyEnabled?{status:"pending",regions:[],textRegions:0,reason:"Awaiting automatic privacy and content screening.",checkedAt:""}:undefined,
    image_url: await saveImage(id, jpeg),
    found_at: report.found_at,
    area: null,
    category: CATEGORY_OF[report.item_type ?? x!.item_type],
    item_type: report.item_type ?? x!.item_type,
    item_type_other: null,
    colors: report.colors ?? x!.colors,
    color_primary: null,
    pattern: x?.pattern ?? null,
    materials: x?.materials ?? [],
    brand: x?.brand ?? null,
    model: x?.model ?? null,
    distinguishing_marks: x?.distinguishing_marks ?? [],
    detected_text: x?.detected_text ?? [],
    caption: "",
    search_terms: x?.search_terms ?? [],
    analysis_status: cached ? "complete" : "pending",
    analysis_attempts: 0,
    analysis_retry_at: Date.now() + 60000,
    ...(cached
      ? {
          original_ai: cached.extraction,
          analysis_meta: {
            model: cached.model,
            latency_ms: cached.latency_ms,
            cost_usd: cached.cost_usd,
          },
        }
      : {}),
    system: {
      found_lat: null,
      found_lng: null,
      location_source: "finder",
      time_source: "finder",
      observations: x?.observations ?? "",
      brand_evidence: x?.brand_evidence ?? null,
      status: "available",
      created_at: new Date().toISOString(),
      extraction: {
        model: cached?.model ?? "awaiting analysis",
        prompt_version: PROMPT_VERSION,
        latency_ms: cached?.latency_ms ?? 0,
        cost_usd: cached?.cost_usd ?? null,
      },
    },
  };
  applyReport(item, report);
  try {
    const saved = await transaction((s) => {
      const duplicate = s.items.find(
        (v) => v.owner_id === userId && v.request_id === requestId,
      );
      if (duplicate) {
        if (duplicate.request_fingerprint !== fingerprint)
          throw new Error(
            "This submission was already saved with different details. Check My reports before editing it.",
          );
        return duplicate;
      }
      s.items.push(item);
      queueSensitive(s,item);
      notify(s);
      return item;
    });
    if (saved.id !== id) await deleteImage(id);
    return saved;
  } catch (e) {
    await deleteImage(id).catch(() => {});
    throw e;
  }
}
// Durable retry queue. A lease prevents multiple Cloud Run instances processing the same job.
export async function processOneAnalysis(forUserId?: string) {
  const lease = opaque();
  const job = await transaction((s) => {
    const x = s.items.find(
      (i) =>
        i.analysis_status === "pending" &&
        (!forUserId || i.owner_id === forUserId) &&
        i.system.status === "available" &&
        (i.analysis_attempts ?? 0) < 3 &&
        (i.analysis_retry_at ?? 0) <= Date.now() &&
        (i.analysis_lease_until ?? 0) <= Date.now(),
    );
    if (!x) return null;
    x.analysis_lease = lease;
    x.analysis_lease_until = Date.now() + 120000;
    x.analysis_attempts = (x.analysis_attempts ?? 0) + 1;
    return structuredClone(x);
  });
  if (!job) return false;
  try {
    const bytes = await getImage(`${job.id}.jpg`);
    if (!bytes) throw new Error("Missing photo");
    const vision = await extract(bytes);
    await transaction((s) => {
      const current = s.items.find(
        (i) => i.id === job.id && i.analysis_lease === lease,
      );
      if (!current) return;
      current.original_ai = vision.extraction;
      const x = postprocess(vision.extraction);
      current.pattern = x.pattern;
      current.materials = x.materials;
      current.brand = x.brand;
      current.model = x.model;
      current.distinguishing_marks = x.distinguishing_marks;
      current.search_terms = x.search_terms;
      current.detected_text = x.detected_text;
      current.analysis_status = "complete";
      current.system.extraction = {
        model: vision.model,
        prompt_version: PROMPT_VERSION,
        latency_ms: vision.latency_ms,
        cost_usd: vision.cost_usd,
      };
      current.analysis_lease_until = 0;
      current.analysis_lease = undefined;
      /* Manual facts stay authoritative. */ if (current.finder_report)
        applyReport(current, current.finder_report);
      notify(s);
    });
  } catch {
    await transaction((s) => {
      const current = s.items.find(
        (i) => i.id === job.id && i.analysis_lease === lease,
      );
      if (!current) return;
      current.analysis_status =
        (current.analysis_attempts ?? 0) >= 3 ? "failed" : "pending";
      current.analysis_retry_at = Date.now() + 300000;
      current.analysis_lease_until = 0;
      current.analysis_lease = undefined;
    });
  }
  return true;
}
