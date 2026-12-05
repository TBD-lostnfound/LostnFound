// Sign-in, student account and admin pages (/signin, /signup, /signin/staff, /account, /admin, /claim).
import { useEffect } from "react";
import AdminPage from "./AdminPage";
import ClaimHandoff from "./ClaimHandoff";
import { nextPath, SetNewPassword, SignIn, SignUp, StaffSignIn } from "./AuthScreens";
import { navigate, usePath } from "./parts";
import StudentPage from "./StudentPage";
import { startLiveUpdates, useStore } from "./store";
import "./demo.css";

export default function Prototype() {
  const path = usePath();
  const s = useStore();
  const role = s.session?.role;
  const deskId = s.session?.deskId;
  const welcome = role === "admin" && deskId ? s.deskNeedsWelcome[deskId] : false;

  // Send people to the right place when they open a page they can't use yet.
  let redirect = "";
  const waiting = !s.loaded; // don't redirect until we know who's signed in
  if (path === "/admin/welcome") redirect = role !== "admin" ? "/signin/staff" : !welcome ? "/admin" : "";
  else if (path.startsWith("/admin")) redirect = role !== "admin" ? "/signin/staff" : welcome ? "/admin/welcome" : "";
  else if (path.startsWith("/account")) redirect = role === "admin" ? "/admin" : role !== "student" ? "/signin" : "";
  else if (path.startsWith("/signin") || path === "/signup") redirect = role === "student" ? nextPath() ?? "/account" : role === "admin" ? (welcome ? "/admin/welcome" : "/admin") : "";
  if (waiting) redirect = "";
  useEffect(() => {
    if (!redirect) return;
    // Replace, so Back doesn't bounce into the redirect again. Pages outside the account area load normally.
    if (/^\/(account|admin|signin|signup|claim)/.test(redirect)) { history.replaceState(null, "", redirect); navigate(redirect); }
    else location.replace(redirect);
  }, [redirect]);

  // Keep the page in step with the server (new messages, check-ins, claims) while it's open.
  useEffect(() => startLiveUpdates(), []);

  let page;
  if (path === "/admin/welcome") page = <SetNewPassword />;
  else if (path.startsWith("/admin")) page = <AdminPage path={path} />;
  else if (path.startsWith("/account")) page = <StudentPage path={path} />;
  else if (path === "/signin/staff") page = <StaffSignIn />;
  else if (path === "/signup") page = <SignUp />;
  else if (path === "/claim") page = <ClaimHandoff />; // from the assistant's "This might be mine"
  else page = <SignIn />;

  return <>
    <a href="#pt-main" className="pt-skip">Skip to main content</a>
    {waiting ? <p role="status" className="pt-loading">Loading…</p> : redirect ? null : page}
    <div className="pt-toast-wrap" role="status" aria-live="polite">{s.toast && <div className="pt-toast">{s.toast}</div>}</div>
  </>;
}
