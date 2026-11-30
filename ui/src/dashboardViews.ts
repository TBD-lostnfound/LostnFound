import type { Claim, Item } from "./accountTypes";
export type MessageSection = "conversations" | "pending" | "returned" | "history";
export type ReportSection = "all" | "available" | "returned" | "withdrawn" | "searches" | "staff" | "settings";
export type DashboardView = MessageSection | ReportSection;
export const messageSections = {
  conversations: { label: "Conversations", description: "Approved claims with an active conversation.", empty: "No active conversations yet. Approved claims will appear here." },
  pending: { label: "Pending claims", description: "Return requests awaiting a decision. You can chat to check the identifying details.", empty: "No pending claims. New return requests will appear here." },
  returned: { label: "Returned items", description: "Completed returns and their conversations. You can still read and reply.", empty: "No returned items yet. Completed handoffs will appear here." },
  history: { label: "Claim history", description: "Rejected claims and withdrawn reports. Their conversations remain available to read.", empty: "No older claims in your history yet." },
} as const;
export const reportSections = {
  all: "All reports", available: "Available items", returned: "Returned items",
  withdrawn: "Withdrawn reports", searches: "Saved searches & alerts", staff: "Staff tools", settings: "Account settings",
} as const;
export const isMessageSection = (value?: string): value is MessageSection =>
  Object.hasOwn(messageSections, value ?? "");
export const isReportSection = (value?: string): value is ReportSection =>
  Object.hasOwn(reportSections, value ?? "");
export const dashboardPath = (section: "reports" | "messages", view: DashboardView) =>
  `/account/${section}/${view}`;
export function claimSection(claim: Claim): MessageSection {
  if (claim.status === "rejected" || claim.reportStatus === "withdrawn" ||
    (claim.status === "pending" && claim.reportStatus === "resolved")) return "history";
  if (claim.status === "returned" || claim.reportStatus === "resolved") return "returned";
  if (claim.status === "pending") return "pending";
  return claim.status === "approved" ? "conversations" : "history";
}
export const claimPath = (claim: Claim) =>
  `${dashboardPath("messages", claimSection(claim))}?thread=${encodeURIComponent(claim.id)}`;
export function defaultMessageSection(claims: Claim[], params: URLSearchParams): MessageSection {
  if (params.has("claim")) return "pending";
  const thread = claims.find(c => c.id === params.get("thread"));
  if (thread) return claimSection(thread);
  const report = params.get("report");
  if (report) {
    const related = claims.filter(c => c.itemId === report);
    return (["pending", "conversations", "returned", "history"] as MessageSection[])
      .find(view => related.some(c => claimSection(c) === view)) ?? "pending";
  }
  return "conversations";
}
export function reportsInSection(items: Item[], view: ReportSection) {
  if (view === "all") return items;
  const status = view === "returned" ? "resolved" : view;
  return items.filter(item => item.system?.status === status);
}
export function reportClaimsPath(claims: Claim[], itemId: string) {
  const params = new URLSearchParams({ report: itemId });
  return `${dashboardPath("messages", defaultMessageSection(claims, params))}?${params}`;
}
export function accountRoute(path: string, params: URLSearchParams): {
  section: "reports" | "messages"; view?: DashboardView;
} | null {
  if (path === "/account") return { section: params.has("claim") ? "messages" : "reports" };
  if (path === "/account/reports") return { section: "reports" };
  if (path === "/account/messages") return { section: "messages" };
  const pieces = path.split("/");
  if (pieces.length !== 4 || pieces[1] !== "account") return null;
  if (pieces[2] === "messages" && isMessageSection(pieces[3])) return { section: "messages", view: pieces[3] };
  if (pieces[2] === "reports" && isReportSection(pieces[3])) return { section: "reports", view: pieces[3] };
  return null;
}
