import { useEffect, useState, type FormEvent } from "react";
import { api, clearAccountDrafts, session } from "./api";
import "./account.css";
type Item = {
  id: string;
  item_type: string;
  colors: string[];
  brand?: string | null;
  caption?: string;
  description?: string;
  area?: string;
  found_at: string;
  image_url?: string;
  pickup_location?: string;
  revision?: number;
  analysis_status?: string;
  finder_report?: Record<string, any>;
  system?: { status: string };
};
type Claim = {
  id: string;
  itemId: string;
  evidence: string;
  status: string;
  isFinder: boolean;
  item?: Item;
};
type Search = {
  id: string;
  item_type: string;
  keywords: string;
  area: string;
  colors: string[];
  alerts: boolean;
};
type Alert = { id: string; itemId: string; read: boolean; item?: Item };
type Dashboard = {
  items: Item[];
  claims: Claim[];
  searches: Search[];
  alerts: Alert[];
  user: { id: string; username: string; staff: boolean };
  unassignedCount: number;
};
export default function AccountPage() {
  const [data, setData] = useState<Dashboard | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [claimId, setClaimId] = useState(
      new URLSearchParams(location.search).get("claim") ?? "",
    ),
    [evidence, setEvidence] = useState(""),
    [editing, setEditing] = useState<Item | null>(null),
    [report, setReport] = useState<Record<string, any>>({}),
    [types, setTypes] = useState<{ value: string; label: string }[]>([]),
    [view, setView] = useState<Item[]>([]),
    [staffItem, setStaffItem] = useState(""),
    [staffUser, setStaffUser] = useState("");
  const reload = async () => {
    setData(await api("/api/account/dashboard"));
  };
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
      history.replaceState(null, "", "/account");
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
    <main className="account-shell account-wide">
      <nav className="account-actions">
        <a href="/">FoundYou home</a>
        <a href="/found/report">Report an item</a>
        <a href="/lost/category">Find an item</a>
        <button
          onClick={async () => {
            try {
              await api("/api/account/logout", { method: "POST" });
              clearAccountDrafts();
              location.assign("/");
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Sign out
        </button>
      </nav>
      <h1>My reports and returns</h1>
      <p>
        Signed in as {session().user?.username}. Your account ID:{" "}
        <code>{session().user?.id}</code>
      </p>
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button onClick={() => reload().catch((e) => setError(e.message))}>
        Refresh
      </button>
      <section className="account-card">
        <h2>Request an item’s return</h2>
        <p>
          Describe something only the owner would know. Your answer is visible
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
              placeholder="A unique mark, contents, or another detail you remember. Avoid passwords or full ID numbers."
            />
          </label>
          <button disabled={busy} className="fy-btn fy-btn-primary">
            Send private claim
          </button>
        </form>
      </section>
      <section>
        <h2>Items I reported</h2>
        <p>
          Manual reports are saved immediately. Photo analysis retries while the
          service is running; you can also process a queued report here.
        </p>
        <button
          disabled={busy}
          onClick={() => action("/api/account/queue/process")}
        >
          Process my next pending analysis
        </button>
        {data && !data.items.length && <p>You have no reports yet.</p>}
        {data?.items.map((item) => (
          <article className="account-card" key={item.id}>
            <h3>
              {item.colors.join(" ")} {item.item_type.replace(/_/g, " ")}
            </h3>
            <p>
              Reference: {item.id} · {item.system?.status} · Analysis:{" "}
              {item.analysis_status ?? "complete"}
            </p>
            <p>{item.caption}</p>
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
              <button disabled={busy} onClick={() => edit(item)}>
                Edit report
              </button>
              <button
                disabled={busy || item.system?.status !== "available"}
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
                disabled={busy || item.system?.status !== "available"}
                onClick={() =>
                  action(`/api/account/items/${item.id}`, "PATCH", {
                    revision: item.revision ?? 1,
                    status: "resolved",
                  })
                }
              >
                Mark returned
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
      </section>
      {editing && (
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
      <section>
        <h2>Claims and returns</h2>
        {data?.claims.map((c) => (
          <article className="account-card" key={c.id}>
            <h3>
              {c.isFinder ? "Claim on your report" : "Your claim"} · {c.status}
            </h3>
            <p>Item: {c.itemId}</p>
            <p className="private-answer">Private answer: {c.evidence}</p>
            <div className="account-actions">
              {c.isFinder && c.status === "pending" && (
                <>
                  <button
                    disabled={busy}
                    onClick={() =>
                      action(`/api/account/claims/${c.id}`, "PATCH", {
                        action: "approve",
                      })
                    }
                  >
                    Approve after checking evidence
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      action(`/api/account/claims/${c.id}`, "PATCH", {
                        action: "reject",
                      })
                    }
                  >
                    Reject claim
                  </button>
                </>
              )}
              {c.isFinder && c.status === "approved" && (
                <button
                  disabled={busy}
                  onClick={() =>
                    action(`/api/account/claims/${c.id}`, "PATCH", {
                      action: "returned",
                    })
                  }
                >
                  Confirm handoff — mark returned
                </button>
              )}
              {!c.isFinder && ["approved", "returned"].includes(c.status) && (
                <button
                  onClick={() =>
                    api(`/api/account/claims/${c.id}/item`)
                      .then((x) => setView([x.item]))
                      .catch((e) => setError(e.message))
                  }
                >
                  View approved photo and pickup location
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
      <section>
        <h2>Saved searches</h2>
        <p>
          Save a search from the agent. Alerts appear here when matching reports
          arrive; no email or push messages are sent.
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
                  setClaimId(a.itemId);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Request return
              </button>
            )}
          </article>
        ))}
      </section>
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
                  setClaimId(item.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Request return
              </button>
            </article>
          ))}
          <button onClick={() => setView([])}>Close details</button>
        </section>
      )}
      {data?.user.staff && (
        <section className="account-card">
          <h2>Staff: assign older reports</h2>
          <p>
            {data.unassignedCount} older reports have no account owner. Confirm
            the finder before assigning a report.
          </p>
          <form
            className="account-form"
            onSubmit={(e) => {
              e.preventDefault();
              action("/api/account/staff/assign", "POST", {
                itemId: staffItem,
                userId: staffUser,
              });
            }}
          >
            <label>
              Report reference
              <input
                required
                value={staffItem}
                onChange={(e) => setStaffItem(e.target.value)}
              />
            </label>
            <label>
              Finder account ID
              <input
                required
                value={staffUser}
                onChange={(e) => setStaffUser(e.target.value)}
              />
            </label>
            <button disabled={busy}>Assign finder</button>
          </form>
        </section>
      )}
    </main>
  );
}
