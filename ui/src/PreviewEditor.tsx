import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Item } from "./accountTypes";
import { api } from "./api";
type Rect = { x: number; y: number; width: number; height: number };
const full = { x: 0, y: 0, width: 1, height: 1 };
export default function PreviewEditor({ item, onSaved, onClose }: { item: Item; onSaved: () => Promise<void>; onClose: () => void }) {
  const [crop, setCrop] = useState<Rect>(item.preview_edit?.crop ?? full), [blur, setBlur] = useState<Rect[]>(item.preview_edit?.blur ?? []);
  const [visible, setVisible] = useState(!item.preview_hidden);
  const [mode, setMode] = useState<"crop" | "blur">("blur"), [box, setBox] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView({ block: "start" }); }, []);
  const image = useRef<HTMLImageElement>(null), origin = useRef<{ x: number; y: number } | null>(null);
  const point = (e: PointerEvent) => { const r = image.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  const move = (e: PointerEvent) => { if (!origin.current) return; const p = point(e), o = origin.current; setBox({ x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), width: Math.abs(o.x - p.x), height: Math.abs(o.y - p.y) }); };
  const commit = (e: PointerEvent) => { if (!origin.current) return; const p = point(e), o = origin.current;
    const r = { x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), width: Math.abs(o.x - p.x), height: Math.abs(o.y - p.y) };
    origin.current = null; setBox(null); if (r.width < .01 || r.height < .01) return;
    if (mode === "crop") setCrop(r); else setBlur(b => b.length < 12 ? [...b, r] : b); setSaved(false);
  };
  const style = (r: Rect) => ({ left: `${100 * r.x}%`, top: `${100 * r.y}%`, width: `${100 * r.width}%`, height: `${100 * r.height}%` });
  return <section ref={panel} className="account-card preview-editor" aria-labelledby="preview-heading">
    <h2 id="preview-heading">Edit search preview</h2><p>The original stays private and unchanged. Crop the preview, or cover sensitive details with opaque blur areas. Review the saved preview before sharing.</p>
    <p>Previously viewed or downloaded previews cannot be recalled.</p>
    {error && <p role="alert" className="account-error">{error}</p>}
    <div className="account-actions"><button aria-pressed={mode === "crop"} onClick={() => setMode("crop")}>Draw crop</button><button aria-pressed={mode === "blur"} onClick={() => setMode("blur")}>Draw privacy cover</button></div>
    <div className="preview-canvas" onPointerDown={e => { if (busy || !image.current?.complete) return; e.currentTarget.setPointerCapture(e.pointerId); origin.current = point(e); }} onPointerMove={move} onPointerUp={commit} onPointerCancel={() => { origin.current = null; setBox(null); }}>
      <img ref={image} src={item.image_url} alt="Original report photo for editing its search preview" draggable={false} onError={() => setError("The original photo could not be loaded. Refresh and try again.")} />
      <span className="preview-crop" style={style(crop)} />{blur.map((r, i) => <span key={i} className="preview-redaction" style={style(r)} />)}{box && <span className="preview-selection" style={style(box)} />}
    </div>
    <p>Drag over the image, or use the percentage controls below. Sensitive areas are covered, not just softened.</p>
    <fieldset disabled={busy}><legend>Crop (% of original)</legend><RectInputs value={crop} onChange={v => { setCrop(v); setSaved(false); }} /></fieldset>
    {blur.map((r, i) => <fieldset key={i} disabled={busy}><legend>Privacy cover {i + 1}</legend><RectInputs value={r} onChange={v => { setBlur(b => b.map((old, n) => n === i ? v : old)); setSaved(false); }} /><button onClick={() => { setBlur(b => b.filter((_, n) => n !== i)); setSaved(false); }}>Remove cover {i + 1}</button></fieldset>)}
    <label className="community-checkbox"><input type="checkbox" checked={visible} onChange={e => { setVisible(e.target.checked); setSaved(false); }} />Share this edited preview with signed-in searchers</label>
    <div className="account-actions"><button disabled={busy || blur.length >= 12} onClick={() => { setBlur(b => [...b, { x: .1, y: .1, width: .3, height: .2 }]); setSaved(false); }}>Add privacy cover</button>
      <button disabled={busy} onClick={() => { setCrop(full); setBlur([]); setSaved(false); }}>Reset edits</button>
      <button className="fy-btn fy-btn-primary" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await api(`/api/account/items/${item.id}/preview`, { method: "PUT", body: JSON.stringify({ revision: item.revision ?? 1, edit: { crop, blur }, visible }) }); setSaved(true); await onSaved(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>Save preview</button>
      <button disabled={busy} onClick={onClose}>Close preview editor</button></div>
    {saved && <div role="status"><p>{visible ? "Saved and shared your edited preview." : "Saved. Search preview is hidden."} The original photo was preserved.</p><img className="saved-preview" src={`/api/items/${item.id}/preview?edited=${Date.now()}`} alt="Saved search preview with your edits" /></div>}
  </section>;
}
function RectInputs({ value, onChange }: { value: Rect; onChange: (r: Rect) => void }) {
  return <div className="rect-inputs">{(["x", "y", "width", "height"] as const).map(k => <label key={k}>{({ x: "Left", y: "Top", width: "Width", height: "Height" })[k]}<input type="number" min={k === "x" || k === "y" ? 0 : 1} max={100} step={1} value={Math.round(value[k] * 100)} onChange={e => onChange({ ...value, [k]: Number(e.target.value) / 100 })} /></label>)}</div>;
}
