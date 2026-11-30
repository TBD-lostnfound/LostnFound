import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, clearAccountDrafts, session } from "./api";
import "./account.css";
import type { Item, Dashboard } from "./accountTypes";
import AccountSettings from "./AccountSettings";
import PreviewEditor from "./PreviewEditor";
import "./community.css";
import DashboardNav from "./DashboardNav";
import ClaimInbox from "./ClaimInbox";
import DashboardHero from "./DashboardHero";
import DashboardSections from "./DashboardSections";
import { defaultMessageSection, isMessageSection, isReportSection, reportSections,
  accountRoute, reportClaimsPath, reportsInSection, type DashboardView } from "./dashboardViews";
import "./dashboardSections.css";
export default function AccountPage({ section, initialView }: {
  section: "reports" | "messages"; initialView?: DashboardView;
}) {
  const messagesPage = section === "messages";
  const [data, setData] = useState<Dashboard | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [claimId, setClaimId] = useState(
      new URLSearchParams(location.search).get("claim") ?? "",
    ),
    [evidence, setEvidence] = useState(""),
    [previewItem, setPreviewItem] = useState<Item | null>(null),
    [editing, setEditing] = useState<Item | null>(null),
    [report, setReport] = useState<Record<string, any>>({}),
    [types, setTypes] = useState<{ value: string; label: string }[]>([]),
    [view, setView] = useState<Item[]>([]);
  const params = new URLSearchParams(location.search);
  const routeView = accountRoute(location.pathname.replace(/\/+$/, ""), params)?.view ?? initialView;
  const messageView = isMessageSection(routeView) ? routeView : defaultMessageSection(data?.claims ?? [], params);
  const reportView = isReportSection(routeView) ? routeView : "all";
  const activeView = messagesPage ? messageView : reportView;
  const showReports = !messagesPage && !["searches", "staff", "settings"].includes(reportView);
  const items = reportsInSection(data?.items ?? [], reportView);
  const reload = useCallback(async () => {
    setData(await api("/api/account/dashboard"));
  }, []);
  useEffect(() => {
    reload().catch((e) => setError(e.message));
    api("/api/items/types")
      .then((x) => setTypes(x.item_types))
      .catch((e) => setError(e.message));
  }, []);
  const action = async (path: string, method = "POST", body?: unknown) => {
    setBusy(true);
    setError("");
    try {
      await api(path, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setNotice("Saved.");
      await reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  async function claim(e: FormEvent) {
    e.preventDefault();
    if (
      await action("/api/account/claims", "POST", { itemId: claimId, evidence })
    ) {
      setEvidence("");
      setClaimId("");
      location.assign(`/account/messages/pending?report=${encodeURIComponent(claimId)}`);
    }
  }
  const edit = (item: Item) => {
    setEditing(item);
    setReport({
      ...(item.finder_report ?? {
        found_at: item.found_at,
        location: item.area || "Other / not sure",
        details: item.caption ?? "",
        color_description: "",
      }),
      item_type: item.item_type,
      colors: item.colors,
      pickup_location: item.pickup_location ?? "",
    });
  };
  return (
    <main className="account-shell account-wide account-dashboard">
      <nav className="account-actions account-toolbar" aria-label="Account navigation">
        <a href="/community/mine">Lost reports & community sharing</a>
        <a href="/community/tools">Serial & pickup tools</a>
        <a className="account-home-link" href="/">FoundYou home</a>
        <a href="/found/report">Report an item</a>
        <a href="/lost/category">Find an item</a>
        <a href="/account/reports/settings">Account settings</a>
        {data?.user.staff && <a href="/staff">Staff workspace</a>}
        <button
          onClick={async () => {
            try {
              await api("/api/account/logout", { method: "POST" });
              await clearAccountDrafts();
              location.assign("/");
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Sign out
        </button>
      </nav>
      <DashboardNav current={section} unread={data?.claims.reduce((n, c) => n + c.unreadCount, 0) ?? 0} />
      <DashboardHero section={section} data={data} activeView={activeView} />
      <DashboardSections section={section} activeView={activeView} data={data} />
      <details className="account-identity"><summary>Signed in as {session().user?.username}</summary>
        {data?.user.campusVerified && <p><span className="campus-badge">✓ Campus email verified</span> Mailbox control only.</p>}
        <p>Your account ID: <code>{session().user?.id}</code></p>
      </details>
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button onClick={() => reload().catch((e) => setError(e.message))}>
        Refresh
      </button>
      {messagesPage && messageView === "pending" && <details className="account-card new-claim" open={Boolean(claimId)}>
        <summary>Request an item’s return</summary>
        <p>
          Describe something only the owner would know that is not visible in the photo preview. Your answer is visible
          only to you, the finder, and configured campus staff. A person reviews
          the claim; AI does not approve it.
        </p>
        <form onSubmit={claim} className="account-form">
          <label>
            Item reference
            <input
              required
              value={claimId}
              onChange={(e) => setClaimId(e.target.value)}
              maxLength={80}
            />
          </label>
          <label>
            Private identifying details
            <textarea
              required
              minLength={10}
              maxLength={2000}
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="Contents or a detail not visible in the preview. Avoid passwords or full ID numbers."
            />
          </label>
          <button disabled={busy} className="fy-btn fy-btn-primary">
            Send private claim
          </button>
        </form>
      </details>}
      {!messagesPage && reportView === "settings" && <AccountSettings />}
      {previewItem && <PreviewEditor item={data?.items.find(i => i.id === previewItem.id) ?? previewItem} onSaved={reload} onClose={() => setPreviewItem(null)} />}
      {showReports && <section>
        <h2>{reportSections[reportView]}</h2>
        <p>
          {reportView === "returned" ? "Items you marked returned stay here for your records. Their conversations remain under Messages → Returned items." :
            reportView === "withdrawn" ? "Reports you removed from search stay here for your records." :
            "Manage your uploaded reports here. You can edit details, process pending photo analysis, or mark an item returned."}
        </p>
        {["all", "available"].includes(reportView) && <button
          disabled={busy}
          onClick={() => action("/api/account/queue/process")}
        >
          Process my next pending analysis
        </button>}
        {data && !items.length && <p>{reportView === "all" ? "You have no reports yet." : `No ${reportSections[reportView].toLowerCase()} yet.`}</p>}
        <div className="dashboard-report-grid">
        {items.map((item) => (
          <article className="account-card dashboard-report" data-status={item.system?.status} key={item.id}>
            <h3>
              {item.colors.join(" ")} {item.item_type.replace(/_/g, " ")}
            </h3>
            <p>
              Reference: {item.id} · {item.system?.status === "resolved" ? "returned" : item.system?.status} · Analysis:{" "}
              {item.analysis_status ?? "complete"}
            </p>
            <p>{item.caption}</p>
            {item.photo_safety&&<p>Photo screening: {item.photo_safety.status} · {item.photo_safety.reason}</p>}
            {item.deletion_pending&&<p>Retention deletion is pending. This report is hidden.</p>}
            {item.custody && !item.custody.releasedAt && <p className="conversation-hint">Held at {item.custody.desk}. Campus staff manage the return at this desk.</p>}
            <p>
              Found: {item.found_at} ·{" "}
              {item.finder_report?.location ?? item.area}
            </p>
            <p>
              Pickup:{" "}
              {item.pickup_location || "Not set — add a campus pickup desk."}
            </p>
            {item.image_url && (
              <img
                className="account-photo"
                src={item.image_url}
                alt="Your reported item"
              />
            )}
            <div className="account-actions">
              <a className="account-thread-link" href={reportClaimsPath(data?.claims ?? [], item.id)}>
                Claims & messages ({data?.claims.filter(c => c.itemId === item.id).length ?? 0})
              </a>
              <button disabled={busy} onClick={() => { setPreviewItem(item); setEditing(null); }}>Edit search preview</button>
              <button disabled={busy} onClick={() => edit(item)}>
                Edit report
              </button>
              <button
                disabled={busy || item.system?.status !== "available" || Boolean(item.custody && !item.custody.releasedAt)}
                onClick={() =>
                  action(`/api/account/items/${item.id}`, "PATCH", {
                    revision: item.revision ?? 1,
                    status: "withdrawn",
                  })
                }
              >
                Withdraw duplicate / remove
              </button>
              <button
                disabled={busy || item.system?.status !== "available" || Boolean(item.custody && !item.custody.releasedAt)}
                onClick={() =>
                  action(`/api/account/items/${item.id}`, "PATCH", {
                    revision: item.revision ?? 1,
                    status: "resolved",
                  })
                }
              >
                Mark returned manually
              </button>
              {item.analysis_status === "failed" && (
                <button
                  disabled={busy}
                  onClick={() =>
                    action(`/api/account/items/${item.id}/retry-analysis`)
                  }
                >
                  Retry photo analysis
                </button>
              )}
            </div>
          </article>
        ))}
        </div>
      </section>}
      {showReports && editing && (
        <section className="account-card">
          <h2>Edit report {editing.id}</h2>
          <form
            className="account-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await action(`/api/account/items/${editing.id}`, "PATCH", {
                  revision: editing.revision ?? 1,
                  report,
                })
              ) {
                setEditing(null);
              }
            }}
          >
            <label>
              Item type
              <select
                value={report.item_type}
                onChange={(e) =>
                  setReport({ ...report, item_type: e.target.value })
                }
              >
                {types.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Colors (comma separated)
              <input
                required
                value={(report.colors ?? []).join(", ")}
                onChange={(e) =>
                  setReport({
                    ...report,
                    colors: e.target.value
                      .split(",")
                      .map((x) => x.trim().toLowerCase()),
                  })
                }
              />
            </label>
            <label>
              Found date / ISO time
              <input
                required
                value={report.found_at ?? ""}
                onChange={(e) =>
                  setReport({ ...report, found_at: e.target.value })
                }
              />
            </label>
            <label>
              Found location
              <input
                required
                maxLength={200}
                value={report.location ?? ""}
                onChange={(e) =>
                  setReport({ ...report, location: e.target.value })
                }
              />
            </label>
            <label>
              Current campus pickup location
              <input
                maxLength={200}
                value={report.pickup_location ?? ""}
                onChange={(e) =>
                  setReport({ ...report, pickup_location: e.target.value })
                }
              />
            </label>
            <label>
              Details
              <textarea
                maxLength={2000}
                value={report.details ?? ""}
                onChange={(e) =>
                  setReport({ ...report, details: e.target.value })
                }
              />
            </label>
            <button disabled={busy} className="fy-btn fy-btn-primary">
              Save changes
            </button>
            <button type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </form>
        </section>
      )}
      {messagesPage && data && <ClaimInbox claims={data.claims} view={messageView} busy={busy} onAction={action}
        onRefresh={reload} onError={setError} onView={item => setView([item])} />}
      {!messagesPage && reportView === "searches" && <section className="search-alerts">
        <h2>Saved searches & alerts</h2>
        <p>{data?.alerts.filter(a => !a.read).length ?? 0} new match alerts.</p>
      <section>
        <h2>Saved searches</h2>
        <p>
          Save a search from the agent. Alerts appear here when matching reports
          arrive. Optional email for new matches can be enabled in Account settings.
        </p>
        {data?.searches.map((s) => (
          <article className="account-card" key={s.id}>
            <p>
              {s.item_type} · {s.colors.join(", ")} ·{" "}
              {s.area || "All campus areas"} · Alerts {s.alerts ? "on" : "off"}
            </p>
            <div className="account-actions">
              <button
                onClick={() =>
                  api(`/api/account/searches/${s.id}/results`)
                    .then((x) => {
                      setView(x.items);
                      setNotice(
                        x.items.length
                          ? "Search results loaded below."
                          : "No matches yet.",
                      );
                    })
                    .catch((e) => setError(e.message))
                }
              >
                Check matches
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  action(`/api/account/searches/${s.id}`, "DELETE")
                }
              >
                Delete search and alerts
              </button>
            </div>
          </article>
        ))}
      </section>
      <section>
        <h2>Match alerts</h2>
        <button
          disabled={busy}
          onClick={() => action("/api/account/alerts/read", "PATCH")}
        >
          Mark alerts read
        </button>
        {data?.alerts.map((a) => (
          <article className="account-card" key={a.id}>
            <p>
              {a.read ? "Read" : "New"} ·{" "}
              {a.item
                ? `${a.item.colors.join(" ")} ${a.item.item_type}`
                : "Item is no longer available"}
            </p>
            {a.item && (
              <button
                onClick={() => {
                  location.assign(`/account/messages/pending?claim=${encodeURIComponent(a.itemId)}`);
                }}
              >
                Request return
              </button>
            )}
          </article>
        ))}
      </section>
      </section>}
      {view.length > 0 && (
        <section className="account-card">
          <h2>Item details</h2>
          {view.map((item) => (
            <article key={item.id}>
              <h3>{item.item_type}</h3>
              <p>{item.description}</p>
              {item.image_url && (
                <img
                  className="account-photo"
                  src={item.image_url}
                  alt="Approved match"
                />
              )}
              <p>{item.pickup_location}</p>
              <p>Reference: {item.id}</p>
              <button
                onClick={() => {
                  location.assign(`/account/messages/pending?claim=${encodeURIComponent(item.id)}`);
                }}
              >
                Request return
              </button>
            </article>
          ))}
          <button onClick={() => setView([])}>Close details</button>
        </section>
      )}
      {!messagesPage && reportView === "staff" && <p>Staff tools have moved to the <a href="/staff">staff workspace</a>.</p>}
    </main>
  );
}
