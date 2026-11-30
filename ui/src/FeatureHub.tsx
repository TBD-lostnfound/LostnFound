import { useEffect, useState, type FormEvent } from "react";
import SiteHeader from "./SiteHeader";
import { api } from "./api";
import { nearestDesks, type CampusDesk } from "../../shared/desks";
import "./features.css";
type Catalog = {
  item_types: { value: string; label: string }[];
  colors: string[];
  areas: string[];
};
type Card = {
  id: string;
  item_type: string;
  colors: string[];
  area: string;
  found_at?: string;
  lost_at?: string;
  mode?: string;
  status?: string;
  rewardCents?: number;
};
const today = () => new Date().toLocaleDateString("en-CA");
const label = (x: string) => x.replaceAll("_", " ");
const nav = [
  ["/lost/form", "Lost-item form"],
  ["/community", "Community feed"],
  ["/community/mine", "My lost reports & sharing"],
  ["/community/history", "Return history"],
  ["/community/tools", "Serial & pickup tools"],
  ["/community/support", "Support FoundYou"],
];
export default function FeatureHub({ section }: { section: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [feed, setFeed] = useState<any>(null),
    [profile, setProfile] = useState<any>(null),
    [dashboard, setDashboard] = useState<any>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const load = async () => {
    setError("");
    const [c, f] = await Promise.all([
      fetch("/api/items/types").then((r) => r.json()),
      fetch("/api/public/community").then((r) => r.json()),
    ]);
    setCatalog(c);
    setFeed(f);
    if (!["feed", "history"].includes(section)) {
      setProfile(await api("/api/account/lost-posts"));
      setDashboard(await api("/api/account/dashboard"));
    }
  };
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [section]);
  const run = async (path: string, body?: unknown, method = "POST") => {
    setBusy(true);
    setError("");
    try {
      const r = await api(path, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      await load();
      setNotice("Saved.");
      return r;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SiteHeader />
      <main className="feature-shell">
        <h1>
          {section === "form"
            ? "Report and search without chat"
            : section === "mine"
              ? "My lost reports & sharing"
              : section === "tools"
                ? "Private serial and pickup tools"
                : section === "support"
                  ? "Support FoundYou"
                  : section === "suggest"
                    ? "I found a similar item"
                    : section === "history"
                      ? "Community return history"
                      : "Community lost & found"}
        </h1>
        <nav className="feature-nav" aria-label="Community tools">
          {nav.map(([url, name]) => (
            <a
              key={url}
              href={url}
              aria-current={location.pathname === url ? "page" : undefined}
            >
              {name}
            </a>
          ))}
        </nav>
        {error && (
          <p role="alert" className="account-error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!catalog || !feed ? (
          <p>Loading…</p>
        ) : (
          <>
            {["feed", "history"].includes(section) && <p>{feed.notice}</p>}
            {section === "feed" && (
              <>
                <h2>People looking for an item</h2>
                <div className="feature-grid">
                  {feed.lost.length ? (
                    feed.lost.map((x: Card) => (
                      <Summary key={x.id} item={x}>
                        <a
                          className="fy-btn fy-btn-secondary"
                          href={
                            "/community/suggest?post=" +
                            encodeURIComponent(x.id)
                          }
                        >
                          I found a similar item
                        </a>
                      </Summary>
                    ))
                  ) : (
                    <p>No publicly shared lost reports yet.</p>
                  )}
                </div>
                <h2>Found items and last-seen sightings</h2>
                <div className="feature-grid">
                  {feed.found.length ? (
                    feed.found.map((x: Card) => (
                      <Summary key={x.id} item={x}>
                        {x.mode === "sighting" ? (
                          <p>
                            Last seen here — not collected. Its location may
                            have changed. Do not assume a finder is holding it.
                          </p>
                        ) : (
                          <a
                            href={
                              "/account/messages/pending?claim=" +
                              encodeURIComponent(x.id)
                            }
                          >
                            Sign in to compare and request return
                          </a>
                        )}
                      </Summary>
                    ))
                  ) : (
                    <p>
                      No explicitly shared found summaries yet. Private reports
                      remain searchable after sign-in and screening.
                    </p>
                  )}
                </div>
              </>
            )}
            {section === "history" && (
              <>
                <p>
                  Only finders who explicitly share a report appear here. No
                  names or private conversations are published. This history
                  does not decide ownership or prove every return was correct.
                </p>
                {feed.history.length ? (
                  feed.history.map((x: any) => (
                    <article className="account-card" key={x.id}>
                      <h2>{label(x.item_type)}</h2>
                      <p>
                        Marked returned {x.returned_at ?? "— date unavailable"}
                      </p>
                      <small>Reference: {x.id}</small>
                    </article>
                  ))
                ) : (
                  <p>No opted-in completed returns.</p>
                )}
              </>
            )}
            {section === "form" && (
              <LostForm catalog={catalog} busy={busy} run={run} />
            )}
            {section === "mine" && profile && (
              <>
                <p>
                  <strong>{profile.returnPoints} return points</strong> · 10
                  points per distinct code-confirmed handoff as finder. Points
                  have no cash value; no public leaderboard.
                </p>
                <h2>Lost-item reports</h2>
                {profile.posts.map((p: any) => (
                  <article className="account-card" key={p.id}>
                    <h3>
                      {label(p.item_type)} · {p.status}
                    </h3>
                    <p>
                      {p.area || "Location not known"} · {p.lost_at} ·{" "}
                      {p.public ? "Public coarse summary" : "Private report"}
                    </p>
                    <p>Private description: {p.details}</p>
                    {p.serial && <p>Private serial: {p.serial}</p>}
                    <div className="account-actions">
                      {["open", "resolved", "withdrawn"]
                        .filter((s) => s !== p.status)
                        .map((status) => (
                          <button
                            disabled={busy}
                            key={status}
                            onClick={() =>
                              void run(
                                "/api/account/lost-posts/" + p.id,
                                {
                                  revision: p.revision,
                                  status,
                                  public: p.public,
                                },
                                "PATCH",
                              )
                            }
                          >
                            Mark {status}
                          </button>
                        ))}
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(
                            "/api/account/lost-posts/" + p.id,
                            {
                              revision: p.revision,
                              status: p.status,
                              public: !p.public,
                            },
                            "PATCH",
                          )
                        }
                      >
                        {p.public
                          ? "Hide from public feed"
                          : "Share coarse summary publicly"}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Permanently delete this lost report and its suggestions?",
                            )
                          )
                            void run(
                              "/api/account/lost-posts/" + p.id,
                              undefined,
                              "DELETE",
                            );
                        }}
                      >
                        Delete this lost report
                      </button>
                    </div>
                    {p.suggestions.length > 0 && (
                      <>
                        <h4>Finders suggested these reports</h4>
                        {p.suggestions.map((s: any) => (
                          <p key={s.id}>
                            {s.item.description} ·{" "}
                            <a
                              href={
                                "/account/messages/pending?claim=" +
                                encodeURIComponent(s.item.id)
                              }
                            >
                              Compare and submit private ownership evidence
                            </a>
                          </p>
                        ))}
                      </>
                    )}
                  </article>
                ))}
                {!profile.posts.length && (
                  <p>
                    No lost reports saved.{" "}
                    <a href="/lost/form">Use the lost-item form</a>.
                  </p>
                )}
                <h2>Found-report public sharing</h2>
                <p>
                  This shares only item type, colours, coarse campus area and
                  day. Names, exact pickup details, notes, serials and photos
                  stay private. Previously seen summaries cannot be recalled.
                </p>
                {dashboard?.items
                  .filter((i: any) => i.finder_report && !i.deletion_pending)
                  .map((i: any) => (
                    <article className="account-card" key={i.id}>
                      <h3>
                        {label(i.item_type)} ·{" "}
                        {i.finder_report.report_mode === "sighting"
                          ? "Not collected"
                          : "Collected"}
                      </h3>
                      <p>
                        Public feed:{" "}
                        {i.finder_report.public_listing ? "On" : "Off"}
                      </p>
                      {i.finder_report.report_mode === "sighting" && <button disabled={busy} onClick={()=>{if(window.confirm("I confirm I have now physically collected this item and can arrange its return."))void run("/api/account/items/"+i.id,{revision:i.revision??1,report:{...i.finder_report,report_mode:"collected",collected_confirmed:true}},"PATCH");}}>I have now collected this item</button>}
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(
                            "/api/account/items/" + i.id,
                            {
                              revision: i.revision ?? 1,
                              report: {
                                ...i.finder_report,
                                public_listing: !i.finder_report.public_listing,
                              },
                            },
                            "PATCH",
                          )
                        }
                      >
                        {i.finder_report.public_listing
                          ? "Remove public summary"
                          : "Explicitly share public summary"}
                      </button>
                    </article>
                  ))}
              </>
            )}
            {section === "suggest" && dashboard && (
              <SimilarForm
                posts={feed.lost}
                items={dashboard.items}
                run={run}
                busy={busy}
              />
            )}
            {section === "tools" && (
              <>
                <SerialTool />
                <DeskTool />
              </>
            )}
            {section === "support" && <Support feed={feed} profile={profile} />}
          </>
        )}
      </main>
    </>
  );
}
function Summary({
  item: x,
  children,
}: {
  item: Card;
  children?: React.ReactNode;
}) {
  return (
    <article className="account-card">
      <h3>
        {x.colors.join(" ")} {label(x.item_type)}
      </h3>
      <p>
        {x.area || "Campus area not known"} · {x.lost_at ?? x.found_at}
      </p>
      {Boolean(x.rewardCents) && (
        <p>
          Voluntary reward pledge: ${(x.rewardCents! / 100).toFixed(2)}. Not
          held or guaranteed by FoundYou. Never pay to prove ownership or unlock
          a return.
        </p>
      )}
      {children}
    </article>
  );
}
function LostForm({
  catalog,
  busy,
  run,
}: {
  catalog: Catalog;
  busy: boolean;
  run: (p: string, b?: unknown, m?: string) => Promise<any>;
}) {
  const [type, setType] = useState(catalog.item_types[0]?.value ?? "other"),
    [colors, setColors] = useState<string[]>([]),
    [area, setArea] = useState(""),
    [date, setDate] = useState(today()),
    [details, setDetails] = useState(""),
    [serial, setSerial] = useState(""),
    [reward, setReward] = useState("0"),
    [publish, setPublish] = useState(false),
    [results, setResults] = useState<any>(null),
    [error, setError] = useState(""),
    [searching, setSearching] = useState(false);
  const search = async (broaden = false) => {
    setSearching(true);
    setError("");
    try {
      setResults(
        await api("/api/account/find-matches", {
          method: "POST",
          body: JSON.stringify({
            item_type: type,
            colors,
            area,
            lost_at: date,
            keywords: "",
            broaden,
          }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };
  return (
    <>
      <form
        className="account-card account-form"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <p>
          Search without speaking to the agent. Saving a report keeps private
          identifying details for you; it does not approve a claim or publish
          those details.
        </p>
        <label>
          Item type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {catalog.item_types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Colours (leave empty if unknown)</legend>
          {catalog.colors.map((c) => (
            <label className="feature-colour" key={c}>
              <input
                type="checkbox"
                checked={colors.includes(c)}
                onChange={(e) =>
                  setColors(
                    e.target.checked
                      ? [...colors, c]
                      : colors.filter((x) => x !== c),
                  )
                }
              />
              {c}
            </label>
          ))}
        </fieldset>
        <label>
          Last seen date
          <input
            type="date"
            required
            max={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Campus area
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Unknown / all areas</option>
            {catalog.areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Private identifying description
          <textarea
            maxLength={2000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Unique details you would use to support a claim"
          />
        </label>
        <label>
          Private serial number (optional)
          <input
            maxLength={80}
            value={serial}
            onChange={(e) => setSerial(e.target.value)}
          />
        </label>
        <label>
          Voluntary reward pledge in USD (optional; $0–$200)
          <input
            type="number"
            min="0"
            max="200"
            step=".01"
            value={reward}
            onChange={(e) => setReward(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={publish}
            onChange={(e) => setPublish(e.target.checked)}
          />
          I choose to publish a coarse summary (type, colours, area, date and
          optional reward) so finders can suggest similar items.
        </label>
        <p>
          Keep names, ID numbers, precise locations and serials in the private
          fields. Rewards are voluntary promises, not escrow or a requirement to
          return property.
        </p>
        <div className="account-actions">
          <button disabled={searching}>Search reports</button>
          <button
            type="button"
            disabled={busy || details.trim().length < 5}
            onClick={async () => {
              if (
                await run("/api/account/lost-posts", {
                  item_type: type,
                  colors,
                  area,
                  lost_at: date,
                  details,
                  serial,
                  rewardCents: Math.round(Number(reward) * 100),
                  public: publish,
                })
              )
                location.assign("/community/mine");
            }}
          >
            Save lost-item report
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {results && (
        <section>
          <h2>Possible matches</h2>
          {!results.items.length && <p>No matches found yet.</p>}
          {results.canBroaden && (
            <button disabled={searching} onClick={() => void search(true)}>
              Broaden search to all campus areas
            </button>
          )}
          <div className="feature-grid">
            {results.items.map((i: Card) => (
              <Summary item={i} key={i.id}>
                <a
                  href={
                    "/account/messages/pending?claim=" +
                    encodeURIComponent(i.id)
                  }
                >
                  Compare and request return
                </a>
              </Summary>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
function SimilarForm({
  posts,
  items,
  run,
  busy,
}: {
  posts: Card[];
  items: any[];
  run: (p: string, b?: unknown) => Promise<any>;
  busy: boolean;
}) {
  const post = posts.find(
    (p) => p.id === new URLSearchParams(location.search).get("post"),
  );
  const [itemId, setItemId] = useState("");
  return !post ? (
    <p>This public lost report is no longer available.</p>
  ) : (
    <form
      className="account-card account-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await run("/api/account/lost-posts/" + post.id + "/similar", {
            itemId,
          })
        )
          location.assign("/community/mine");
      }}
    >
      <Summary item={post} />
      <p>
        Only suggest an item you collected and reported. The owner receives a
        safe summary and must still submit identifying evidence through the
        existing claim process.
      </p>
      <label>
        Your found report
        <select
          required
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
        >
          <option value="">Choose report</option>
          {items
            .filter(
              (i) =>
                i.system?.status === "available" &&
                i.finder_report?.report_mode !== "sighting",
            )
            .map((i) => (
              <option key={i.id} value={i.id}>
                {label(i.item_type)} · {i.id}
              </option>
            ))}
        </select>
      </label>
      <button disabled={busy || !itemId}>Send similar-item suggestion</button>
      <a href="/found/report">Report a found item first</a>
    </form>
  );
}
export function SerialTool() {
  const [result, setResult] = useState<string[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="account-card account-form">
      <h2>Scan a serial label</h2>
      <p>
        Use a close, readable photo labelled “Serial” or “S/N”. OCR stays
        private and may misread characters. Never scan government, student or
        payment cards. Nothing is saved automatically.
      </p>
      <label>
        Serial-label photo
        <input
          type="file"
          accept="image/*,.heic,.heif"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            setError("");
            setResult(null);
            try {
              const f = new FormData();
              f.append("photo", file);
              setResult(
                (
                  await api("/api/items/serial-scan", {
                    method: "POST",
                    body: f,
                    signal: AbortSignal.timeout(30000),
                  })
                ).candidates,
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {busy && <p role="status">Reading serial label…</p>}
      {error && <p role="alert">{error}</p>}
      {result?.length === 0 && (
        <p>No labelled serial was found. Type it manually in your report.</p>
      )}
      {result?.map((s) => (
        <label key={s}>
          Possible serial
          <input readOnly value={s} onFocus={(e) => e.target.select()} />
        </label>
      ))}
    </section>
  );
}
export function DeskTool() {
  const [desks, setDesks] = useState<CampusDesk[]>([]),
    [near, setNear] = useState<ReturnType<typeof nearestDesks> | null>(null),
    [message, setMessage] = useState(""),
    [sensitive, setSensitive] = useState(false);
  useEffect(() => {
    fetch("/api/public/campus/desks")
      .then((r) => r.json())
      .then((d) => setDesks(d.desks))
      .catch(() => setMessage("Could not load configured desks."));
  }, []);
  return (
    <section className="account-card">
      <h2>Pickup desk suggestions</h2>
      <p>
        Locations and intake instructions are configured by app staff. Confirm a
        desk accepts the item and check its posted hours. Found location and
        current holding location are separate.
      </p>
      <label>
        <input
          type="checkbox"
          checked={sensitive}
          onChange={(e) => {
            setSensitive(e.target.checked);
            setNear(null);
          }}
        />
        Sensitive item, ID or medication — show appropriate desks only
      </label>
      <p>
        <button
          onClick={() => {
            setMessage("");
            if (!navigator.geolocation) {
              setMessage(
                "Location is unavailable. Choose a configured desk manually.",
              );
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (p) => {
                setNear(
                  nearestDesks(
                    desks,
                    p.coords.latitude,
                    p.coords.longitude,
                    sensitive,
                  ),
                );
                setMessage(
                  `Approximate location, accuracy ${Math.round(p.coords.accuracy)} m. Coordinates stay on this device.`,
                );
              },
              () =>
                setMessage(
                  "Location permission was unavailable. Choose a desk manually.",
                ),
              { timeout: 10000, maximumAge: 60000 },
            );
          }}
        >
          Use my location to suggest nearby desks
        </button>
      </p>
      <p>{sensitive ? "Use an authorized sensitive-item desk and its intake procedure. Do not promise a direct handoff of an ID, payment card or medication." : "For an ordinary item, compare an authorized desk with a direct handoff arranged in Messages after claim approval. Agree on a safe public meeting place and verify the handoff code."}</p>
      {message && <p role="status">{message}</p>}
      {(
        near ?? desks.filter((d) => d.active && (!sensitive || d.sensitive))
      ).map((d) => (
        <article key={d.id}>
          <h3>{d.name}</h3>
          <p>
            {d.area}
            {"metres" in d ? ` · about ${d.metres} m away` : ""}
          </p>
          <p>{d.hours}</p>
          <p>{d.instructions}</p>
        </article>
      ))}
      {!desks.length && (
        <p>
          No desks have been configured. Do not treat a suggested location as an
          official campus partnership. Use the institution’s published
          lost-property procedure.
        </p>
      )}
    </section>
  );
}
function Support({ feed, profile }: { feed: any; profile: any }) {
  const [kind, setKind] = useState("donation"),
    [amount, setAmount] = useState("5"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [payments, setPayments] = useState<any[]>([]),
    [request, setRequest] = useState(crypto.randomUUID());
  useEffect(() => {
    api("/api/account/support/payments")
      .then((x) => setPayments(x.payments))
      .catch(() => {});
  }, []);
  return (
    <section className="account-card account-form">
      <h2>Optional support</h2>
      <p>
        Reporting, searching, claiming and returning remain available without
        payment. Return points have no cash value. Donations and sponsorships
        never buy staff access, claim priority or institutional endorsement.
      </p>
      {profile?.supporter && (
        <p>You have an active provider-confirmed supporter subscription.</p>
      )}
      {!feed.payments.donations && (
        <p>
          Payments are disabled until the administrator configures Stripe and
          verified webhooks. No money moves in the default local build.
        </p>
      )}
      <form
        className="account-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await api("/api/account/support/checkout", {
              method: "POST",
              body: JSON.stringify({
                clientId: request,
                kind,
                amount: Math.round(Number(amount) * 100),
              }),
            });
            location.assign(r.url);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Support type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setRequest(crypto.randomUUID());
            }}
          >
            <option value="donation">One-time donation</option>
            <option
              value="subscription"
              disabled={!feed.payments.subscriptions}
            >
              Optional supporter subscription
            </option>
            <option value="sponsorship">Sponsorship contribution</option>
          </select>
        </label>
        {kind !== "subscription" && (
          <label>
            USD amount
            <input
              type="number"
              min="1"
              max="1000"
              step=".01"
              required
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setRequest(crypto.randomUUID());
              }}
            />
          </label>
        )}
        <p>
          Subscriptions use the administrator’s configured recurring price.
          Stripe shows the exact amount, frequency and cancellation terms before
          confirmation. A checkout redirect alone never confirms payment.
        </p>
        <button disabled={busy || !feed.payments.donations}>
          Continue to provider checkout
        </button>
      </form>
      <button
        onClick={async () => {
          try {
            const r = await api("/api/account/support/portal", {
              method: "POST",
              body: "{}",
            });
            location.assign(r.url);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Manage or cancel provider subscription
      </button>
      {error && <p role="alert">{error}</p>}
      <h3>Your payment records</h3>
      {payments.length ? (
        payments.map((p) => (
          <p key={p.id}>
            {p.kind} · {p.status} · {p.createdAt.slice(0, 10)}
          </p>
        ))
      ) : (
        <p>No provider-confirmed records yet.</p>
      )}
      <p className="mobile-install-note">
        Installable web app: on a supported browser, choose Install app or Add
        to Home Screen. Private pages still require an online connection.
      </p>
      <h3>Sponsors</h3>
      {feed.sponsors.length ? (
        feed.sponsors.map((s: any) => (
          <a
            key={s.id}
            href={s.url}
            target="_blank"
            rel="noopener noreferrer sponsored"
          >
            {s.name}
          </a>
        ))
      ) : (
        <p>No sponsors have been published.</p>
      )}
    </section>
  );
}
