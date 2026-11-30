import { useEffect, useState } from "react";
import { api } from "./api";
import { nearestDesks, type CampusDesk } from "../../shared/desks";
import "./features.css";
export function BeforeAnalysisCrop({
  file,
  onCommit,
  onCancel,
}: {
  file: File;
  onCommit: (f: File, cropped: boolean) => void;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState(""),
    [crop, setCrop] = useState({ x: 0, y: 0, width: 1, height: 1 }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <section className="report-card before-crop">
      <h2>Select the object before AI reads it</h2>
      <p>
        Use the full photo, or set a crop around the item. Only the selected
        image will be analyzed and saved with this report. The uncropped source
        stays on this device only if you enable photo draft recovery.
      </p>
      <div className="preview-canvas">
        <img src={url} alt="Choose the object in this photo" />
        <span
          className="preview-crop"
          style={{
            left: crop.x * 100 + "%",
            top: crop.y * 100 + "%",
            width: crop.width * 100 + "%",
            height: crop.height * 100 + "%",
          }}
        />
      </div>
      <fieldset disabled={busy}>
        <legend>Crop (% of this photo)</legend>
        <div className="rect-inputs">
          {(["x", "y", "width", "height"] as const).map((k) => (
            <label key={k}>
              {{ x: "Left", y: "Top", width: "Width", height: "Height" }[k]}
              <input
                type="number"
                min={k === "x" || k === "y" ? 0 : 1}
                max={100}
                value={Math.round(crop[k] * 100)}
                onChange={(e) =>
                  setCrop({ ...crop, [k]: Number(e.target.value) / 100 })
                }
              />
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="account-actions">
        <button
          className="fy-btn fy-btn-secondary"
          type="button"
          disabled={busy}
          onClick={() => onCommit(file, false)}
        >
          Use whole photo and continue
        </button>
        <button
          className="fy-btn fy-btn-secondary"
          type="button"
          disabled={
            busy ||
            crop.width < 0.01 ||
            crop.height < 0.01 ||
            crop.x + crop.width > 1.000001 ||
            crop.y + crop.height > 1.000001
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const body = new FormData();
              body.append("photo", file);
              body.append("crop", JSON.stringify(crop));
              const d = await api("/api/items/prepare", {
                method: "POST",
                body,
                signal: AbortSignal.timeout(30000),
              });
              const bytes = Uint8Array.from(atob(d.jpeg), (c) =>
                c.charCodeAt(0),
              );
              onCommit(
                new File([bytes], "cropped-item.jpg", { type: "image/jpeg" }),
                true,
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Apply crop and continue
        </button>
        <button className="fy-btn fy-btn-secondary" type="button" disabled={busy} onClick={onCancel}>
          Cancel selection
        </button>
      </div>
    </section>
  );
}
export function LocationAssist({ onArea }: { onArea: (area: string) => void }) {
  const [desks, setDesks] = useState<CampusDesk[]>([]),
    [hint, setHint] = useState("");
  useEffect(() => {
    fetch("/api/public/campus/desks")
      .then((r) => r.json())
      .then((d) => setDesks(d.desks))
      .catch(() => {});
  }, []);
  return (
    <details className="report-location-assist">
      <summary>Suggest an area from my current location <span>(optional)</span></summary>
      <p>
        Your current position is not necessarily where you found the item.
        Location is requested only when you press this button, stays on your
        device, and is not saved. Review the suggested campus area.
      </p>
      <button
        className="fy-btn fy-btn-secondary"
        type="button"
        onClick={() => {
          if (!navigator.geolocation) {
            setHint("Location is unavailable; select the area manually.");
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (p) => {
              const d = nearestDesks(
                desks,
                p.coords.latitude,
                p.coords.longitude,
              )[0];
              if (d && d.metres <= 1500) {
                onArea(d.area);
                setHint(
                  `Suggested ${d.area}, near ${d.name}; accuracy about ${Math.round(p.coords.accuracy)} m. Confirm the actual found area below.`,
                );
              } else
                setHint(
                  "No nearby configured campus desk. Select the area manually.",
                );
            },
            () =>
              setHint(
                "Location permission was unavailable. Select the area manually.",
              ),
            { timeout: 10000, maximumAge: 60000 },
          );
        }}
      >
        Suggest campus area from my current location
      </button>
      {hint && <p role="status">{hint}</p>}
    </details>
  );
}
