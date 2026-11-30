import { useState } from "react";
import {
  ArrowUpRight, Backpack, CheckCheck, ClipboardList, Clock3,
  MessageCircle, Pause, Play, Plus, Search, Sparkles,
} from "lucide-react";
import type { Dashboard } from "./accountTypes";
import "./dashboardScene.css";
import RobotConversation from "./RobotConversation";
import { claimSection, dashboardPath, type DashboardView } from "./dashboardViews";

export default function DashboardHero({ section, data, activeView }: {
  section: "reports" | "messages";
  data: Dashboard | null;
  activeView: DashboardView;
}) {
  const [paused, setPaused] = useState(false);
  const messages = section === "messages";
  const stats = messages ? [
    { view: "conversations" as const, label: "Conversations", value: data?.claims.filter(c => claimSection(c) === "conversations").length, Icon: MessageCircle },
    { view: "pending" as const, label: "Pending claims", value: data?.claims.filter(c => claimSection(c) === "pending").length, Icon: Clock3 },
    { view: "returned" as const, label: "Returned items", value: data?.claims.filter(c => claimSection(c) === "returned").length, Icon: CheckCheck },
  ] : [
    { view: "all" as const, label: "All reports", value: data?.items.length, Icon: ClipboardList },
    { view: "available" as const, label: "Available items", value: data?.items.filter(i => i.system?.status === "available").length, Icon: Backpack },
    { view: "returned" as const, label: "Returned items", value: data?.items.filter(i => i.system?.status === "resolved").length, Icon: CheckCheck },
  ];
  return <>
    <section className={`dashboard-hero${messages ? " dashboard-hero--messages" : ""}`}
      aria-labelledby="dashboard-heading" data-motion={paused ? "paused" : "playing"}>
      <div className="dashboard-hero-copy">
        <span className="dashboard-eyebrow"><Sparkles size={15} aria-hidden="true" /> YOUR FOUNDYOU SPACE</span>
        <h1 id="dashboard-heading">{messages ? "Messages" : "My reports"}<span className="dashboard-title-dot">.</span></h1>
        <p>{messages ? "A little conversation can bring an item home. Talk with the finder or claimant, one private thread at a time." :
          "Good things find their way back. Keep track of what you found, update the details, and help it get home."}</p>
        <div className="dashboard-hero-actions">
          <a className="fy-btn fy-btn-primary" href={messages ? "#inbox-heading" : "/found/report"}>
            {messages ? <MessageCircle size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
            {messages ? "Open your inbox" : "Report an item"}
          </a>
          <a className="dashboard-quiet-link" href={messages ? "/lost/category" : "/account/messages"}>
            {messages ? <Search size={17} aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}
            {messages ? "Find an item" : "Open messages"}
          </a>
        </div>
      </div>
      {messages ? <RobotConversation /> : <div className="dashboard-scene" aria-hidden="true">
        <div className="scene-orbit scene-orbit--one" />
        <div className="scene-orbit scene-orbit--two" />
        <div className="scene-floor" />
        <div className="scene-float">
          <div className="scene-board">
            <span className="scene-board-label">FOUNDYOU</span>
            {messages ? <MessageCircle className="scene-main-icon" strokeWidth={1.5} /> :
              <Backpack className="scene-main-icon" strokeWidth={1.5} />}
            <span className="scene-board-caption">{messages ? "Stay in touch" : "Keep track"}</span>
          </div>
          <div className="scene-mini-card">
            <span className="scene-mini-symbol">{messages ? <MessageCircle size={21} /> : <ClipboardList size={21} />}</span>
            <span className="scene-mini-lines"><i /><i /><i /></span>
          </div>
          <div className="scene-check"><CheckCheck size={28} strokeWidth={2.5} /></div>
          <span className="scene-spark scene-spark--one"><Sparkles size={24} /></span>
          <span className="scene-spark scene-spark--two"><Plus size={22} /></span>
        </div>
      </div>}
      <button type="button" className="dashboard-motion-toggle" aria-pressed={paused}
        onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
        {paused ? "Resume motion" : "Pause motion"}
      </button>
    </section>
    <nav className="dashboard-stats" aria-label={messages ? "Message sections" : "Report sections"}>
      {stats.map(({ view, label, value, Icon }) => <a className="dashboard-stat" key={label}
        href={dashboardPath(section, view)} aria-current={activeView === view ? "page" : undefined}>
        <span className="dashboard-stat-icon"><Icon size={22} aria-hidden="true" /></span>
        <div><strong className="dashboard-stat-value">{value ?? "—"}</strong><span>{label}</span></div>
        <ArrowUpRight className="dashboard-stat-arrow" size={17} aria-hidden="true" />
      </a>)}
    </nav>
  </>;
}
