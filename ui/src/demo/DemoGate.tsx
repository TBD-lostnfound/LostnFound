// Wraps the Found form and assistant pages. There's no sign-in wall: visitors quietly use the shared
// demo student account (so reports and searches reach the backend), and see a short notice.
import { useEffect, useState, type ReactNode } from "react";
import { session } from "../api";
import { backendDemoMode, startDemoSession } from "./live";

export default function DemoGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stop = false;
    (async () => {
      if ((await backendDemoMode()) && !session().user) await startDemoSession("student").catch(() => {});
      if (!stop) setReady(true);
    })();
    return () => { stop = true; };
  }, []);
  if (!ready) return <p role="status" style={{ padding: 24 }}>Loading…</p>;
  return <>
    <p role="note" style={{ margin: 0, padding: "8px 16px", background: "#151729", color: "#e3e6f0", fontSize: 13, fontWeight: 600, textAlign: "center" }}>
      Demo site: reports are real but deleted after a week. Please don't upload photos showing names, card numbers or faces.{" "}
      <a href="/demo" style={{ color: "#ffa516" }}>See student and admin accounts</a>
    </p>
    {children}
  </>;
}
