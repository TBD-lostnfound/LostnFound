import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import DemoGate from "./demo/DemoGate";
import ReportItem from "./reportItem";
import HomePage from "./HomePage";
import LostCategory from "./lostItemCategory";
import AgentPage from "./agentPage";
import AboutPage from "./AboutPage";
import "./globals.css";

// Student and admin accounts (/demo/*): demo accounts over real reported items. Loaded only when visited.
const Prototype = lazy(() => import("./demo/Prototype"));

const page = window.location.pathname.replace(/\/+$/, "") || "/";

// Old account and staff links go to the student and admin pages.
const redirect =
  page === "/account" || page.startsWith("/account/") ? "/demo/account"
  : page === "/staff" || page.startsWith("/staff/") || page === "/admin" ? "/demo/admin"
  : page === "/signin" ? "/demo/signin" : "";
if (redirect) location.replace(redirect);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {redirect ? null : page === "/demo" || page.startsWith("/demo/") ? (
      <Suspense fallback={null}><Prototype /></Suspense>
    ) : page === "/found/report" ? (
      <DemoGate><ReportItem /></DemoGate>
    ) : page === "/lost/agent" ? (
      <DemoGate><AgentPage /></DemoGate>
    ) : page === "/lost/category" ? (
      <LostCategory />
    ) : page === "/about" ? (
      <AboutPage />
    ) : (
      <HomePage />
    )}
  </StrictMode>,
);
