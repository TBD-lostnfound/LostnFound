import { ClipboardList, MessageCircle } from "lucide-react";
export default function DashboardNav({ current, unread }: {
  current: "reports" | "messages"; unread: number;
}) {
  return <nav className="dashboard-nav" aria-label="Your dashboards">
    <a href="/account/reports" aria-current={current === "reports" ? "page" : undefined}>
      <ClipboardList size={20} aria-hidden="true" />
      <span><strong>My reports</strong><small>Items you uploaded</small></span>
    </a>
    <a href="/account/messages" aria-current={current === "messages" ? "page" : undefined}>
      <MessageCircle size={20} aria-hidden="true" />
      <span><strong>Messages</strong><small>Claims and private conversations</small></span>
      {unread > 0 && <span className="unread-badge" aria-label={`${unread} unread messages`}>{unread}</span>}
    </a>
  </nav>;
}
