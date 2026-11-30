import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import AccountGate from "./AccountGate";
import DemoGate, { DemoRedirect } from "./demo/DemoGate";
import StaffPage from "./StaffPage";
import { staffRoute } from "./staffTypes";
import AccountPage from "./AccountPage";
import ReportItem from "./reportItem";
import HomePage from "./HomePage";
import LostCategory from "./lostItemCategory";
import AgentPage from "./agentPage";
import AboutPage from "./AboutPage";
import "./globals.css";
import { accountRoute } from "./dashboardViews";

// Accounts demo (/demo/*): demo accounts over real reported items. Loaded only when visited.
const Prototype = lazy(() => import("./demo/Prototype"));

const page = window.location.pathname.replace(/\/+$/, "") || "/";
const staff = staffRoute(page);
const account = accountRoute(page, new URLSearchParams(location.search));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {page === "/demo" || page.startsWith("/demo/") ? (
      <Suspense fallback={null}><Prototype /></Suspense>
    ) : page === "/found/report" ? (
      <DemoGate fallback={<AccountGate><ReportItem /></AccountGate>}>
        <ReportItem />
      </DemoGate>
    ) : page === "/lost/agent" ? (
      <DemoGate fallback={<AccountGate><AgentPage /></AccountGate>}>
        <AgentPage />
      </DemoGate>
    ) : page === "/lost/category" ? (
      <LostCategory />
    ) : staff ? (
      <DemoRedirect to="/demo/admin"><AccountGate staffOnly><StaffPage section={staff} /></AccountGate></DemoRedirect>
    ) : account ? (
      <DemoRedirect to="/demo/account">
        <AccountGate>
          <AccountPage section={account.section} initialView={account.view} />
        </AccountGate>
      </DemoRedirect>
    ) : page === "/about" ? (
      <AboutPage />
    ) : (
      <HomePage />
    )}
  </StrictMode>,
);
