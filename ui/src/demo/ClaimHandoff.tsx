// /demo/claim?item=…: where the assistant's "This might be mine" lands (no item = "Keep looking and email me").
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
      if (itemId) claimItem(d, id, itemId);
    });
    const desk = deskById(s, item?.deskId);
    toast(!itemId ? "Saved to My items. We'll email you when an admin has something like it."
      : item?.stage === "reported" || !desk ? "Saved. We'll tell the admin as soon as it's handed in." : `Saved and sent to the ${adminName(desk)}.`);
    navigate(`/demo/account/items/${id}`);
  };
  const ready = Boolean(item) || !itemId; // "keep looking" has no item to wait for
  useEffect(() => { if (ready && s.session?.role === "student") finish(); }, [ready, s.session?.role]);

  return (
    <div className="pt-app">
      <header className="pt-topbar"><div className="pt-topbar-inner">
        <a href="/" className="fy-logo pt-logo" aria-label="FoundYou home"><span className="fy-logo-icon" aria-hidden="true"><Search size={18} strokeWidth={2.4} /></span>FoundYou</a>
      </div></header>
      <main id="pt-main" className="pt-main">
        <h1 tabIndex={-1}>{itemId ? "This might be yours" : "Keep looking"}</h1>
        {!itemId ? <>
            <p className="pt-lead">We'll save your search and email you when a lost and found admin has something like it.</p>
            {s.session?.role !== "student" && <InlineSignIn reason="To keep looking and email you" onSignedIn={finish} onCancel={() => history.back()} />}
          </>
        : !item ? (looked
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
