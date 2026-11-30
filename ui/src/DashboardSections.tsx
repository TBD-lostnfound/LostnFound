import type { Dashboard } from "./accountTypes";
import { claimSection, dashboardPath, type DashboardView } from "./dashboardViews";
export default function DashboardSections({ section, activeView, data }: {
  section: "reports" | "messages"; activeView: DashboardView; data: Dashboard | null;
}) {
  const links = section === "messages" ? [
    { view: "history" as const, label: "Claim history", count: data?.claims.filter(c => claimSection(c) === "history").length },
  ] : [
    { view: "settings" as const, label: "Account settings", count: undefined },
    { view: "withdrawn" as const, label: "Withdrawn reports", count: data?.items.filter(i => i.system?.status === "withdrawn").length },
    { view: "searches" as const, label: "Saved searches & alerts", count: data?.searches.length },
  ];
  return <nav className="dashboard-secondary-nav" aria-label={`More ${section} sections`}>
    {links.map(link => <a key={link.view} href={dashboardPath(section, link.view)}
      aria-current={activeView === link.view ? "page" : undefined}>
      {link.label}<span>{link.count ?? "—"}</span>
    </a>)}
  </nav>;
}
