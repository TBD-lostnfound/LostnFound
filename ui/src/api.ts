import {deletePhotoDraft} from "./photoDraft";
import {botProof} from "./botProof";
export type Session = {
  localTest?:boolean;
  user: { id: string; username: string; staff?: boolean } | null;
  csrf?: string;
};
let current: Session = { user: null };
export const session = () => current;
export async function refreshSession() {
  const r = await fetch("/api/account/session");
  if (!r.ok) throw new Error("Account service is unavailable.");
  current = await r.json();
  return current;
}
export async function api(path: string, options: RequestInit = {}) {
  if (!current.user) await refreshSession();
  const headers = new Headers(options.headers);
  const proof=await botProof(path,options.method??"GET");if(proof)headers.set("X-FoundYou-Bot-Token",proof);
  if (options.method && options.method !== "GET")
    headers.set("X-CSRF-Token", current.csrf ?? "");
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const r = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
  });
  const value = await r
    .json()
    .catch(() => ({ error: "The server returned an unreadable response." }));
  if (!r.ok) throw Object.assign(new Error(value.error ?? "Please try again."), { status: r.status, code: value.code });
  return value;
}
export function draftKey(kind: string) {
  return `foundyou:${current.user?.id ?? "signed-out"}:${kind}`;
}
export function loadDraft(kind: string) {
  try {
    return JSON.parse(localStorage.getItem(draftKey(kind)) ?? "null");
  } catch {
    return null;
  }
}
export function saveDraft(kind: string, value: unknown) {
  try {
    localStorage.setItem(draftKey(kind), JSON.stringify(value));
  } catch {
    /* Storage is optional. */
  }
}
export function clearDraft(kind: string) {
  try {
    localStorage.removeItem(draftKey(kind));
  } catch {}
}
export async function clearAccountDrafts() {
  try {
    await deletePhotoDraft(draftKey("report-photo")).catch(()=>{});
    const prefix = `foundyou:${current.user?.id}:`;
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix)) localStorage.removeItem(key);
  } catch {}
}
