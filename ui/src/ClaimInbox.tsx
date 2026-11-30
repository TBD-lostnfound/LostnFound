import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { api } from "./api";
import type { Claim, Item } from "./accountTypes";
import { claimPath, claimSection, dashboardPath, messageSections, type MessageSection } from "./dashboardViews";
import { ConversationTools, PickupPanel, type ContactState } from "./ConversationTools";
type Message = { id: string; sequence: number; text: string; createdAt: string; isMine: boolean; senderRole: string };
type Thread = ContactState & { peerReadThrough?: number; peerReadAt?: string | null; peerTyping?: boolean; peerTypingUntil?: number; claimId: string; status: string; canReply: boolean; closedReason: string | null; messages: Message[]; hasOlder?: boolean; hasNewer?: boolean };
type Draft = { text: string; clientId: string };
const title = (claim: Claim) => claim.item ?
  `${claim.item.colors.join(" ")} ${claim.item.item_type.replace(/_/g, " ")}` : "Item no longer available";
const date = (value: string) => new Date(value).toLocaleString();
export default function ClaimInbox({ claims, view, busy, onAction, onRefresh, onError, onView }: {
  claims: Claim[]; view: MessageSection; busy: boolean;
  onAction: (path: string, method?: string, body?: unknown) => Promise<boolean>;
  onRefresh: () => Promise<void>; onError: (value: string) => void; onView: (item: Item) => void;
}) {
  const params = new URLSearchParams(location.search);
  const report = params.get("report");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(params.get("thread") ?? "");
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newBelow, setNewBelow] = useState(false);
  const sendingRef = useRef(false), bottom = useRef<HTMLDivElement>(null);
  const typingSent = useRef(0), typingActive = useRef(false);
  const cache = useRef(new Map<string, Thread>());
  const historyBox = useRef<HTMLDivElement>(null), composer = useRef<HTMLTextAreaElement>(null);
  const historyRequest = useRef<AbortController | null>(null);
  const scrollAdjustment = useRef<{ id: string; height: number; top: number } | null>(null);
  const stickToBottom = useRef(true), focusAfterSend = useRef(false);
  const merge = useCallback((next: Thread, older = false) => {
    const previous = cache.current.get(next.claimId);
    const messages = [...new Map([...(previous?.messages ?? []), ...next.messages].map(m => [m.id, m])).values()]
      .sort((a, b) => a.sequence - b.sequence);
    const result = { ...(older && previous ? previous : next), messages,
      hasOlder: older || !previous ? Boolean(next.hasOlder) : previous.hasOlder };
    cache.current.set(next.claimId, result);
    return result;
  }, []);
  const visible = claims.filter(c => claimSection(c) === view && (!report || c.itemId === report) &&
    (filter === "all" || (filter === "received" ? c.isFinder : !c.isFinder)))
    .sort((a, b) => (b.lastMessage?.createdAt ?? b.createdAt).localeCompare(a.lastMessage?.createdAt ?? a.createdAt));
  const claim = visible.find(c => c.id === selected);
  const selectedVisible = Boolean(claim);
  const selectedClaim = claims.find(c => c.id === selected);
  const movedClaim = selectedClaim && claimSection(selectedClaim) !== view ? selectedClaim : null;
  const current = thread?.claimId === selected ? thread : null;
  const draft = drafts[selected]?.text ?? "";
  useEffect(() => { stickToBottom.current = true; setNewBelow(false); }, [selected]);
  useEffect(() => {
    if (movedClaim) return;
    if (!visible.some(c => c.id === selected)) setSelected(visible[0]?.id ?? "");
  }, [claims, filter, selected, report, view, movedClaim]);
  const choose = (id: string) => {
    setSelected(id);
    const query = new URLSearchParams(location.search);
    query.set("thread", id);
    history.replaceState(null, "", `${dashboardPath("messages", view)}?${query}`);
  };
  useEffect(() => {
    if (!selected || !selectedVisible) return;
    const controller = new AbortController();
    let loading = false, seen = 0;
    setError("");
    setLoadingOlder(false);
    const load = async () => {
      if (loading || controller.signal.aborted || document.visibilityState === "hidden") return;
      loading = true;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const last = cache.current.get(selected)?.messages.at(-1)?.sequence;
        const next: Thread = await api(`/api/account/claims/${selected}/messages${last ? `?after=${last}` : ""}`, { signal });
        if (controller.signal.aborted) return;
        const combined = merge(next);
        setThread(combined);
        setError("");
        const through = combined.messages.at(-1)?.sequence ?? 0;
        if (through > seen && document.hasFocus() && stickToBottom.current && !next.hasNewer) {
          await api(`/api/account/claims/${selected}/messages/read`, { method: "POST",
            body: JSON.stringify({ through }), signal });
          seen = through;
          await onRefresh();
        }
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally { loading = false; }
    };
    void load();
    const timer = window.setInterval(load, 3000);
    document.addEventListener("visibilitychange", load);
    return () => { controller.abort(); historyRequest.current?.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [selected, selectedVisible, revision, onRefresh, merge]);
  useEffect(() => {
    if (stickToBottom.current) bottom.current?.scrollIntoView({ block: "nearest" });
    else setNewBelow(true);
  }, [selected, current?.messages.at(-1)?.sequence]);
  useLayoutEffect(() => {
    const before = scrollAdjustment.current, box = historyBox.current;
    if (before?.id === selected && box) box.scrollTop = before.top + box.scrollHeight - before.height;
    scrollAdjustment.current = null;
  }, [selected, current?.messages[0]?.sequence]);
  useEffect(() => {
    if (!sending && focusAfterSend.current) { composer.current?.focus(); focusAfterSend.current = false; }
  }, [sending]);
  async function loadOlder() {
    const first = current?.messages[0]?.sequence;
    if (!first || loadingOlder) return;
    const controller = new AbortController(); historyRequest.current = controller;
    setLoadingOlder(true); setError("");
    try {
      const next: Thread = await api(`/api/account/claims/${selected}/messages?before=${first}`,
        { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (controller.signal.aborted) return;
      const box = historyBox.current;
      if (box) scrollAdjustment.current = { id: selected, top: box.scrollTop, height: box.scrollHeight };
      stickToBottom.current = false;
      setThread(merge(next, true));
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoadingOlder(false); }
  }
  // Refresh summaries even when no conversation is selected. No background/hidden polling.
  useEffect(() => {
    let pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try { await onRefresh(); } catch (e) { onError((e as Error).message); }
      finally { pending = false; }
    };
    const timer = window.setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [onRefresh, onError]);
  const signalTyping = useCallback((value: boolean) => {
    if (!selected) return;
    const now = Date.now();
    if (value && now - typingSent.current < 3000) return;
    if (!value && !typingActive.current) return;
    typingSent.current = now; typingActive.current = value;
    void api(`/api/account/claims/${selected}/typing`, { method: "POST", body: JSON.stringify({ typing: value }), signal: AbortSignal.timeout(5000) }).catch(() => {});
  }, [selected]);
  useEffect(() => {
    const stop = () => { if (document.visibilityState === "hidden") signalTyping(false); };
    document.addEventListener("visibilitychange", stop);
    return () => { signalTyping(false); typingSent.current = 0; document.removeEventListener("visibilitychange", stop); };
  }, [signalTyping]);
  async function send(event: FormEvent) {
    event.preventDefault();
    const message = drafts[selected];
    if (!message?.text.trim() || !current?.canReply || sendingRef.current) return;
    sendingRef.current = true; setSending(true); setError("");
    try {
      signalTyping(false);
      await api(`/api/account/claims/${selected}/messages`, { method: "POST",
        body: JSON.stringify({ text: message.text, clientId: message.clientId }), signal: AbortSignal.timeout(15000) });
      setDrafts(previous => ({ ...previous, [selected]: { text: "", clientId: crypto.randomUUID() } }));
      stickToBottom.current = true; setNewBelow(false); focusAfterSend.current = true;
      setRevision(v => v + 1);
      await onRefresh();
    } catch (e) {
      setError((e as Error).message); // Keep text and clientId so Retry cannot duplicate a saved send.
    } finally { setSending(false); sendingRef.current = false; }
  }
  const changeStatus = useCallback(async (action: string) => {
    if (await onAction(`/api/account/claims/${selected}`, "PATCH", { action })) setRevision(v => v + 1);
  }, [selected, onAction]);
  return <section className="claim-inbox" aria-labelledby="inbox-heading">
    <div className="inbox-heading"><h2 id="inbox-heading">{messageSections[view].label}</h2>
      {report && <a href={dashboardPath("messages", view)}>Show all {messageSections[view].label.toLowerCase()}</a>}
    </div>
    <p>{messageSections[view].description}</p>
    <p className="conversation-hint">Only the claimant, finder, and configured campus staff can see a conversation. Messaging does not approve ownership or unlock photos.</p>
    {movedClaim && <p className="dashboard-moved" role="status">This conversation is now in {messageSections[claimSection(movedClaim)].label}. <a href={claimPath(movedClaim)}>Open conversation</a></p>}
    <div className="inbox-filters" aria-label="Filter conversations">
      {[['all', 'All'], ['received', 'On my reports'], ['sent', 'My claims']].map(([value, label]) =>
        <button key={value} disabled={sending} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>
    {!visible.length ? <div className="account-card inbox-empty"><MessageCircle aria-hidden="true" />
      <h3>{filter === "all" && !report ? messageSections[view].empty : "No conversations match this filter."}</h3>
      <p>Choose another section above, or use Request return on a possible match to start a claim.</p>
    </div> : <div className="inbox-layout">
      <div className="thread-list" role="group" aria-label="Claim conversations">
        {visible.map(c => <button className={`thread-choice${selected === c.id ? " selected" : ""}`}
          key={c.id} onClick={() => choose(c.id)} disabled={sending} aria-pressed={selected === c.id}>
          <span className="thread-title">{title(c)}{c.unreadCount > 0 && <span className="unread-badge">{c.unreadCount} new</span>}</span>
          <span>{c.isFinder ? "On your report" : "Your claim"} · {c.status}</span>
          <small>{c.lastMessage?.text ?? "Claim submitted — you can ask for more details."}</small>
        </button>)}
      </div>
      <section className="conversation" aria-label="Selected conversation">
        {claim && <>
          <header><h3>{title(claim)}</h3><p>{claim.isFinder ? "Speaking with a claimant" : "Speaking with the finder"} · {current?.status ?? claim.status}</p>
            <small>Item reference: {claim.itemId}</small></header>
          {claim.staffManaged && <p className="conversation-hint">This item is held at a campus desk. Staff handle claim decisions and handoff there.</p>}
          {claim.underReview && <p className="conversation-hint">A claim dispute is awaiting staff review. Approval and handoff are paused.</p>}
          {current && <ConversationTools key={selected} claim={claim} state={current} onChange={() => { setRevision(v => v + 1); void onRefresh(); }} />}
          <PickupPanel key={`pickup-${selected}`} claim={claim} restricted={current?.contactRestricted} onChange={() => { setRevision(v => v + 1); void onRefresh(); }} />
          <details className="claim-evidence"><summary>Private identifying details</summary><p className="private-answer">{claim.evidence}</p></details>
          {current?.status === "returned" && current.canReply && <p className="conversation-hint" role="status">Item returned · Your chat stays open. You can keep messaging or revisit it later.</p>}
          {view !== "history" && <div className="account-actions claim-controls">
            {claim.isFinder && !claim.staffManaged && !claim.underReview && claim.status === "pending" && <>
              <button disabled={busy || sending} onClick={() => changeStatus("approve")}>Approve after checking evidence</button>
              <button disabled={busy || sending} onClick={() => changeStatus("reject")}>Reject claim</button></>}
            {claim.isFinder && !claim.staffManaged && !claim.underReview && claim.status === "approved" && <button disabled={busy || sending} onClick={() => changeStatus("returned")}>Mark returned manually (without code)</button>}
            {!claim.isFinder && ["approved", "returned"].includes(claim.status) &&
              <button onClick={() => api(`/api/account/claims/${claim.id}/item`).then(x => onView(x.item)).catch(e => onError(e.message))}>View approved photo and pickup location</button>}
          </div>}
          {error && <div className="conversation-error" role="alert"><p>{error}</p><button onClick={() => setRevision(v => v + 1)}>Refresh conversation</button></div>}
          {!current ? <p role="status">Loading conversation…</p> : <>
            <div className="message-history" ref={historyBox} role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions"
              onScroll={e => { const box = e.currentTarget; stickToBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
                if (stickToBottom.current) setNewBelow(false); }}>
              {current.hasOlder && <button type="button" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? "Loading earlier messages…" : "Load earlier messages"}</button>}
              {!current.messages.length && <p className="conversation-hint">No messages yet. Ask about a distinguishing detail or arrange a campus pickup after approval.</p>}
              {current.messages.map(m => <article key={m.id} className={`chat-note${m.isMine ? " mine" : ""}`}>
                <strong>{m.isMine ? "You" : m.senderRole}</strong><p>{m.text}</p>
                <time dateTime={m.createdAt}>{date(m.createdAt)}</time>
                {m.isMine && <small className="read-receipt">{m.sequence <= (current.peerReadThrough ?? 0) ? "Seen" : "Sent"}</small>}
              </article>)}<div ref={bottom} />
            </div>
            {newBelow && <button type="button" onClick={() => { stickToBottom.current = true; setNewBelow(false); bottom.current?.scrollIntoView({ block: "nearest" }); }}>Jump to latest messages</button>}
            {current.hasNewer && <p role="status">Loading the latest replies…</p>}
            {current.canReply && <TypingIndicator until={current.peerTypingUntil ?? 0} />}
            {current.canReply ? <form onSubmit={send} className="message-compose">
              <label htmlFor="claim-message">Message {claim.isFinder ? "the claimant" : "the finder"}</label>
              <textarea id="claim-message" ref={composer} required maxLength={2000} value={draft} disabled={sending} enterKeyHint="send"
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                onBlur={() => signalTyping(false)}
                onChange={e => { setDrafts(previous => ({ ...previous, [selected]: { text: e.target.value, clientId: crypto.randomUUID() } })); signalTyping(Boolean(e.target.value.trim())); }}
                placeholder="Ask a question or reply with more details…" />
              <div><small>Enter sends · Shift+Enter adds a line. Keep passwords and full ID numbers out of messages.</small>
                <button className="fy-btn fy-btn-primary" disabled={sending || !draft.trim()}><Send size={16} aria-hidden="true" />{sending ? "Sending…" : "Send message"}</button></div>
            </form> : <p className="conversation-hint" role="status">{current.closedReason}</p>}
          </>}
        </>}
      </section>
    </div>}
  </section>;
}

function TypingIndicator({ until }: { until: number }) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    setActive(until > Date.now());
    const timer = window.setTimeout(() => setActive(false), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  return active ? <p className="typing-indicator" role="status">The other person is typing…</p> : null;
}
