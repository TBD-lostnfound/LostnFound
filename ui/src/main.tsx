import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import DemoGate from "./demo/DemoGate";
import ReportItem from "./reportItem";
import HomePage from "./HomePage";
import LostCategory from "./lostItemCategory";
import AgentPage from "./agentPage";
import AboutPage from "./AboutPage";
import SiteFooter from "./SiteFooter";
import "./globals.css";

// Sign-in, student account and admin pages. Loaded only when visited.
const Accounts = lazy(() => import("./demo/Prototype"));

const page = window.location.pathname.replace(/\/+$/, "") || "/";
const under = (prefix: string) => page === prefix || page.startsWith(`${prefix}/`);

// Old links from earlier versions.
const redirect = under("/staff") ? "/admin" : under("/demo") ? "/account" : under("/lost/try") ? "/lost/category" : "";
if (redirect) location.replace(redirect);

const accountPage = ["/signin", "/signup", "/account", "/admin", "/claim"].some(under);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {redirect ? null : accountPage ? (
      <Suspense fallback={null}><Accounts /></Suspense>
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
    {redirect || page === "/" || page === "/about" ? null : <SiteFooter />}
  </StrictMode>,
);
