import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  CircleCheck,
  Clock3,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import "./reportItem.css";
import {BeforeAnalysisCrop,LocationAssist} from "./BeforeAnalysis";
import {loadPhotoDraft,savePhotoDraft,deletePhotoDraft} from "./photoDraft";
import { api, loadDraft, saveDraft, clearDraft, draftKey } from "./api";

// Same campus areas as the agent searches (image-recognition/src/pipeline/areas.ts). Picking one of
// these, rather than typing free text, lets the item show up when an owner searches by area.
const campusAreas = [
  "Woodruff Library",
  "Emory Student Center",
  "DCT",
  "Cox Hall",
  "WoodPEC",
  "Science buildings (MSC, Atwood, PAIS)",
  "Humanities buildings (Callaway, White Hall, Candler Library)",
  "Goizueta Business School",
  "Rollins School of Public Health",
  "Residence halls (Raoul, Hamilton, Turman, Dobbs, Alabama, Clifton Towers, Woodies, Complex, Harris Hall)",
  "The Quad",
  "McDonough Field",
  "Cliff Shuttle / Asbury Circle",
  "Parking decks",
];
const OTHER_AREA = "Other / not sure";

// The agent's item types (docs/foundyou-tool-contract.md), each stored as the photo reader's
// matching type so the agent translates it back. `words` are everyday names that suggest it.
type ItemType = { value: string; label: string; words: string[] };
const typeHints: ItemType[] = [
  {
    value: "earbuds",
    label: "Earbuds",
    words: ["airpods", "buds", "earphones"],
  },
  { value: "headphones", label: "Headphones", words: ["headset", "beats"] },
  {
    value: "phone",
    label: "Phone",
    words: ["iphone", "cell", "mobile", "android", "smartphone"],
  },
  {
    value: "laptop",
    label: "Laptop",
    words: ["macbook", "computer", "chromebook"],
  },
  { value: "tablet", label: "Tablet", words: ["ipad", "kindle", "e-reader"] },
  {
    value: "charger_or_cable",
    label: "Charger or cable",
    words: ["cable", "cord", "adapter", "usb", "plug"],
  },
  { value: "calculator", label: "Calculator", words: ["ti-84", "graphing"] },
  {
    value: "watch",
    label: "Watch",
    words: ["smartwatch", "apple watch", "fitbit"],
  },
  {
    value: "backpack",
    label: "Backpack",
    words: ["bookbag", "bag", "rucksack"],
  },
  {
    value: "tote_bag",
    label: "Tote bag",
    words: ["tote", "shopping bag", "canvas bag"],
  },
  {
    value: "wallet",
    label: "Purse or wallet",
    words: ["purse", "handbag", "card holder"],
  },
  {
    value: "jacket_or_coat",
    label: "Jacket",
    words: ["coat", "raincoat", "windbreaker", "puffer"],
  },
  {
    value: "sweater_or_hoodie",
    label: "Sweater or hoodie",
    words: ["hoodie", "sweatshirt", "jumper", "fleece", "cardigan"],
  },
  { value: "hat", label: "Hat", words: ["cap", "beanie"] },
  { value: "scarf", label: "Scarf", words: [] },
  { value: "gloves", label: "Gloves", words: ["mittens"] },
  { value: "glasses", label: "Glasses", words: ["eyeglasses", "spectacles"] },
  { value: "sunglasses", label: "Sunglasses", words: ["shades"] },
  {
    value: "jewelry",
    label: "Jewelry",
    words: ["ring", "necklace", "bracelet", "earring"],
  },
  { value: "keys", label: "Keys", words: ["key", "keychain", "fob"] },
  {
    value: "student_id",
    label: "ID card",
    words: ["id", "student id", "card", "license", "passport", "lanyard"],
  },
  {
    value: "water_bottle",
    label: "Water bottle",
    words: [
      "bottle",
      "hydro flask",
      "flask",
      "tumbler",
      "mug",
      "cup",
      "stanley",
    ],
  },
  { value: "umbrella", label: "Umbrella", words: [] },
  {
    value: "notebook_or_binder",
    label: "Notebook",
    words: ["binder", "journal", "planner"],
  },
  { value: "book_or_textbook", label: "Textbook", words: ["book", "novel"] },
  { value: "other", label: "Other", words: ["something else"] },
];

