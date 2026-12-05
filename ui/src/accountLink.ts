// The one account link shown in page headers: "Sign in" when signed out, "My items" for students, "Admin home" for admins.
import { useEffect, useState } from "react";

type Link = { href: string; label: string; name?: string };

export function useAccountLink() {
  // name: the signed-in student's name, so pages like the assistant can greet them.
  const [link, setLink] = useState<Link>({ href: "/signin", label: "Sign in" });
  useEffect(() => {
    let stop = false;
    fetch("/api/account/fy/state", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { session: { role: string } | null; student: { name: string } | null } | null) => {
        if (stop || !s) return;
        if (s.session?.role === "admin") setLink({ href: "/admin", label: "Admin home" });
        else if (s.session?.role === "student") setLink({ href: "/account", label: "My items", name: s.student?.name });
      })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  return link;
}
