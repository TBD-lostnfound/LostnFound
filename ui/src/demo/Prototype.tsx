// Entry point for the accounts prototype. Everything under /demo runs on mock data.
import { useEffect } from "react";
import AdminPage from "./AdminPage";
import Assistant from "./Assistant";
import ClaimHandoff from "./ClaimHandoff";
import { DeskWelcome, SignIn } from "./AuthScreens";
import { navigate, usePath } from "./parts";
import StudentPage from "./StudentPage";
import { session as backendSession } from "../api";
import { backendDemoMode, startDemoSession, syncRealItems } from "./live";
import { resetDemo, toast, update, useStore } from "./store";
import "./demo.css";

export default function Prototype() {
  const path = usePath();
  const s = useStore();
  const role = s.session?.role;
  const deskId = s.session?.deskId;

  // Send people to the right place when they open a page they can't use yet.
  let redirect = "";
  if (path === "/demo") redirect = role === "admin" ? "/demo/admin" : role === "student" ? "/demo/account" : "/demo/signin";
  else if (path.startsWith("/demo/account") && role !== "student") redirect = "/demo/signin";
  else if (path.startsWith("/demo/admin") && role !== "admin") redirect = "/demo/signin";
  else if (path.startsWith("/demo/admin") && deskId && s.deskNeedsWelcome[deskId]) redirect = "/demo/welcome";
  useEffect(() => {
    if (!redirect) return;
    history.replaceState(null, "", redirect); // replace, so Back doesn't bounce into the redirect again
    navigate(redirect);
  }, [redirect]);

  // Keep the real backend session in step with who you're viewing as (signed-out visitors browse as the
  // demo student, so the Found form and assistant work), then load real reports. If the backend isn't in
  // demo mode or can't be reached, the demo runs on made-up data only.
  const wantRole = role === "admin" ? "admin" : "student";
  useEffect(() => {
    let stop = false;
    const sync = async () => {
      if (!(await backendDemoMode()) || stop) return;
      const current = (backendSession() as { demoRole?: string }).demoRole;
      if (current !== wantRole) await startDemoSession(wantRole).catch(() => {});
      if (!stop) await syncRealItems().catch(() => {});
    };
    void sync();
    const onFocus = () => { void syncRealItems().catch(() => {}); };
    window.addEventListener("focus", onFocus);
    return () => { stop = true; window.removeEventListener("focus", onFocus); };
  }, [wantRole]);

  let page;
  if (path.startsWith("/demo/account")) page = <StudentPage path={path} />;
  else if (path.startsWith("/demo/admin")) page = <AdminPage path={path} />;
  else if (path === "/demo/welcome") page = <DeskWelcome />;
  else if (path === "/demo/lost") page = <Assistant />;
  else if (path === "/demo/claim") page = <ClaimHandoff />; // from the real assistant's "This might be mine"; open to everyone
  else page = <SignIn />;

  const viewAs = (who: "student" | "admin" | "out") => {
    update((d) => {
      if (who === "out") d.session = null;
      else if (who === "student") d.session = { role: "student", email: d.student.email };
      else { d.session = { role: "admin", email: "esc@emory.edu", deskId: "esc" }; d.deskNeedsWelcome.esc = false; }
    });
    navigate(who === "out" ? "/demo/signin" : who === "student" ? "/demo/account" : "/demo/admin");
  };

  return <>
    <a href="#pt-main" className="pt-skip">Skip to main content</a>
    <aside className="pt-banner" aria-label="Prototype controls">
      <p>{s.live ? "Demo: real reports, demo accounts. Not affiliated with Emory lost and found offices." : "Prototype with made-up data"}</p>
      <div className="pt-banner-actions" role="group" aria-label="View as">
        <button type="button" aria-pressed={!role} onClick={() => viewAs("out")}>Signed out</button>
        <button type="button" aria-pressed={role === "student"} onClick={() => viewAs("student")}>Student</button>
        <button type="button" aria-pressed={role === "admin"} onClick={() => viewAs("admin")}>ESC desk</button>
        <button type="button" onClick={() => { resetDemo(); toast("Demo data reset."); }}>Reset</button>
      </div>
    </aside>
    {redirect ? null : page}
    <div className="pt-toast-wrap" role="status" aria-live="polite">{s.toast && <div className="pt-toast">{s.toast}</div>}</div>
  </>;
}
