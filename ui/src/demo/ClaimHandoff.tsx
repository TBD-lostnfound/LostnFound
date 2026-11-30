// /demo/claim?item=…: where the real assistant's "This might be mine" lands.
// It carries what the person told the assistant, asks them to sign in (demo student) if needed,
// then saves the search to their account and tells the admin, like the demo assistant does.
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { InlineSignIn } from "./Assistant";
import { categoryOf, syncRealItems } from "./live";
import { Link, navigate } from "./parts";
import { adminName, claimItem, deskById, startSearch, toast, update, useStore } from "./store";

export default function ClaimHandoff() {
  const s = useStore();
  const q = new URLSearchParams(location.search);
  const itemId = q.get("item") ?? "";
  const type = q.get("type") ?? "other";
  const item = s.items.find((i) => i.id === itemId);
  const [looked, setLooked] = useState(false);
  useEffect(() => { void syncRealItems().catch(() => {}).finally(() => setLooked(true)); }, []);

  const finish = () => {
    let id = "";
    update((d) => {
      id = startSearch(d, {
        title: type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
        category: categoryOf(type), lostArea: q.get("area") || "Not sure",
        lostWhen: (q.get("when") || new Date().toISOString()).slice(0, 10), description: q.get("details") ?? "",
      });
      claimItem(d, id, itemId);
    });
    const desk = deskById(s, item?.deskId);
    toast(item?.stage === "reported" || !desk ? "Saved. We'll tell the admin as soon as it's handed in." : `Saved and sent to the ${adminName(desk)}.`);
    navigate(`/demo/account/items/${id}`);
  };
  useEffect(() => { if (item && s.session?.role === "student") finish(); }, [Boolean(item), s.session?.role]);

  return (
    <div className="pt-app">
      <header className="pt-topbar"><div className="pt-topbar-inner">
        <a href="/" className="fy-logo pt-logo" aria-label="FoundYou home"><span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou</a>
      </div></header>
      <main id="pt-main" className="pt-main">
        <h1 tabIndex={-1}>This might be yours</h1>
        {!item ? (looked
          ? <p className="pt-lead">We couldn't find that item. It may have been returned already. <Link to="/demo/lost">Search again</Link></p>
          : <p className="pt-lead" role="status">Loading…</p>)
          : <>
            <p className="pt-lead">The admin will check it with you before you collect it.</p>
            {s.session?.role !== "student" && <InlineSignIn reason="To tell the admin it might be yours" onSignedIn={finish} onCancel={() => history.back()} />}
          </>}
      </main>
    </div>
  );
}
