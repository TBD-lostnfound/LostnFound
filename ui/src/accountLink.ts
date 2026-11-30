// The one account link shown in page headers: "Sign in" when signed out, "My items" when signed in.
// Demo mode: goes to the demo account (/demo picks sign-in, student or admin). Otherwise: the regular account.
import { useEffect, useState } from "react";

const DEMO_STATE_KEY = "fy-demo-v1"; // see ui/src/demo/store.ts

function demoSignedIn() {
  try { return Boolean(JSON.parse(sessionStorage.getItem(DEMO_STATE_KEY) ?? "null")?.session); } catch { return false; }
}

export function useAccountLink() {
  const [link, setLink] = useState({ href: "/account/reports", label: "Sign in" });
  useEffect(() => {
    let stop = false;
    fetch("/api/account/session", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { user?: unknown; demo?: boolean } | null) => {
        if (stop || !s) return;
        // In demo mode everyone has a background demo session, so "signed in" means picked a demo account.
        const signedIn = s.demo ? demoSignedIn() : Boolean(s.user);
        setLink({ href: s.demo ? "/demo" : "/account/reports", label: signedIn ? "My items" : "Sign in" });
      })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  return link;
}
