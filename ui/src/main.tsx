import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import AccountGate from "./AccountGate";
import AccountPage from "./AccountPage";
import ReportItem from "./reportItem";
import HomePage from "./HomePage";
import LostCategory from "./lostItemCategory";
import AgentPage from "./agentPage";
import AboutPage from "./AboutPage";
import "./globals.css";

const page = window.location.pathname.replace(/\/+$/, "") || "/";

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
    ) : page === "/account" ? (
      <AccountGate>
        <AccountPage />
      </AccountGate>
    ) : page === "/about" ? (
      <AboutPage />
    ) : (
      <HomePage />
    )}
  </StrictMode>,
);
