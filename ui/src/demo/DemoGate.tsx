// Wraps the Found form and the assistant. There's no sign-in wall: a signed-out visitor gets a guest
// session so their report or search reaches the server (it moves to their account if they sign in later).
import { useEffect, useState, type ReactNode } from "react";
import { refreshSession } from "../api";
import { ensureSession } from "./store";

export default function DemoGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stop = false;
    (async () => {
      await ensureSession().catch(() => {});
      await refreshSession().catch(() => {}); // the Found form reads its session from api.ts
      if (!stop) setReady(true);
    })();
    return () => { stop = true; };
  }, []);
  if (!ready) return <p role="status" style={{ padding: 24 }}>Loading…</p>;
  return <>{children}</>;
}
