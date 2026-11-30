// Exercised through the real authenticated HTTP server by check-report-flow.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function checkMessages({ request, claim, finder, owner, stranger, config, readState, transaction }) {
  const path = `/api/account/claims/${claim.id}/messages`;
  const send = (auth, text, clientId = randomUUID(), extra = {}) => request(path, {
    auth, method: "POST", json: { text, clientId, ...extra },
  });
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, { auth: stranger })).status, 404);
  assert.equal((await request(path + "/read", { auth: stranger, method: "POST", json: { through: 0 } })).status, 404);
  assert.equal((await send(stranger, "Not my conversation")).status, 404);
  assert.equal((await request(path, { auth: owner, method: "POST",
    json: { text: "test", clientId: randomUUID() }, headers: { "X-CSRF-Token": "wrong" } })).status, 403);
  assert.equal((await request(path, { auth: owner, method: "POST",
    json: { text: "test", clientId: randomUUID() }, headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await send(owner, "spoof", randomUUID(), { senderId: finder.user.id })).status, 400);
  assert.equal((await send(owner, "   ")).status, 400);
  assert.equal((await send(owner, "x".repeat(2001))).status, 400);
  assert.equal((await send(owner, "test", "invalid-id")).status, 400);
  assert.equal((await request("/api/account/claims/missing/messages", { auth: owner })).status, 404);
  assert.equal((await send(owner, "My initials are inside the case.")).status, 201);
  let thread = await (await request(path, { auth: finder })).json();
  assert.equal(thread.canReply, true, "Questions are allowed before approval");
  assert.equal(thread.messages[0].senderRole, "Claimant");
  assert.equal(thread.messages[0].isMine, false);
  assert.equal(thread.messages[0].senderId, undefined);
  let dash = await (await request("/api/account/dashboard", { auth: finder })).json();
  assert.equal(dash.claims.find(c => c.id === claim.id).unreadCount, 1);
  assert.equal((await send(finder, "Can you describe those initials?")).status, 201);
  // A stale acknowledgement cannot mark a newer incoming message read.
  assert.equal((await request(path + "/read", { auth: owner, method: "POST", json: { through: 1 } })).status, 200);
  dash = await (await request("/api/account/dashboard", { auth: owner })).json();
  assert.equal(dash.claims.find(c => c.id === claim.id).unreadCount, 1);
  await request(path + "/read", { auth: owner, method: "POST", json: { through: 2 } });
  await request(path + "/read", { auth: owner, method: "POST", json: { through: 0 } });
  dash = await (await request("/api/account/dashboard", { auth: owner })).json();
  assert.equal(dash.claims.find(c => c.id === claim.id).unreadCount, 0);
  assert.equal((await request(path + "/read", { auth: owner, method: "POST", json: { through: 100000 } })).status, 400);
  const clientId = randomUUID();
  const retries = await Promise.all([send(owner, "Retry-safe reply", clientId), send(owner, "Retry-safe reply", clientId)]);
  assert.deepEqual(retries.map(r => r.status).sort(), [200, 201]);
  assert.equal((await send(owner, "Changed payload", clientId)).status, 409);
  await Promise.all(Array.from({ length: 8 }, (_, i) => send(finder, `Follow-up ${i}`)));
  thread = await (await request(path, { auth: owner })).json();
  assert.deepEqual(thread.messages.map(m => m.sequence), Array.from({ length: 11 }, (_, i) => i + 1));
  assert.equal(thread.messages.filter(m => m.text === "Retry-safe reply").length, 1);
  const staffIds = config.staffIds;
  try {
    config.staffIds = [stranger.user.id];
    assert.equal((await send(stranger, "Staff can help coordinate this return.")).status, 201);
    thread = await (await request(path, { auth: finder })).json();
    assert.equal(thread.messages.at(-1).senderRole, "Staff");
  } finally { config.staffIds = staffIds; }
  assert.equal((await request(path, { auth: stranger })).status, 404);
  assert.doesNotMatch(JSON.stringify(await (await request("/api/account/dashboard", { auth: stranger })).json()), /initials|Retry-safe|Follow-up/);
  const state = await readState();
  const key = `messages:${owner.user.id}`, previous = state.limits[key];
  await transaction(s => { s.limits[key] = { count: 30, until: Date.now() + 60000 }; });
  assert.equal((await send(owner, "Rate-limited message")).status, 429);
  await transaction(s => { s.limits[key] = previous; });
  const originals = (await readState()).messages.filter(m => m.claimId === claim.id);
  await transaction(s => {
    for (let i = originals.length; i < 200; i++) s.messages.push({ ...originals[0],
      id: randomUUID(), clientId: randomUUID(), sequence: i + 1, text: `Cap fixture ${i}` });
  });
  assert.equal((await send(owner, "Still chatting after 200 messages")).status, 201);
  const latest = await (await request(path, { auth: owner })).json();
  assert.equal(latest.canReply, true);
  assert.equal(latest.messages.length, 50);
  assert.equal(latest.messages[0].sequence, 152);
  assert.equal(latest.messages.at(-1).sequence, 201);
  assert.equal(latest.hasOlder, true);
  assert.equal(latest.hasNewer, false);
  const allPages = [...latest.messages];
  let page = latest;
  while (page.hasOlder) {
    page = await (await request(path + `?before=${page.messages[0].sequence}`, { auth: owner })).json();
    allPages.unshift(...page.messages);
  }
  assert.deepEqual(allPages.map(m => m.sequence), Array.from({ length: 201 }, (_, i) => i + 1));
  assert.equal(new Set(allPages.map(m => m.id)).size, 201);
  const forward = await (await request(path + "?after=0", { auth: finder })).json();
  assert.equal(forward.messages.length, 50);
  assert.equal(forward.messages[0].sequence, 1);
  assert.equal(forward.hasNewer, true);
  const caughtUp = await (await request(path + "?after=201", { auth: finder })).json();
  assert.deepEqual(caughtUp.messages, []);
  assert.equal(caughtUp.canReply, true);
  for (const query of ["?before=0", "?before=00", "?after=-1", "?before=no", "?after=1&before=2", "?after=9007199254740993"])
    assert.equal((await request(path + query, { auth: owner })).status, 400);
  await transaction(s => { s.messages = s.messages.filter(m => m.claimId !== claim.id).concat(originals); });
  await transaction(s => { s.items.find(i => i.id === claim.itemId).system.status = "withdrawn"; });
  assert.equal((await send(owner, "Withdrawn report")).status, 409);
  const withdrawnDashboard = await (await request("/api/account/dashboard", { auth: owner })).json();
  assert.equal(withdrawnDashboard.claims.find(c => c.id === claim.id).reportStatus, "withdrawn",
    "History classification includes the report status without exposing another user's claims");
  const withdrawn = await (await request(path, { auth: owner })).json();
  assert.equal(withdrawn.messages.length, originals.length, "Withdrawing keeps the history readable");
  assert.match(withdrawn.closedReason, /history/);
  await transaction(s => { s.items.find(i => i.id === claim.itemId).system.status = "available"; });
  assert.equal((await request(`/api/account/claims/${claim.id}/item`, { auth: owner })).status, 403, "Messaging never approves photo access");
  assert.equal((await readState()).claims.find(c => c.id === claim.id).status, "pending");
  console.log("PASS: private chat, CSRF/origin, spoof protection, unread cursors, concurrent sends/retries, spam limits, continued chat past 200 messages, and paginated history without gaps.");
}
export async function checkReturnedMessages({ request, claimId, finder, claimant, other }) {
  const path = `/api/account/claims/${claimId}/messages`;
  for (let i = 0; i < 6; i++) {
    const auth = i % 2 ? claimant : finder;
    assert.equal((await request(path, { auth, method: "POST",
      json: { text: `After-return reply ${i}`, clientId: randomUUID() } })).status, 201);
  }
  // Reload from storage as either account: marking returned must not end or delete chat.
  for (const auth of [finder, claimant]) {
    const response = await request(path, { auth });
    assert.equal(response.status, 200);
    const thread = await response.json();
    assert.equal(thread.status, "returned");
    assert.equal(thread.canReply, true);
    assert.equal(thread.closedReason, null);
    const dashboard = await (await request("/api/account/dashboard", { auth })).json();
    assert.equal(dashboard.claims.find(c => c.id === claimId).reportStatus, "resolved");
    assert.deepEqual(thread.messages.slice(-6).map(m => m.text), Array.from({ length: 6 }, (_, i) => `After-return reply ${i}`));
  }
  assert.equal((await request(path, { auth: other })).status, 404);
  console.log("PASS: finder and claimant keep replying after return; revisiting preserves history; another claimant remains excluded.");
}
export async function checkClosedMessages({ request, claimId, auth }) {
  const path = `/api/account/claims/${claimId}/messages`;
  const response = await request(path, { auth });
  assert.equal(response.status, 200);
  const thread = await response.json();
  assert.equal(thread.canReply, false);
  assert.equal((await request(path, { auth, method: "POST", json: { text: "Closed reply", clientId: randomUUID() } })).status, 409);
}
