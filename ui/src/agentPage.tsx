import { useEffect, useRef, useState } from "react";
import {
  Search,
  Backpack,
  MapPin,
  ShieldCheck,
  Sparkles,
  SendHorizontal,
} from "lucide-react";
import "./agentPage.css";
import { api, loadDraft, saveDraft, clearDraft, session } from "./api";
import { useAccountLink } from "./accountLink";
import { categories } from "./categories";

// Public fields returned by the agent's get_item tool.
type FoundItem = {
  id: string;
  item_type: string;
  colors: string[];
  area: string;
  found_at: string;
  image_url?: string;
  preview_url?: string;
  description?: string;
  brand?: string | null;
  location_detail?: string | null;
  pickup_location?: string;
  photo_access?: "granted" | "approval_required";
};

type Message = {
  role: "user" | "assistant";
  text: string;
  items?: FoundItem[];
};

type RawMessage = {
  role: string;
  content: string | null;
  [key: string]: unknown;
};

type ReportSummary = {
  color: { label: string; swatch: string } | null;
  location: string | null;
};

// Load item photos through the website proxy in both local and cloud deployments.
function itemPhoto(url: string | undefined, id: string) {
  try {
    if (!url || !/^item_(?:\d+|[a-f0-9-]{36})$/.test(id)) return undefined;
    const parsed = new URL(url, window.location.origin);
    if (parsed.origin !== window.location.origin || parsed.search || parsed.hash) return undefined;
    return [ `/images/${id}.jpg`, `/api/items/${id}/preview` ].includes(parsed.pathname)
      ? parsed.pathname : undefined;
  } catch {
    return undefined;
  }
}

