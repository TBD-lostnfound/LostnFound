// Every report gets a short drop-off code made from its id. The finder shows it at any lost and found
// location, and the admin's check-in looks it up (see demo/live.ts and demo/AdminPage.tsx).
export function dropOffCode(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `F-${String(1000 + (h % 9000))}`;
}
