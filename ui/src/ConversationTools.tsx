import { useState } from "react";
import { api } from "./api";
import type { Claim } from "./accountTypes";
export type ContactState = { canManageContact?: boolean; blockedByMe?: boolean; contactRestricted?: boolean; muted?: boolean; peerVerified?: boolean };
export function ConversationTools({ claim, state, onChange }: { claim: Claim; state: ContactState; onChange: () => void }) {
  const [confirmBlock, setConfirmBlock] = useState(false), [reporting, setReporting] = useState(false), [disputing, setDisputing] = useState(false), [dispute, setDispute] = useState(""), [reason, setReason] = useState("harassment"), [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [error, setError] = useState("");
  async function contact(action: string) { setBusy(true); setError(""); try { await api(`/api/account/claims/${claim.id}/contact`, { method: "POST", body: JSON.stringify({ action }) }); setConfirmBlock(false); onChange(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  return <div className="conversation-tools">
    {state.peerVerified && <p><span className="campus-badge">✓ Campus email verified</span><small> Mailbox control only; ownership still needs checking.</small></p>}
    {state.canManageContact && <>
      <div className="account-actions"><button disabled={busy} onClick={() => void contact(state.muted ? "unmute" : "mute")}>{state.muted ? "Unmute notifications" : "Mute notifications"}</button>
      <button disabled={busy} onClick={() => state.blockedByMe ? void contact("unblock") : setConfirmBlock(true)}>{state.blockedByMe ? "Unblock account" : "Block account"}</button>
      <button disabled={busy} onClick={() => setReporting(v => !v)}>Report conversation</button>
      <button disabled={busy} onClick={() => setDisputing(v => !v)}>Ask staff to review claim</button></div>
      {state.muted && <p className="conversation-hint">Email updates are muted for this conversation. Messages remain available here.</p>}
      {confirmBlock && <div className="contact-confirm"><p>Block this account across all your conversations? Neither person can send messages or arrange pickups with the other. History stays available. This does not change claim approval or photo access.</p>
        <button disabled={busy} onClick={() => void contact("block")}>Confirm block</button> <button onClick={() => setConfirmBlock(false)}>Cancel block</button></div>}
      {disputing && <form className="account-form" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try {
        const r = await api(`/api/account/claims/${claim.id}/dispute`, { method: "POST", body: JSON.stringify({ reason: dispute }) });
        setNotice(r.reviewersConfigured ? "Claim review requested. Staff must resolve the dispute before approval or handoff can continue." : "Review request saved. No staff reviewers are configured yet; ask the app administrator to assign one.");
        setDisputing(false); setDispute(""); onChange();
      } catch(e) { setError((e as Error).message); } finally { setBusy(false); } }}>
        <label>Why does this claim need review?<textarea required minLength={10} maxLength={1500} value={dispute} onChange={e=>setDispute(e.target.value)} /></label><button disabled={busy}>Request private claim review</button>
      </form>}
      {reporting && <form className="account-form" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { await api(`/api/account/claims/${claim.id}/report`, { method: "POST", body: JSON.stringify({ reason, details }) }); setNotice("Report saved for configured campus staff to review. For immediate safety concerns, use campus safety channels."); setReporting(false); setDetails(""); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>
        <label>Report reason<select value={reason} onChange={e => setReason(e.target.value)}><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="false_claim">False claim</option><option value="other">Other</option></select></label>
        <label>What happened?<textarea required minLength={5} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} /></label><button disabled={busy}>Submit private safety report</button>
      </form>}
    </>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="account-error">{error}</p>}
  </div>;
}
export function PickupPanel({ claim, restricted, onChange }: { claim: Claim; restricted?: boolean; onChange: () => void }) {
  const pickup = claim.pickup;
  const [at, setAt] = useState(""), [place, setPlace] = useState(""), [note, setNote] = useState("");
  const [code, setCode] = useState(""), [expires, setExpires] = useState<number>(0), [entered, setEntered] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const run = async (suffix: string, body: unknown) => { setBusy(true); setError(""); try { const r = await api(`/api/account/claims/${claim.id}/${suffix}`, { method: "POST", body: JSON.stringify(body) }); onChange(); return r; } catch (e) { setError((e as Error).message); return null; } finally { setBusy(false); } };
  if (!["approved", "returned"].includes(claim.status)) return null;
  return <details className="pickup-panel"><summary>Pickup & handoff {pickup ? `· ${pickup.status}` : ""}</summary>
    {claim.handoffVerifiedAt ? <p className="handoff-success">✓ Handoff code verified on {new Date(claim.handoffVerifiedAt).toLocaleString()}.</p> : claim.status === "returned" ? <p>Marked returned manually. No handoff code was verified.</p> : <p>Agree on a staffed campus pickup spot. A code confirms the approved claim’s handoff; it does not independently prove ownership.</p>}
    {pickup && <div className="pickup-summary"><p><strong>{pickup.status === "confirmed" ? "Agreed pickup" : "Pickup proposal"}</strong> · {new Date(pickup.at).toLocaleString()}</p><p>{pickup.location}</p><p>{pickup.note}</p></div>}
    {error && <p role="alert" className="account-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {claim.status === "approved" && !restricted && !claim.underReview && <>
      {pickup?.status === "proposed" && <div className="account-actions">{!pickup.proposedByMe && <><button disabled={busy} onClick={() => void run("pickup", { action: "accept", revision: pickup.revision })}>Accept pickup</button><button disabled={busy} onClick={() => void run("pickup", { action: "decline", revision: pickup.revision })}>Decline pickup</button></>}
        {pickup.proposedByMe && <button disabled={busy} onClick={() => void run("pickup", { action: "cancel", revision: pickup.revision })}>Cancel proposal</button>}</div>}
      {pickup?.status === "confirmed" && <button disabled={busy} onClick={() => void run("pickup", { action: "cancel", revision: pickup.revision })}>Cancel pickup</button>}
      <form className="account-form" onSubmit={async e => { e.preventDefault(); const date = new Date(at); if (!Number.isFinite(date.getTime())) { setError("Choose a valid pickup time."); return; } await run("pickup", { action: "propose", revision: pickup?.revision ?? 0, at: date.toISOString(), location: place, note }); }}>
        <label>Pickup time (your local time)<input required type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></label>
        <label>Campus pickup location<input required minLength={3} maxLength={200} value={place} onChange={e => setPlace(e.target.value)} placeholder="For example: staffed library front desk" /></label>
        <label>Pickup note<textarea maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label><button disabled={busy}>Propose pickup time</button>
      </form>
      {!claim.isFinder ? <div className="handoff-code"><p>Show the code to the finder only when you receive the item. It expires after 24 hours and can be used once.</p>
        <button disabled={busy} onClick={async () => { const r = await run("handoff/code", { rotate: false }); if (r) { setCode(r.code); setExpires(r.expires); } }}>Show my handoff code</button>
        {code && <><p><output aria-label="Your handoff code">{code}</output> · expires {new Date(expires).toLocaleString()}</p><button onClick={() => setCode("")}>Hide code</button><button disabled={busy} onClick={async () => { const r = await run("handoff/code", { rotate: true }); if (r) { setCode(r.code); setExpires(r.expires); } }}>Replace code (invalidates old code)</button></>}
      </div> : !claim.staffManaged ? <form className="account-form" onSubmit={async e => { e.preventDefault(); if (await run("handoff/verify", { code: entered })) { setEntered(""); setNotice("Handoff verified. The item is marked returned; the conversation stays available."); } }}>
        <label>Claimant’s handoff code<input required maxLength={8} minLength={8} autoComplete="off" value={entered} onChange={e => setEntered(e.target.value.toUpperCase())} /></label><button disabled={busy}>Verify code & mark returned</button>
      </form> : <p>Campus staff will verify the handoff code at the desk.</p>}
    </>}
    {claim.underReview && <p>Staff review is pending. Pickup changes and handoffs are paused.</p>}
    {restricted && <p>Pickup changes and handoff codes are unavailable while contact is blocked.</p>}
  </details>;
}
