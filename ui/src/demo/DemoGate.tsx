// Wraps the real Found form and assistant pages.
// Demo mode: no sign-in wall. Visitors quietly use the shared demo student account, and see a short notice.
// Normal mode: falls back to the regular account gate.
import { useEffect, useState, type ReactNode } from "react";
import { session } from "../api";
import { backendDemoMode, startDemoSession } from "./live";

export default function DemoGate({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [mode, setMode] = useState<"checking" | "demo" | "normal">("checking");
  useEffect(() => {
    let stop = false;
    (async () => {
      const demo = await backendDemoMode();
      if (!demo) { if (!stop) setMode("normal"); return; }
      if (!session().user) await startDemoSession("student").catch(() => {});
      if (!stop) setMode("demo");
    })();
    return () => { stop = true; };
  }, []);
  if (mode === "checking") return <p role="status" style={{ padding: 24 }}>Loading…</p>;
  if (mode === "normal") return <>{fallback}</>;
  return <>
    <p role="note" style={{ margin: 0, padding: "8px 16px", background: "#151729", color: "#e3e6f0", fontSize: 13, fontWeight: 600, textAlign: "center" }}>
      Demo site: reports are real but deleted after a week. Please don't upload photos showing names, card numbers or faces.{" "}
      <a href="/demo" style={{ color: "#ffa516" }}>See the account demo</a>
    </p>
    {children}
  </>;
}

/** In demo mode, the old account and staff pages send people to the demo versions. */
export function DemoRedirect({ to, children }: { to: string; children: ReactNode }) {
  const [normal, setNormal] = useState(false);
  useEffect(() => {
    void backendDemoMode().then((demo) => { if (demo) location.replace(to); else setNormal(true); });
  }, [to]);
  return normal ? <>{children}</> : <p role="status" style={{ padding: 24 }}>Loading…</p>;
}