// Up to six suggestions: names that start with what was typed come first.
function suggestTypes(query: string, itemTypes: ItemType[]) {
  const q = query.trim().toLowerCase();
  if (!q) return itemTypes.slice(0, 6);
  const score = (t: ItemType) => {
    const label = t.label.toLowerCase();
    if (label.startsWith(q)) return 3;
    if (t.words.some((w) => w.startsWith(q))) return 2;
    if (label.includes(q) || t.words.some((w) => q.includes(w))) return 1;
    return 0;
  };
  return itemTypes
    .map((t) => ({ t, s: score(t) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map((x) => x.t);
}

// What the photo reader sees in the photo (POST /api/items/analyze).
type Analysis = {
  item_type: string;
  item_type_other: string | null;
  colors: string[];
  brand: string | null;
  caption: string;
  taken_at?: string | null;
  analysis_id: string;
};

// The photo's own taken time as the date and time inputs' local values, if it falls in the allowed range.
function whenFromPhoto(takenAt: string | null | undefined) {
  if (!takenAt) return null;
  const d = new Date(takenAt);
  if (Number.isNaN(d.getTime()) || d.getTime() > Date.now()) return null;
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (date < localDate(90)) return null;
  return {
    date,
    time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
  };
}
// Same fixed list as `colors` in docs/foundyou-tool-contract.md, so reports match what the agent searches.
const colors = [
  { name: "black", value: "#17252d" },
  { name: "white", value: "#ffffff" },
  { name: "gray", value: "#89919e" },
  { name: "silver", value: "#c4c9d1" },
  { name: "brown", value: "#7a4b2a" },
  { name: "beige", value: "#e3cfa6" },
  { name: "red", value: "#df3939" },
  { name: "orange", value: "#f58a1f" },
  { name: "yellow", value: "#f5cf2a" },
  { name: "green", value: "#00a66b" },
  { name: "blue", value: "#2465f5" },
  { name: "purple", value: "#8746d8" },
  { name: "pink", value: "#f27bb4" },
  { name: "gold", value: "#c9a227" },
  {
    name: "multicolor",
    value:
      "conic-gradient(#df3939, #f5cf2a, #00a66b, #2465f5, #8746d8, #df3939)",
  },
  {
    name: "clear",
    value:
      "repeating-conic-gradient(#e7ebf0 0% 25%, #ffffff 0% 50%) 50% / 12px 12px",
  },
];

// Everyday color words mapped to the fixed list.
const colorWords: Record<string, string> = {
  grey: "gray",
  charcoal: "gray",
  navy: "blue",
  cobalt: "blue",
  teal: "blue",
  turquoise: "blue",
  sky: "blue",
  maroon: "red",
  burgundy: "red",
  crimson: "red",
  scarlet: "red",
  tan: "beige",
  khaki: "beige",
  cream: "beige",
  ivory: "white",
  olive: "green",
  lime: "green",
  mint: "green",
  violet: "purple",
  lavender: "purple",
  magenta: "pink",
  rose: "pink",
  metallic: "silver",
  rainbow: "multicolor",
  multi: "multicolor",
};

const titleCase = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1);
const swatchFor = (name: string) =>
  colors.find((c) => c.name === name)?.value ?? "#ccc";

// "other_electronics" + "TV" -> "TV"; "water_bottle" -> "Water bottle".
function itemLabel(a: Analysis) {
  const name =
    a.item_type_other ||
    a.item_type
      .replace(/^other_?/, "")
      .replace(/_or_/g, " or ")
      .replace(/_/g, " ") ||
    "Item";
  return titleCase((a.brand ? `${a.brand} ` : "") + name);
}

function colorsFromText(text: string) {
  const found = new Set<string>();
  for (const word of text.toLowerCase().split(/[^a-z]+/)) {
    if (colors.some((c) => c.name === word)) found.add(word);
    else if (colorWords[word]) found.add(colorWords[word]);
  }
  return [...found];
}

// Picks the fixed color closest to a shade chosen in the color picker.
function nearestColor(hex: string) {
  const rgb = (h: string) =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = colors[0].name,
    bestDistance = Infinity;
  for (const c of colors) {
    if (!c.value.startsWith("#")) continue;
    const [r2, g2, b2] = rgb(c.value);
    const distance = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (distance < bestDistance) {
      best = c.name;
      bestDistance = distance;
    }
  }
  return best;
}

// Dates as YYYY-MM-DD in the user's own time zone, which is what <input type="date"> uses.
function localDate(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Full wording for the What we see card: "Found on Friday, November 20 at 2:40 PM".
function describeFound(date: string, time: string) {
  if (!date) return "";
  const when = new Date(`${date}T${time || "12:00"}`);
  const day = when.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const relative =
    date === localDate()
      ? "today, "
      : date === localDate(1)
        ? "yesterday, "
        : "on ";
  const clock = time
    ? ` at ${when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
    : " (time not known)";
  return `Found ${relative}${day}${clock}`;
}

export default function ReportItem() {
  const [restored] = useState(() => loadDraft("report"));
  const restoreSelection = useRef<any>(null);
  const pendingDraft = useRef(restored);
  const [draftNotice, setDraftNotice] = useState(() =>
    Boolean(loadDraft("report")),
  );
  const [photoReadingAvailable,setPhotoReadingAvailable]=useState<boolean|null>(null);
  const [typeList, setTypeList] = useState<ItemType[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [whenConfirmed, setWhenConfirmed] = useState(false);
  const [pickup, setPickup] = useState<string>(restored?.pickup ?? "");
  const fileFingerprint = useRef(restored?.fingerprint ?? "");
  const requestId = useRef(restored?.requestId ?? crypto.randomUUID());
  const loadCatalog = () => {
    setCatalogError("");
    api("/api/items/types")
      .then((x) => {
        setPhotoReadingAvailable(x.photo_reading_available!==false);
        setTypeList(
          x.item_types.map((t: { value: string; label: string }) => ({
            ...t,
            words: typeHints.find((h) => h.value === t.value)?.words ?? [],
          })),
        );
      })
      .catch(() =>
        setCatalogError(
          "Item types could not be loaded. Retry before submitting.",
        ),
      );
  };
  useEffect(loadCatalog, []);
  const [readVersion, setReadVersion] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const selectionSequence = useRef(0);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisFailed, setAnalysisFailed] = useState(false);
  const [editingColors, setEditingColors] = useState(false);
  const [itemType, setItemType] = useState<ItemType | null>(
    restored?.itemType ?? null,
  );
  const [editingType, setEditingType] = useState(false);
  const [typeQuery, setTypeQuery] = useState("");
  const [activeType, setActiveType] = useState(0);
  const [colorsEdited, setColorsEdited] = useState(
    Boolean(restored?.colorsEdited),
  );
  const [selectedColors, setSelectedColors] = useState<string[]>(
    restored?.selectedColors ?? [],
  );
  const [colorText, setColorText] = useState<string>(restored?.colorText ?? "");
  const [shade, setShade] = useState("#17252d");
  const [date, setDate] = useState<string>(restored?.date ?? localDate());
  const [time, setTime] = useState<string>(restored?.time ?? "");
  // True while the date and time still come from the photo, so the form can say so.
  const [timeFromPhoto, setTimeFromPhoto] = useState(false);
  const [editingTime, setEditingTime] = useState(false);
  const [area, setArea] = useState<string>(restored?.area ?? "");
  const [locationDetail, setLocationDetail] = useState<string>(
    restored?.locationDetail ?? "",
  );
  const [details, setDetails] = useState<string>(restored?.details ?? "");
  const [sharePreview, setSharePreview] = useState(false);
  const [reportMode,setReportMode]=useState<"collected"|"sighting">(restored?.reportMode??"collected"),[publicListing,setPublicListing]=useState(Boolean(restored?.publicListing)),[serial,setSerial]=useState(restored?.serial??"");
  const [sourcePhoto,setSourcePhoto]=useState<File|null>(null),[cropPending,setCropPending]=useState(false),[keepPhoto,setKeepPhoto]=useState(false),[photoDraftNotice,setPhotoDraftNotice]=useState(""),[photoHint,setPhotoHint]=useState("");
  const sourcePhotoRef=useRef(sourcePhoto);sourcePhotoRef.current=sourcePhoto;
  const convertedTakenAt=useRef<string|null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState("");
  const submitLock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const successCard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!submittedId && (area || locationDetail || details || pickup || photo))
      saveDraft("report", {
        reportMode,publicListing,serial,
        date,
        time,
        area,
        locationDetail,
        details,
        pickup,
        itemType,
        selectedColors,
        colorsEdited,
        colorText,
        requestId: requestId.current,
        fingerprint: fileFingerprint.current,
      });
    else clearDraft("report");
  }, [
    reportMode,publicListing,serial,
    date,
    time,
    area,
    locationDetail,
    details,
    pickup,
    photo,
    itemType,
    selectedColors,
    colorsEdited,
    colorText,
    submittedId,
  ]);

  useEffect(()=>{let active=true;const sequence=selectionSequence.current;void loadPhotoDraft(draftKey("report-photo")).then(d=>{if(!active||!d||selectionSequence.current!==sequence)return;setKeepPhoto(true);convertedTakenAt.current=d.takenAt;setPhotoHint(d.hint);setSourcePhoto(new File([d.source],d.sourceName,{type:d.source.type}));setCropPending(d.cropPending);restoreSelection.current=restored;pendingDraft.current=null;if(d.photo&&!d.cropPending)setPhoto(new File([d.photo],d.photoName??"restored-item.jpg",{type:d.photo.type}));setPhotoDraftNotice("Your photo and text draft were restored from this device. Confirm the found time; a fresh AI preview may be needed.");}).catch(()=>{});return()=>{active=false;};},[]);
  useEffect(()=>{if(!keepPhoto||!sourcePhoto||submittedId)return;void savePhotoDraft(draftKey("report-photo"),{source:sourcePhoto,sourceName:sourcePhoto.name,photo:photo??undefined,photoName:photo?.name,cropPending,takenAt:convertedTakenAt.current,hint:photoHint,expires:Date.now()+86400000}).catch(e=>setPhotoDraftNotice(e.message));},[keepPhoto,sourcePhoto,photo,cropPending,photoHint,submittedId]);
  // Bring the confirmation into view once the report is saved.
  useEffect(() => {
    if (submittedId)
      successCard.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }, [submittedId]);

  // Clears everything so the finder can report another item.
  function resetForm() {
    void deletePhotoDraft(draftKey("report-photo")).catch(()=>{});
    setSourcePhoto(null);setCropPending(false);setKeepPhoto(false);setPhotoDraftNotice("");setPhotoHint("");setSerial("");setReportMode("collected");setPublicListing(false);
    pendingDraft.current = null;
    restoreSelection.current = null;
    fileFingerprint.current = "";
    selectionSequence.current++;
    setSelecting(false);
    clearDraft("report");
    requestId.current = crypto.randomUUID();
    setDraftNotice(false);
    setWhenConfirmed(false);
    setPickup("");
    setSharePreview(false);
    setPhoto(null);
    setAnalysis(null);
    setAnalyzing(false);
    setAnalysisFailed(false);
    setEditingColors(false);
    setColorsEdited(false);
    setSelectedColors([]);
    setColorText("");
    setItemType(null);
    setEditingType(false);
    setTypeQuery("");
    setDate(localDate());
    setTime("");
    setTimeFromPhoto(false);
    setEditingTime(false);
    setArea("");
    setLocationDetail("");
    setDetails("");
    setMessage("");
    setSubmittedId("");
    submitLock.current = false;
    if (fileInput.current) fileInput.current.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // Read the photo as soon as it's chosen, so the finder only checks and corrects the result.
  useEffect(() => {
    if (!photo || photoReadingAvailable===null) return;
    const controller = new AbortController();
    const draft = restoreSelection.current;
    restoreSelection.current = null;
    setAnalysis(null);
    setAnalysisFailed(false);
    setAnalyzing(true);
    setColorsEdited(Boolean(draft?.colorsEdited));
    setEditingColors(false);
    setSelectedColors(draft?.selectedColors ?? []);
    setColorText(draft?.colorText ?? "");
    setItemType(draft?.itemType ?? null);
    setEditingType(false);
    setTypeQuery("");
    setEditingTime(false);
    // A new photo replaces any date taken from the previous one.
    setTimeFromPhoto((wasFromPhoto) => {
      if (wasFromPhoto) {
        setDate(localDate());
        setTime("");
      }
      return false;
    });
    if (!photoReadingAvailable) {
      const when=whenFromPhoto(convertedTakenAt.current);if(when&&!draft){setDate(when.date);setTime(when.time);setTimeFromPhoto(true);}
      setAnalysisFailed(true);
      setAnalyzing(false);
      setEditingColors(true);
      setEditingType(true);
      setEditingTime(true);
      return;
    }
    const form = new FormData();
    form.append("photo", photo);
    api("/api/items/analyze", {
      method: "POST",
      body: form,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data || !Array.isArray(data.colors))
          throw new Error("Analysis failed");
        setWhenConfirmed(false);
        setAnalysis(data);
        setSelectedColors(
          draft?.colorsEdited ? draft.selectedColors : data.colors,
        );
        const when = whenFromPhoto(data.taken_at??convertedTakenAt.current);
        if (when && !draft) {
          setDate(when.date);
          setTime(when.time);
          setTimeFromPhoto(true);
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Photo analysis failed:", error);
        setAnalysisFailed(true);
        setEditingColors(true);
        setEditingType(true);
        setEditingTime(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setAnalyzing(false);
      });
    return () => controller.abort();
  }, [photo, readVersion, photoReadingAvailable]);

  const textColors = colorsFromText(colorText);
  const shownColors = [...new Set([...selectedColors, ...textColors])];
  const editColors = (update: (current: string[]) => string[]) => {
    setColorsEdited(true);
    setSelectedColors(update);
  };
  const addColors = (names: string[]) => {
    if (names.length)
      editColors((current) => [...new Set([...current, ...names])]);
  };
  const toggleColor = (name: string) =>
    editColors((current) =>
      current.includes(name)
        ? current.filter((c) => c !== name)
        : [...current, name],
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || submittedId || selecting) return;
    if (!photo || !photo.type.startsWith("image/")) {
      setMessage("Please add a photo of the item.");
      return;
    }
    if (photo.size === 0 || photo.size > 15 * 1024 * 1024) {
      setMessage("Choose a non-empty photo under 15 MB.");
      return;
    }
    if (!analysis && (!itemType || !shownColors.length)) {
      setMessage(
        "Choose an item type and at least one color for a manual report.",
      );
      return;
    }
    if (!whenConfirmed) {
      setMessage("Please confirm when you found the item.");
      setEditingTime(true);
      return;
    }
    if (!area || !date) {
      setMessage("Please choose where and when you found it.");
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setMessage("");
    const detail = locationDetail.trim();
    // "Woodruff Library, 2nd floor" is the format the photo reader matches to a campus area.
    const location =
      area === OTHER_AREA
        ? detail || OTHER_AREA
        : detail
          ? `${area}, ${detail}`
          : area;
    // Only send colors the finder changed or picked; otherwise the photo reader keeps the AI's colors.
    const sendColors =
      (colorsEdited || analysisFailed || textColors.length > 0) &&
      shownColors.length > 0;
    try {
      const form = new FormData();
      form.append("photo", photo);
      if (analysis?.analysis_id)
        form.append("analysis_id", analysis.analysis_id);
      form.append(
        "report",
        JSON.stringify({
          ...(sendColors ? { colors: shownColors } : {}),
          ...(itemType ? { item_type: itemType.value } : {}),
          report_mode:reportMode,public_listing:publicListing,serial_number:serial.trim(),
          share_preview: sharePreview,
          color_description: colorText.trim(),
          // A missing time stays unknown rather than becoming an invented noon timestamp.
          found_at: time ? new Date(`${date}T${time}`).toISOString() : date,
          location,
          pickup_location: pickup.trim(),
          details: details.trim(),
        }),
      );
      const item = await api("/api/items", {
        method: "POST",
        body: form,
        headers: { "Idempotency-Key": requestId.current },
      });
      if (typeof item?.id !== "string") throw new Error("Submission failed");
      clearDraft("report");
      await deletePhotoDraft(draftKey("report-photo")).catch(()=>{});
      setSubmittedId(item.id);
    } catch (error) {
      submitLock.current = false;
      setMessage((error as Error).message + " Your details are still here.");
    } finally {
      setSubmitting(false);
    }
  }

  // Cancel puts back what the AI detected and drops the "Changed by you" badge.
  const cancelType = () => {
    setItemType(null);
    setEditingType(false);
    setTypeQuery("");
    setActiveType(0);
  };
  const cancelColors = () => {
    setSelectedColors(analysis?.colors ?? []);
    setColorText("");
    setColorsEdited(false);
    setEditingColors(false);
  };

  const suggestions = suggestTypes(typeQuery, typeList);
  const chooseType = (type: ItemType) => {
    if (!type) return;
    setItemType(type);
    setEditingType(false);
    setTypeQuery("");
    setActiveType(0);
    setMessage("");
    // Nothing fit, so keep the finder's own words in the note for keyword matching.
    const words = typeQuery.trim();
    if (
      type.value === "other" &&
      words &&
      !details.toLowerCase().includes(words.toLowerCase())
    ) {
      setDetails((current) =>
        current.trim()
          ? `It's a ${words}. ${current.trim()}`
          : `It's a ${words}.`,
      );
    }
  };
  const typeEditor = (
    <div className="report-type-editor">
      <label className="report-type-label" htmlFor="found-type">
        What is it?
      </label>
      <input
        id="found-type"
        className="report-color-text report-type-input"
        autoComplete="off"
        maxLength={60}
        role="combobox"
        aria-expanded={true}
        aria-controls="found-type-options"
        aria-autocomplete="list"
        aria-activedescendant={
          suggestions.length
            ? `found-type-${suggestions[activeType]?.value}`
            : undefined
        }
        value={typeQuery}
        placeholder="Start typing, e.g., iPad, AirPods, hoodie"
        onChange={(event) => {
          setTypeQuery(event.target.value);
          setActiveType(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveType((i) =>
              Math.min(i + 1, Math.max(suggestions.length - 1, 0)),
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveType((i) => Math.max(i - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            chooseType(
              suggestions[activeType] ??
                typeList.find((t) => t.value === "other")!,
            );
          } else if (event.key === "Escape" && analysis) cancelType();
        }}
      />
      {catalogError && (
        <p role="alert">
          {catalogError}{" "}
          <button type="button" onClick={loadCatalog}>
            Retry item types
          </button>
        </p>
      )}
      <ul
        id="found-type-options"
        role="listbox"
        className="report-type-options"
      >
        {suggestions.map((type, index) => (
          <li
            key={type.value}
            id={`found-type-${type.value}`}
            role="option"
            aria-selected={index === activeType}
            className={index === activeType ? "is-active" : ""}
            onMouseDown={(event) => {
              event.preventDefault();
              chooseType(type);
            }}
            onMouseEnter={() => setActiveType(index)}
          >
            {type.label}
          </li>
        ))}
        {typeList.length > 0 && suggestions.length === 0 && (
          <li
            role="option"
            aria-selected={true}
            className="is-active report-type-other"
            onMouseDown={(event) => {
              event.preventDefault();
              chooseType(typeList.find((t) => t.value === "other")!);
            }}
          >
            No exact match. Use <strong>Other</strong> and keep “
            {typeQuery.trim()}” in your note
          </li>
        )}
      </ul>
      {analysis && (
        <div className="report-editor-actions">
          <button type="button" className="report-ai-edit" onClick={cancelType}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );

  const timeEditor = (
    <div className="report-time-editor">
      <span className="report-type-label" id="found-when-label">
        When did you find it?
      </span>
      <div
        className="report-days"
        role="group"
        aria-labelledby="found-when-label"
      >
        {[
          ["Today", localDate()],
          ["Yesterday", localDate(1)],
        ].map(([label, value]) => (
          <button
            key={label}
            type="button"
            className={`report-day${date === value ? " is-selected" : ""}`}
            aria-pressed={date === value}
            onClick={() => {
              setDate(value);
              if (timeFromPhoto) setTime("");
              setTimeFromPhoto(false);
              setWhenConfirmed(false);
              setMessage("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="report-when-inputs">
        <label>
          <span>Date</span>
          <input
            type="date"
            required
            value={date}
            min={localDate(90)}
            max={localDate()}
            onChange={(event) => {
              setDate(event.target.value);
              if (timeFromPhoto) setTime("");
              setTimeFromPhoto(false);
              setWhenConfirmed(false);
            }}
          />
        </label>
        <label>
          <span>Time (optional)</span>
          <input
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              setTimeFromPhoto(false);
              setWhenConfirmed(false);
            }}
          />
        </label>
      </div>
      <button
        type="button"
        className="fy-btn fy-btn-secondary"
        onClick={() => {
          if (
            date &&
            date >= localDate(90) &&
            date <= localDate() &&
            (!time || new Date(`${date}T${time}`).getTime() <= Date.now())
          ) {
            setWhenConfirmed(true);
            setEditingTime(false);
            setMessage("");
          }
        }}
      >
        Use this found date and time
      </button>
    </div>
  );

  const colorEditor = (
    <div className="report-color-editor">
      <div className="report-colors">
        {colors.map((item) => (
          <button
            key={item.name}
            type="button"
            className={`report-color${selectedColors.includes(item.name) ? " is-selected" : ""}`}
            style={{ background: item.value }}
            title={titleCase(item.name)}
            aria-label={titleCase(item.name)}
            aria-pressed={selectedColors.includes(item.name)}
            onClick={() => {
              toggleColor(item.name);
              setMessage("");
            }}
          />
        ))}
      </div>
      <div className="report-color-extra">
        <label className="report-shade" title="Pick the exact shade">
          <input
            type="color"
            value={shade}
            aria-label="Pick the exact shade"
            onChange={(event) => {
              setShade(event.target.value);
              addColors([nearestColor(event.target.value)]);
            }}
          />
          <span>Exact shade</span>
        </label>
        <input
          className="report-color-text"
          value={colorText}
          maxLength={100}
          onChange={(event) => setColorText(event.target.value)}
          onBlur={() => addColors(textColors)}
          placeholder="Describe it (optional), e.g., navy with white stripes"
          aria-label="Describe the color"
        />
      </div>
      {analysis && (
        <div className="report-editor-actions">
          <button
            type="button"
            className="fy-btn fy-btn-primary report-editor-done"
            onClick={() => {
              addColors(textColors);
              setEditingColors(false);
            }}
          >
            Done
          </button>
          <button
            type="button"
            className="report-ai-edit"
            onClick={cancelColors}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="report-page">
      <header className="fy-header">
        <div className="fy-header-inner report-header-inner">
          <a className="fy-logo" href="/">
            <span className="fy-logo-icon">
              <Search size={19} strokeWidth={2.4} aria-hidden="true" />
            </span>
            FoundYou
          </a>
          <a className="fy-back-link" href="/account/reports">
            My reports
          </a>
        </div>
      </header>
      <main className="report-layout">
        <aside className="report-upload">
          <div className="report-upload-content">
          <div
            className={`report-photo-ring fy-rise${preview ? " has-photo" : ""}`}
          >
            <div className="report-photo-circle">
              {preview ? (
                <img src={preview} alt="Selected found item" />
              ) : (
                <Camera size={38} strokeWidth={1.7} aria-hidden="true" />
              )}
            </div>
          </div>
          <h2 className="fy-rise fy-delay-1">
            {photo ? "Photo added" : "Start with a photo"}
          </h2>
          <p className="fy-rise fy-delay-1">
            We’ll work out what the item is and its colors, so you only need to
            check them.
          </p>
          <input
            ref={fileInput}
            className="report-file"
            type="file"
            accept="image/*,.heic,.heif"
            aria-label="Upload a photo of the item"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (!file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) {
                setMessage("Please choose an image file.");
                event.target.value = "";
                return;
              }
              if (!file.size || file.size > 15 * 1024 * 1024) {
                setMessage("Choose a non-empty photo under 15 MB.");
                return;
              }
              const sequence = ++selectionSequence.current;
              setSelecting(true);
              try {
                convertedTakenAt.current=null;
                setMessage("Preparing the photo…");const body=new FormData();body.append("photo",file);
                const prepared=await api("/api/items/prepare",{method:"POST",body,signal:AbortSignal.timeout(30000)});
                if(sequence!==selectionSequence.current)return;
                const bytes=Uint8Array.from(atob(prepared.jpeg),c=>c.charCodeAt(0));
                const usable=new File([bytes],file.name.replace(/\.[^.]+$/,".jpg"),{type:"image/jpeg"});convertedTakenAt.current=prepared.taken_at;
                setPhotoHint(prepared.location_hint?`Photo metadata suggests ${prepared.location_hint.area}. A photo location may differ from where you found the item; confirm the area below.`:"");
                if(prepared.location_hint)setArea(prepared.location_hint.area);
                const hash = await crypto.subtle.digest(
                  "SHA-256",
                  await file.arrayBuffer(),
                );
                if (sequence !== selectionSequence.current) return;
                const fingerprint = [...new Uint8Array(hash)]
                  .map((x) => x.toString(16).padStart(2, "0"))
                  .join("");
                restoreSelection.current =
                  fingerprint === fileFingerprint.current
                    ? pendingDraft.current
                    : null;
                pendingDraft.current = null;
                if (fingerprint !== fileFingerprint.current)
                  requestId.current = crypto.randomUUID();
                fileFingerprint.current = fingerprint;
                setWhenConfirmed(false);
                setPhoto(null);setAnalysis(null);setAnalyzing(false);setSourcePhoto(usable);setCropPending(true);
                setMessage("");
              } catch (error) {
                if(sequence===selectionSequence.current)setMessage(error instanceof Error ? error.message : "This file could not be read. Export it as JPEG and try again.");
              } finally {
                if (sequence === selectionSequence.current) setSelecting(false);
              }
            }}
          />
          <button
            className="fy-btn fy-btn-primary report-add-photo fy-rise fy-delay-2"
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={Boolean(submittedId) || submitting || selecting}
          >
            <Upload size={15} aria-hidden="true" />
            {photo ? "Change Photo" : "Add Photo"}
          </button>
          <p className="report-privacy">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              If you choose to share a preview, signed-in searchers can see it. Full-size photos
              and pickup details unlock after claim approval. Avoid including ID numbers or bystanders.
            </span>
          </p>
          </div>
        </aside>
        <section className="report-details">
          <h1 className="fy-rise">Check the details</h1>
          <p className="report-description fy-rise fy-delay-1">
            Choose the object before photo reading, check the result, then confirm where and when you found it.
          </p>
          {photoDraftNotice&&<p role="status" className="report-status-note">{photoDraftNotice}</p>}
          <div className="report-draft-option">
            <label className="report-check"><input type="checkbox" checked={keepPhoto} disabled={Boolean(submittedId)} onChange={e=>{setKeepPhoto(e.target.checked);if(!e.target.checked){void deletePhotoDraft(draftKey("report-photo")).catch(()=>{});setPhotoDraftNotice("Saved photo removed from this device.");}}}/><span><strong>Save this photo draft on this device</strong><small>Recover your unfinished report after a refresh. Available for 24 hours; avoid shared devices.</small></span></label>
          </div>
          {sourcePhoto&&cropPending&&<BeforeAnalysisCrop file={sourcePhoto} onCommit={(file,cropped)=>{if(sourcePhotoRef.current!==sourcePhoto)return;requestId.current=crypto.randomUUID();setCropPending(false);setPhoto(file);setWhenConfirmed(false);setPhotoDraftNotice(cropped?"The cropped image will be analyzed and saved.":"");}} onCancel={()=>{setCropPending(false);setSourcePhoto(null);setPhoto(null);void deletePhotoDraft(draftKey("report-photo")).catch(()=>{});}}/>}
          {photoHint&&<p role="status" className="report-status-note">{photoHint}</p>}
          {draftNotice && (
            <p className="draft-notice">
              Your unfinished text was restored. If no saved photo appears, reselect it. Confirm the found date.{" "}
              <button
                type="button"
                onClick={() => {
                  clearDraft("report");
                  resetForm();
                }}
              >
                Discard draft
              </button>
            </p>
          )}
          <form
            className="fy-rise fy-delay-2"
            onSubmit={submit}
            onChange={() => {
              if (!submittedId) setMessage("");
            }}
          >
            <fieldset
              disabled={submitting || Boolean(submittedId)}
              className="report-form-fields"
            >
              <fieldset className="report-row report-ai" aria-busy={analyzing}>
                <legend>
                  <Sparkles size={13} aria-hidden="true" /> What we see
                </legend>
                {!photo && (
                  <div className="report-ai-empty">
                    <p>Add a photo and we’ll fill this in for you.</p>
                    <button
                      type="button"
                      className="fy-btn fy-btn-secondary"
                      onClick={() => fileInput.current?.click()}
                    >
                      <Upload size={15} aria-hidden="true" />
                      Add Photo
                    </button>
                  </div>
                )}
                {analyzing && (
                  <div className="report-ai-loading" role="status">
                    <span className="report-ai-spinner" aria-hidden="true" />
                    <span>Reading your photo…</span>
                  </div>
                )}
                {analysis && !analyzing && (
                  <div className="report-ai-result">
                    <p className="report-ai-label">
                      {itemType ? itemType.label : itemLabel(analysis)}
                      {itemType && (
                        <span className="report-ai-edited">Changed by you</span>
                      )}
                    </p>
                    <div className="report-ai-colors" aria-label="Colors">
                      {shownColors.map((name) => (
                        <span key={name} className="report-ai-color">
                          <span
                            style={{ background: swatchFor(name) }}
                            aria-hidden="true"
                          />
                          {titleCase(name)}
                        </span>
                      ))}
                      {colorsEdited && (
                        <span className="report-ai-edited">Changed by you</span>
                      )}
                    </div>
                    <p className="report-ai-caption">
                      {itemType || colorsEdited
                        ? `${shownColors.join(" ")} ${itemType?.label ?? itemLabel(analysis)}`
                        : analysis.caption}
                    </p>
                    {analysis.taken_at && (
                      <p className="report-hint">
                        Photo taken at{" "}
                        {new Date(analysis.taken_at).toLocaleString()}. This may
                        differ from when you found the item.
                      </p>
                    )}
                    <p className="report-ai-when">
                      <Clock3 size={15} aria-hidden="true" />
                      <span>
                        {whenConfirmed
                          ? describeFound(date, time)
                          : "Please confirm when you found it."}
                      </span>
                      {timeFromPhoto && (
                        <span className="report-ai-edited">
                          From your photo
                        </span>
                      )}
                    </p>
                    <div className="report-ai-edit-row">
                      {!editingType && (
                        <button
                          type="button"
                          className="report-ai-edit"
                          onClick={() => setEditingType(true)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Edit item type
                        </button>
                      )}
                      {!editingColors && (
                        <button
                          type="button"
                          className="report-ai-edit"
                          onClick={() => setEditingColors(true)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Edit colors
                        </button>
                      )}
                      {!editingTime && (
                        <button
                          type="button"
                          className="report-ai-edit"
                          onClick={() => setEditingTime(true)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          {whenConfirmed ? "Edit time" : "Confirm found date"}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {analysisFailed && !analyzing && (
                  <p className="report-ai-failed">
                    {photoReadingAvailable === false
                      ? "Automatic photo reading is not configured. Pick the item type and colors, and describe the item below."
                      : "We couldn’t read this photo. Pick the colors yourself, and describe the item below."}
                  </p>
                )}
                {photo && !analyzing && details.trim() && (
                  <div className="report-ai-note" aria-live="polite">
                    <span className="report-ai-edited">Your note</span>
                    <p>{details.trim()}</p>
                  </div>
                )}
                {analysisFailed && !analyzing && itemType && (
                  <p className="report-hint">
                    Item type: <strong>{itemType.label}</strong>{" "}
                    <button
                      type="button"
                      className="report-link-button"
                      onClick={() => setEditingType(true)}
                    >
                      Change
                    </button>
                  </p>
                )}
                {photo && !analyzing && (
                  <button
                    type="button"
                    className="report-ai-edit"
                    onClick={() => {
                      restoreSelection.current = {
                        itemType,
                        colorsEdited,
                        selectedColors,
                        colorText,
                      };
                      setReadVersion((v) => v + 1);
                    }}
                  >
                    Read photo again
                  </button>
                )}
                {photo && !analyzing && editingType && typeEditor}
                {photo && !analyzing && editingTime && timeEditor}
                {photo && !analyzing && editingColors && colorEditor}
                {photo && !analyzing && editingColors && (
                  <p className="report-hint" aria-live="polite">
                    {shownColors.length ? (
                      <>
                        Matched as:{" "}
                        <strong>{shownColors.map(titleCase).join(", ")}</strong>
                      </>
                    ) : (
                      "No color picked yet"
                    )}
                  </p>
                )}
              </fieldset>

              <div className="report-card">
                <label className="report-label" htmlFor="found-details">
                  Anything we got wrong or missed? (optional)
                </label>
                <textarea
                  id="found-details"
                  value={details}
                  maxLength={2000}
                  onChange={(event) => setDetails(event.target.value)}
                  placeholder="e.g., Has a crack in the corner. Use Edit item type above to change what it is."
                />
                <p className="report-hint">
                  {details.trim()
                    ? "Added to “What we see” above. It’s saved with the report, so owners can match on it."
                    : "Your note appears in “What we see” above and is saved with the report."}
                </p>
              </div>

              <div>
                <div className="report-card">
                  <label className="report-label" htmlFor="found-area">
                    Where did you find it?
                  </label>
                  <div className="report-location">
                    <MapPin size={17} aria-hidden="true" />
                    <select
                      id="found-area"
                      required
                      value={area}
                      onChange={(event) => setArea(event.target.value)}
                    >
                      <option value="" disabled>
                        Choose a campus area
                      </option>
                      {campusAreas.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                      <option value={OTHER_AREA}>{OTHER_AREA}</option>
                    </select>
                  </div>
                  <input
                    className="report-location-detail"
                    aria-label="More detail about where you found it (optional)"
                    maxLength={120}
                    value={locationDetail}
                    onChange={(event) => setLocationDetail(event.target.value)}
                    placeholder={
                      area === OTHER_AREA
                        ? "Where was it? e.g., Oxford Road bus stop"
                        : "More detail (optional), e.g., 2nd floor"
                    }
                  />
                  {!submittedId&&<LocationAssist onArea={setArea}/>}
                </div>
              </div>

              <div className="report-card">
                <label className="report-label" htmlFor="pickup-location">
                  Where is it being held now? (optional)
                </label>
                <input
                  id="pickup-location"
                  className="report-text-input"
                  maxLength={200}
                  value={pickup}
                  onChange={(e) => setPickup(e.target.value)}
                  placeholder="e.g., Woodruff Library front desk"
                />
                <p className="report-hint">
                  The pickup location is shared only after you approve a claim.
                  You can update it from My reports.
                </p>
              </div>
            </fieldset>
            {!submittedId&&<div className="report-card report-options">
              <label className="report-field" htmlFor="report-mode"><span>How did you find it?</span><select id="report-mode" value={reportMode} onChange={e=>{setReportMode(e.target.value as "collected"|"sighting");requestId.current=crypto.randomUUID();}}><option value="collected">I collected the item</option><option value="sighting">I saw it, but did not collect it</option></select></label>
              {reportMode==='sighting'&&<p className="report-hint">This is a sighting. No claim or pickup is arranged until someone records collection.</p>}
              <label className="report-field" htmlFor="private-serial"><span>Private serial number <small>(optional)</small></span><input id="private-serial" maxLength={80} value={serial} onChange={e=>setSerial(e.target.value)}/></label>
              <a className="report-tool-link" href="/community/tools" target="_blank" rel="noopener noreferrer">Open serial scanner & pickup tools <ArrowUpRight size={14} aria-hidden="true"/></a>
            </div>}
            {!submittedId&&<div className="report-card report-sharing">
              <h2 className="report-section-title">Choose what to share</h2>
              <p className="report-hint">Both options are off by default. Your private identifying details stay protected.</p>
              <label className="report-check"><input type="checkbox" checked={sharePreview} onChange={e=>setSharePreview(e.target.checked)}/><span><strong>Show a small photo preview to signed-in searchers</strong><small>The photo is screened first. You can crop or cover details in My reports before sharing. The full photo stays private.</small></span></label>
              <label className="report-check"><input type="checkbox" checked={publicListing} onChange={e=>setPublicListing(e.target.checked)}/><span><strong>Share a summary in the public community feed</strong><small>Only type, colours, campus area and day are public. Photos, private notes and serial numbers are excluded.</small></span></label>
            </div>}
            {submittedId ? (
              <div ref={successCard} className="report-success" role="status">
                <CircleCheck
                  size={40}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="report-success-icon"
                />
                <div className="report-success-body">
                  <h2>Thanks, your report is saved!</h2>
                  <p>Photos are screened for privacy and inappropriate content before appearing in search. Uncertain photos wait for staff review.</p>
                  <p>
                    After screening approval, the owner can find this{" "}
                    <strong>
                      {itemType
                        ? itemType.value === "other"
                          ? "item"
                          : itemType.label.toLowerCase()
                        : analysis
                          ? analysis.brand
                            ? itemLabel(analysis)
                            : itemLabel(analysis).toLowerCase()
                          : "item"}
                    </strong>
                    {area && area !== OTHER_AREA ? (
                      <>
                        {" "}
                        when they search for things lost near{" "}
                        <strong>{area}</strong>
                      </>
                    ) : (
                      " when they search"
                    )}
                    . You can update the pickup location in My reports.
                    Open Messages to review private claims and reply.
                  </p>
                  {details.trim() && (
                    <div className="report-success-note">
                      <span>Your note was saved with it</span>
                      <p>{details.trim()}</p>
                    </div>
                  )}
                  <div className="report-success-actions">
                    <button
                      type="button"
                      className="fy-btn fy-btn-primary"
                      onClick={resetForm}
                    >
                      <Plus size={17} aria-hidden="true" />
                      Report another item
                    </button>
                    <a className="fy-btn fy-btn-secondary" href="/account/reports">
                      My reports — edit and share preview
                    </a>
                  </div>
                  <p className="report-success-ref">
                    Reference number: {submittedId}
                  </p>
                </div>
              </div>
            ) : (
              <button
                className="fy-btn fy-btn-primary report-submit"
                type="submit"
                disabled={submitting || analyzing || selecting}
              >
                {submitting
                  ? "Submitting…"
                  : analyzing
                    ? "Reading your photo…"
                    : "Submit found item"}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            )}
            {message && (
              <p className="report-message" role="status">
                {message}
              </p>
            )}
          </form>
        </section>
      </main>
    </div>
  );
}
