import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
type Settings = { emailConfigured: boolean; campusDomains: string[]; email: string; verifiedAt: string | null; pendingEmail: string; preferences: { messages: boolean; claims: boolean }; blocked: { id: string; username: string }[]; mailStatus: { pending: number } };
export default function AccountSettings() {
  const [data, setData] = useState<Settings | null>(null), [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [error, setError] = useState("");
  const load = async () => { const d: Settings = await api("/api/account/settings"); setData(d); setEmail(d.pendingEmail || d.email); };
  useEffect(() => { void load().catch(e => setError(e.message)); }, []);
  const run = async (path: string, method: string, body?: unknown, message = "Saved.") => {
    setBusy(true); setError(""); setNotice("");
    try { await api(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }); await load(); setNotice(message); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  return <section className="account-card community-settings" aria-labelledby="settings-heading">
    <h2 id="settings-heading">Account settings</h2>
    <p>Choose how FoundYou contacts you and manage accounts you have blocked.</p>
    {error && <p role="alert" className="account-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!data ? <p>Loading settings…</p> : <>
      <h3>Campus email</h3>
      <p>{data.verifiedAt ? <><span className="campus-badge">✓ Campus email verified</span> {data.email}</> : "No verified campus email yet."}</p>
      <p>The badge confirms mailbox control. It does not verify enrollment or item ownership. Your email is not shown to other users.</p>
      {!data.emailConfigured && <p role="status">Email delivery needs administrator setup before verification or notifications are available.</p>}
      <form className="account-form" onSubmit={e => { e.preventDefault(); void run("/api/account/email/request", "POST", { email }, "Verification email accepted by the provider. Check your inbox and spam folder."); }}>
        <label>Campus email ({data.campusDomains.join(", ")})<input type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
        <button disabled={busy || !data.emailConfigured}>Send verification code</button>
      </form>
      {data.pendingEmail && <form className="account-form" onSubmit={async e => { e.preventDefault(); if (await run("/api/account/email/verify", "POST", { code }, "Campus email verified.")) setCode(""); }}>
        <p>Check {data.pendingEmail}. The code expires in 10 minutes.</p>
        <label>Six-digit code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} /></label>
        <button disabled={busy}>Verify campus email</button>
      </form>}
      {data.email && <button disabled={busy} onClick={() => void run("/api/account/email", "DELETE", undefined, "Email removed and notifications turned off.")}>Remove email and badge</button>}
      <h3>Optional email notifications</h3>
      <p>Receive updates even when FoundYou is closed. Emails contain a sign-in link, never private claim details, photos, message text, or handoff codes.</p>
      <form className="account-form" onSubmit={e => { e.preventDefault(); void run("/api/account/settings", "PATCH", data.preferences); }}>
        <label className="community-checkbox"><input type="checkbox" checked={data.preferences.messages} disabled={!data.email || !data.emailConfigured} onChange={e => setData({ ...data, preferences: { ...data.preferences, messages: e.target.checked } })} />New messages</label>
        <label className="community-checkbox"><input type="checkbox" checked={data.preferences.claims} disabled={!data.email || !data.emailConfigured} onChange={e => setData({ ...data, preferences: { ...data.preferences, claims: e.target.checked } })} />Claim decisions and pickup updates</label>
        <button disabled={busy}>Save notification preferences</button>
      </form>
      <p>Muted conversations do not send email. Delivery can be delayed by the email provider. {data.mailStatus.pending} updates queued.</p>
      <h3>Blocked accounts</h3>
      {!data.blocked.length && <p>No blocked accounts.</p>}
      {data.blocked.map(u => <p key={u.id}>{u.username} <button disabled={busy} onClick={() => void run("/api/account/unblock", "POST", { userId: u.id })}>Unblock {u.username}</button></p>)}
    </>}
  </section>;
}