// Demo mode: "This might be mine" hands the match and what the person told the assistant to the demo
// account, where the lost and found admin checks it with them (see ui/src/demo/ClaimHandoff.tsx).
function claimLink(itemId: string, itemType: string, args: Record<string, unknown> | null) {
  const q = new URLSearchParams({ item: itemId, type: String(args?.item_type ?? itemType) });
  if (typeof args?.area === "string" && args.area) q.set("area", args.area);
  if (typeof args?.lost_after === "string") q.set("when", args.lost_after);
  if (typeof args?.keywords === "string" && args.keywords) q.set("details", args.keywords);
  return `/demo/claim?${q}`;
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function AgentPage() {
  const demo = Boolean((session() as { demo?: boolean }).demo);
  const account = useAccountLink();
  const categoryId = new URLSearchParams(window.location.search).get(
    "category",
  );
  const category =
    categories.find(({ id }) => id === categoryId) ?? categories[0];
  const CategoryIcon = category.icon;

  const [restored] = useState(() => {
    const draft = loadDraft("chat");
    return draft?.categoryId === categoryId ? draft : null;
  });
  const [messages, setMessages] = useState<Message[]>(restored?.messages ?? []);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<RawMessage[]>(restored?.history ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searchArgs, setSearchArgs] = useState<Record<string, unknown> | null>(
    null,
  );
  const [alerts, setAlerts] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [broaden, setBroaden] = useState(false);
  useEffect(() => {
    if (messages.length || history.length)
      saveDraft("chat", { messages, history, categoryId, searchArgs });
    else clearDraft("chat");
  }, [messages, history, searchArgs, categoryId]);
  const [reportSummary, setReportSummary] = useState<ReportSummary>({
    color: null,
    location: null,
  });
  const [details, setDetails] = useState<FoundItem[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [detailViews, setDetailViews] = useState<Record<string, FoundItem>>({});
  const [detailIssues, setDetailIssues] = useState<Record<string, string>>({});
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRetry, setDetailRetry] = useState(0);
  useEffect(() => {
    setDetailViews({}); setDetailIssues({});
    if (!details.length) { setDetailLoading(false); return; }
    const controller = new AbortController();
    setDetailLoading(true);
    // Resolve photo permissions for the signed-in viewer, never from AI text or saved drafts.
    Promise.all(details.map(async item => {
      try { return {id: item.id, item: await api(`/api/items/${encodeURIComponent(item.id)}`, {signal: controller.signal}) as FoundItem}; }
      catch (error) { return {id: item.id, error: (error as Error).message}; }
    })).then(results => {
      if (controller.signal.aborted) return;
      const views: Record<string, FoundItem> = {}, issues: Record<string, string> = {};
      for (const result of results) {
        if (result.item) views[result.id] = result.item;
        else issues[result.id] = result.error ?? "This item could not be loaded.";
      }
      setDetailViews(views); setDetailIssues(issues); setDetailLoading(false);
    });
    return () => controller.abort();
  }, [details, detailRetry]);
  const allMatches = [
    ...new Map(
      messages.flatMap((m) => m.items ?? []).map((item) => [item.id, item]),
    ).values(),
  ];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (details.length && !dialog.open) dialog.showModal();
    if (!details.length && dialog.open) dialog.close();
  }, [details]);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const handleBack = () => {
    window.location.assign("/lost/category");
  };

  const handleSend = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || busy) return;

    setBusy(true);
    setError("");
    setInput("");

    setMessages((current) => [...current, { role: "user", text }]);

    const nextHistory: RawMessage[] = [
      ...history,
      {
        role: "user",
        content:
          history.length === 0 && categoryId
            ? `Selected category: ${category.label}.\n${text}`
            : text,
      },
    ];

    try {
      const data = await api("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: nextHistory,
        }),
      });

      // Keep the complete assistant/tool history for subsequent turns.
      setHistory([...nextHistory, ...data.newMessages]);

      // Show the latest actual search criteria, including an intentionally omitted area.
      const searches = data.toolCalls.filter(
        (call: { name: string }) => call.name === "search_items",
      );
      const search = searches[searches.length - 1];
      if (search) {
        const args = search.arguments;
        setSearchArgs(args);
        setSavedNotice("");
        setBroaden(Boolean(search.result?.broader_search_available));
        const colors: string[] = Array.isArray(args.colors) ? args.colors : [];
        const swatches = colors.flatMap((c) =>
          c === "multicolor" ? ["red", "gold", "green", "blue"] : [c],
        );
        setReportSummary({
          color: colors.length
            ? {
                label: colors.map(capitalize).join(", "),
                swatch:
                  swatches.length === 1
                    ? swatches[0]
                    : `linear-gradient(90deg, ${swatches.join(", ")})`,
              }
            : null,
          location: args.area || "All campus areas",
        });
      }

      const items: FoundItem[] = data.toolCalls
        .filter(
          (call: { name: string; result?: { item?: FoundItem } }) =>
            call.name === "get_item" && call.result?.item,
        )
        .map((call: { result: { item: FoundItem } }) => call.result.item);

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: data.reply,
          items,
        },
      ]);
    } catch (reason) {
      // Keep the technical details in the console and show a plain message.
      console.error("Agent chat failed:", reason);
      setError(
        "We couldn't reach the FoundYou Agent. Please try again in a moment.",
      );

      // Restore an unsuccessful message so it can be retried.
      setMessages((current) => current.slice(0, -1));
      setInput(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agent-page">
      <header className="fy-header agent-header">
        <div className="fy-header-inner">
          <a href="/" className="fy-logo">
            <span className="fy-logo-icon">
              <Search size={19} strokeWidth={2.4} aria-hidden="true" />
            </span>
            FoundYou
          </a>

          <ol className="fy-progress" aria-label="Step 2 of 3">
            <li className="done" />
            <li className="done" />
            <li />
          </ol>

          <button type="button" className="fy-back-link" onClick={handleBack}>
            Back
          </button>
        </div>
      </header>

      <div className="agent-layout">
        <aside className="agent-sidebar" aria-label="Your report so far">
          <a href={account.href}>{account.label}</a>
          <button
            type="button"
            onClick={() => {
              clearDraft("chat");
              setMessages([]);
              setHistory([]);
              setSearchArgs(null);
              setBroaden(false);
              setReportSummary({ color: null, location: null });
            }}
          >
            Clear this search and draft
          </button>
          {searchArgs && (
            <div className="save-search">
              <label>
                <input
                  type="checkbox"
                  checked={alerts}
                  onChange={(e) => setAlerts(e.target.checked)}
                />{" "}
                Alert me inside FoundYou when matches arrive
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api("/api/account/searches", {
                      method: "POST",
                      body: JSON.stringify({ ...searchArgs, alerts }),
                    });
                    setSavedNotice(
                      "Search saved. Check My items for matches and alerts.",
                    );
                  } catch (e) {
                    setSavedNotice((e as Error).message);
                  }
                }}
              >
                Save this search
              </button>
              <p role="status">{savedNotice}</p>
            </div>
          )}
          {broaden && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                handleSend("Yes, search all campus areas for the same item.")
              }
            >
              Search all campus areas
            </button>
          )}
          <h2 className="agent-sidebar-title">Your report so far</h2>

          <div className="agent-summary">
            <div className="agent-summary-row">
              <span className="agent-summary-icon highlighted">
                <CategoryIcon size={18} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <div>
                <div className="agent-summary-value">{category.label}</div>
                <div className="agent-summary-label">Category</div>
              </div>
            </div>

            <div className="agent-summary-row">
              <span
                className={`agent-color-swatch ${
                  reportSummary.color ? "" : "empty"
                }`}
                style={
                  reportSummary.color
                    ? { background: reportSummary.color.swatch }
                    : undefined
                }
                aria-hidden="true"
              />
              <div>
                <div
                  className={`agent-summary-value ${
                    reportSummary.color ? "" : "empty"
                  }`}
                >
                  {reportSummary.color?.label ?? "Not yet known"}
                </div>
                <div className="agent-summary-label">Colors searched</div>
              </div>
            </div>

            <div className="agent-summary-row">
              <span className="agent-summary-icon">
                <MapPin size={18} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <div>
                <div
                  className={`agent-summary-value ${
                    reportSummary.location ? "" : "empty"
                  }`}
                >
                  {reportSummary.location ?? "Not yet known"}
                </div>
                <div className="agent-summary-label">Area searched</div>
              </div>
            </div>
          </div>

          <p className="agent-privacy-note">
            <ShieldCheck size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>
              FoundYou helps you compare possible matches. It does not determine
              ownership.
            </span>
          </p>
        </aside>

        <main className="agent-chat">
          <div className="agent-chat-header">
            <span className="agent-avatar large">
              <Sparkles size={19} aria-hidden="true" />
            </span>
            <div>
              <div className="agent-name">FoundYou Agent</div>
              <div className="agent-status">
                <span className="agent-status-dot" aria-hidden="true" />
                {busy ? "Searching reports…" : "Ready for your description"}
              </div>
            </div>
          </div>

          <div className="agent-messages" aria-live="polite">
            {messages.length === 0 && (
              <p className="agent-empty-state">
                Describe what you lost — color, any unique details, and where
                you last had it — and the agent will search reports. If the
                location or time is unknown, say so.
              </p>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`agent-message ${message.role}`}>
                {message.role === "assistant" && (
                  <span className="agent-avatar" aria-hidden="true" />
                )}

                <div className="agent-message-content">
                  <p className="agent-bubble">{message.text}</p>

                  {message.items?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="agent-match-card"
                      onClick={() => setDetails([item])}
                    >
                      <span className="agent-match-image">
                        <Backpack
                          size={24}
                          strokeWidth={1.4}
                          aria-hidden="true"
                        />
                      </span>

                      <span className="agent-match-text">
                        <span className="agent-match-title">
                          {capitalize(item.colors.join(" "))}{" "}
                          {item.item_type.replaceAll("_", " ")}
                        </span>

                        <span className="agent-match-detail">
                          {item.area || "Location not recorded"}
                          {" · "}
                          {item.found_at
                            ? item.found_at.slice(0, 10)
                            : "Date not recorded"}
                        </span>
                      </span>

                      <span className="agent-match-badge">Possible match</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {busy && (
              <div className="agent-message assistant" role="status">
                <span className="agent-avatar" aria-hidden="true" />
                <p className="agent-bubble agent-typing">
                  <span className="agent-sr-only">Searching reports…</span>
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                </p>
              </div>
            )}

            {error && (
              <p role="alert" className="agent-error">
                {error}
              </p>
            )}

            <div ref={endRef} />
          </div>

          <form
            className="agent-input-bar"
            onSubmit={(event) => {
              event.preventDefault();
              handleSend();
            }}
          >
            <label className="agent-sr-only" htmlFor="agent-input">
              Type your answer
            </label>

            <input
              id="agent-input"
              className="agent-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your answer…"
              autoComplete="off"
              disabled={busy}
            />

            <button
              type="submit"
              className="agent-send-button"
              aria-label="Send"
              disabled={busy || !input.trim()}
            >
              <SendHorizontal size={18} aria-hidden="true" />
            </button>
          </form>

          <div className="agent-see-all">
            <button
              type="button"
              className="agent-see-all-button"
              disabled={allMatches.length === 0}
              onClick={() => setDetails(allMatches)}
            >
              Review matches shown in this chat
            </button>
          </div>
        </main>
      </div>
      <dialog
        ref={dialogRef}
        className="agent-detail-dialog"
        aria-labelledby="match-details-title"
        onClose={() => setDetails([])}
      >
        <h2 id="match-details-title">Possible matches</h2>
        <p>
          {demo
            ? "Compare the details and photo preview. If one looks like yours, tap This might be mine. The lost and found admin checks it with you before you collect it."
            : "Compare the item details and small photo preview. Use Request return to send identifying details that are not visible in the preview. The finder reviews your claim before arranging a return."}
        </p>
        {detailLoading && <p role="status">Loading item photo and details…</p>}
        {details.map((summary) => {
          const view = detailViews[summary.id];
          const item = view ?? summary;
          const fullPhoto = itemPhoto(view?.image_url, summary.id);
          const previewPhoto = itemPhoto(view?.preview_url, summary.id);
          const photo = fullPhoto || previewPhoto;
          const previewOnly = Boolean(photo && !fullPhoto);
          const issue = detailIssues[summary.id];
          return (
          <article key={item.id}>
            {photo && !issue && <img className={previewOnly ? "agent-preview-photo" : undefined} src={photo}
              alt={`${previewOnly ? "Small preview of " : ""}${item.item_type.replaceAll("_", " ")}`} loading="lazy"
              onError={() => setDetailIssues(current => ({...current, [item.id]: "The photo could not be loaded. Please try again."}))} />}
            {!detailLoading && view?.photo_access === "approval_required" && <p className="agent-photo-notice">{previewPhoto ? "Small previews help you recognize an item." : "The finder has not shared a preview."} The full-size photo, private report details, and pickup location unlock after the finder approves your claim.</p>}
            {issue && <p role="alert">{issue}</p>}
            {issue && <button type="button" onClick={() => setDetailRetry(value => value + 1)}>Retry item photo</button>}
            <h3>{capitalize(item.colors.join(" "))} {item.item_type.replaceAll("_", " ")}</h3>
            <p>{item.description || "No description recorded."}</p>
            <p>Location: {item.location_detail || item.area || "Not recorded"}</p>
            <p>Found: {item.found_at?.slice(0, 10) || "Not recorded"}</p>
            {item.brand && <p>Brand: {item.brand}</p>}
            {view?.pickup_location && <p>Pickup: {view.pickup_location}</p>}
            <p>Reference: {item.id}</p>
            {demo
              ? <a className="fy-btn fy-btn-primary" href={claimLink(item.id, item.item_type, searchArgs)}>This might be mine</a>
              : <a className="fy-btn fy-btn-primary" href={`/account/messages/pending?claim=${encodeURIComponent(item.id)}`}>Request return</a>}
          </article>
          );
        })}
        <button
          type="button"
          className="fy-btn fy-btn-primary"
          onClick={() => dialogRef.current?.close()}
        >
          Close
        </button>
      </dialog>
    </div>
  );
}
