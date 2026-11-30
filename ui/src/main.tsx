import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import AccountGate from "./AccountGate";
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

const page = window.location.pathname.replace(/\/+$/, "") || "/";
const staff = staffRoute(page);
const account = accountRoute(page, new URLSearchParams(location.search));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {page === "/found/report" ? (
      <AccountGate>
        <ReportItem />
      </AccountGate>
    ) : page === "/lost/agent" ? (
      <AccountGate>
        <AgentPage />
      </AccountGate>
    ) : page === "/lost/category" ? (
      <LostCategory />
    ) : staff ? (
      <AccountGate staffOnly><StaffPage section={staff} /></AccountGate>
    ) : account ? (
      <AccountGate>
        <AccountPage section={account.section} initialView={account.view} />
      </AccountGate>
    ) : page === "/about" ? (
      <AboutPage />
    ) : (
      <HomePage />
    )}
  </StrictMode>,
);
