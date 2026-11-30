import { useEffect, useState } from "react";
import { api } from "./api";
import type { CampusDesk } from "../../shared/desks";
export default function CampusAdmin() {
  const [desks, setDesks] = useState<CampusDesk[]>([]),
    [sponsors, setSponsors] = useState<
      { id: string; name: string; url: string; active: boolean }[]
    >([]),
    [areas, setAreas] = useState<string[]>([]),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    Promise.all([
      api("/api/account/staff/desks"),
      fetch("/api/items/types").then((r) => r.json()),
    ])
      .then(([r, c]) => {
        setRevision(r.revision);
        setDesks(r.desks);
        setSponsors(r.sponsors);
        setAreas(c.areas);
      })
      .catch((e) => setError(e.message));
  }, []);
  const save = async (kind: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      const saved = await api("/api/account/staff/" + kind, {
        method: "PUT",
        body: JSON.stringify({ ...(body as object), revision }),
      });
      setRevision(saved.revision);
      setNotice(
        "Configuration saved. Verify these details against the desk’s actual intake policy.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const change = (id: string, key: keyof CampusDesk, value: unknown) =>
    setDesks((ds) => ds.map((d) => (d.id === id ? { ...d, [key]: value } : d)));
  return (
    <section className="staff-card">
      <h2>Campus desks & sponsors</h2>
      <button
        disabled={busy}
        onClick={() => {
          if (
            window.confirm(
              "Reload saved configuration and discard local edits?",
            )
          )
            api("/api/account/staff/desks")
              .then((r) => {
                setRevision(r.revision);
                setDesks(r.desks);
                setSponsors(r.sponsors);
              })
              .catch((e) => setError(e.message));
        }}
      >
        Reload saved desk and sponsor settings
      </button>
      <p>
        Publish only locations your organization has authorized to receive
        items. A configuration entry is not evidence of an Emory partnership.
        Confirm coordinates, operating hours and sensitive-item procedures.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {desks.map((d) => (
        <fieldset key={d.id} disabled={busy} className="account-form">
          <legend>{d.name || "New desk"}</legend>
          <label>
            Name
            <input
              value={d.name}
              maxLength={100}
              onChange={(e) => change(d.id, "name", e.target.value)}
            />
          </label>
          <label>
            Campus area
            <select
              value={d.area}
              onChange={(e) => change(d.id, "area", e.target.value)}
            >
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Latitude
            <input
              type="number"
              min={-90}
              max={90}
              step="any"
              value={d.lat}
              onChange={(e) => change(d.id, "lat", Number(e.target.value))}
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              min={-180}
              max={180}
              step="any"
              value={d.lng}
              onChange={(e) => change(d.id, "lng", Number(e.target.value))}
            />
          </label>
          <label>
            Posted hours
            <input
              maxLength={300}
              value={d.hours}
              onChange={(e) => change(d.id, "hours", e.target.value)}
            />
          </label>
          <label>
            Intake and pickup instructions
            <textarea
              maxLength={1000}
              value={d.instructions}
              onChange={(e) => change(d.id, "instructions", e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={d.sensitive}
              onChange={(e) => change(d.id, "sensitive", e.target.checked)}
            />
            Authorized for sensitive items under our policy
          </label>
          <label>
            <input
              type="checkbox"
              checked={d.active}
              onChange={(e) => change(d.id, "active", e.target.checked)}
            />
            Publish this desk
          </label>
          <button
            onClick={() => setDesks((x) => x.filter((i) => i.id !== d.id))}
          >
            Remove desk
          </button>
        </fieldset>
      ))}
      <div className="account-actions">
        <button
          disabled={busy || desks.length >= 30}
          onClick={() =>
            setDesks([
              ...desks,
              {
                id: crypto.randomUUID(),
                name: "",
                area: areas[0] ?? "",
                lat: 0,
                lng: 0,
                instructions: "",
                hours: "",
                sensitive: false,
                active: false,
              },
            ])
          }
        >
          Add desk
        </button>
        <button disabled={busy} onClick={() => void save("desks", { desks })}>
          Save configured desks
        </button>
      </div>
      <h3>Published sponsors</h3>
      <p>
        Sponsorship never grants account permissions or claim priority. Add a
        name only after approval; payment alone does not publish a sponsor.
      </p>
      {sponsors.map((s) => (
        <fieldset key={s.id} disabled={busy} className="account-form">
          <label>
            Name
            <input
              maxLength={100}
              value={s.name}
              onChange={(e) =>
                setSponsors((x) =>
                  x.map((a) =>
                    a.id === s.id ? { ...a, name: e.target.value } : a,
                  ),
                )
              }
            />
          </label>
          <label>
            HTTPS website
            <input
              type="url"
              value={s.url}
              onChange={(e) =>
                setSponsors((x) =>
                  x.map((a) =>
                    a.id === s.id ? { ...a, url: e.target.value } : a,
                  ),
                )
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={s.active}
              onChange={(e) =>
                setSponsors((x) =>
                  x.map((a) =>
                    a.id === s.id ? { ...a, active: e.target.checked } : a,
                  ),
                )
              }
            />
            Publish approved sponsor
          </label>
          <button
            onClick={() => setSponsors((x) => x.filter((a) => a.id !== s.id))}
          >
            Remove sponsor
          </button>
        </fieldset>
      ))}
      <div className="account-actions">
        <button
          disabled={busy || sponsors.length >= 20}
          onClick={() =>
            setSponsors([
              ...sponsors,
              { id: crypto.randomUUID(), name: "", url: "", active: false },
            ])
          }
        >
          Add sponsor
        </button>
        <button
          disabled={busy}
          onClick={() => void save("sponsors", { sponsors })}
        >
          Save sponsors
        </button>
      </div>
    </section>
  );
}
