import {prunePhotoDrafts} from "./photoDraft";
import FeatureHub from "./FeatureHub";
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
import "./dashboardPolish.css";
import { accountRoute } from "./dashboardViews";

const page = window.location.pathname.replace(/\/+$/, "") || "/";
const staff = staffRoute(page);
const account = accountRoute(page, new URLSearchParams(location.search));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {page === "/lost/form" || page.startsWith("/community") ? (["/community","/community/history"].includes(page)?<FeatureHub section={page.endsWith("history")?"history":"feed"}/>:<AccountGate><FeatureHub section={page==="/lost/form"?"form":page.split("/")[2]??"feed"}/></AccountGate>) : page === "/found/report" ? (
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

if(import.meta.env.PROD&&"serviceWorker" in navigator){window.addEventListener("load",()=>{void navigator.serviceWorker.register("/sw.js").catch(()=>{});});}

void prunePhotoDrafts().catch(()=>{});
