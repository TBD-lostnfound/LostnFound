import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHmac, generateKeyPairSync, sign } from "node:crypto";
import sharp from "sharp";
import { queueExpired } from "./src/maintenance.ts";
import { config } from "./src/config.ts";
import { readState, transaction } from "./src/state.ts";
import { nearestDesks } from "../shared/desks.ts";
import { rank } from "../shared/matching.ts";
import { scanSerial } from "./src/serial-scan.ts";
const saved = { ...config },
  oldFetch = globalThis.fetch,
  dir = await mkdtemp(join(tmpdir(), "foundyou-extra-"));
Object.assign(config, {
  dataDir: dir,
  gcsBucket: "",
  port: 0,
  host: "127.0.0.1",
  publicOrigin: "http://localhost:5174",
  serviceToken: "extension-test-service-token-32-characters",
  staffIds: [],
  sensitiveRouting: true,
  safetyEnabled: false,
  retentionEnabled: false,
  openrouterKey: "",
  resendKey: "",
  emailFrom: "",
  localMode: false,
  turnstileSiteKey: "",
  turnstileSecret: "",
  stripeKey: "",
  stripeWebhook: "",
  oidcIssuer: "",
  oidcClientId: "",
  oidcSecret: "",
});
let base,
  server,
  checkoutCount = 0,
  nonce = "",
  badNonce = false,
  badSignature = false;
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwt = (claims) => {
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url"),
    body = enc({ alg: "RS256", kid: "test" }) + "." + enc(claims);
  return (
    body +
    "." +
    sign(
      "sha256",
      Buffer.from(badSignature ? body + "forged" : body),
      privateKey,
    ).toString("base64url")
  );
};
globalThis.fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (base && url.startsWith(base + "/")) return oldFetch(input, init);
  if (url === "https://api.stripe.com/v1/checkout/sessions") {
    checkoutCount++;
    return Response.json({
      id: "cs_" + checkoutCount,
      url: "https://checkout.stripe.com/c/test-" + checkoutCount,
    });
  }
  if (url === "https://api.stripe.com/v1/billing_portal/sessions")
    return Response.json({ url: "https://billing.stripe.com/p/test" });
  if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify")
    return Response.json({
      success: JSON.parse(init.body).response === "valid-proof",
      hostname: "localhost",
      action: "foundyou",
    });
  if (url === "https://issuer.example/.well-known/openid-configuration")
    return Response.json({
      issuer: "https://issuer.example",
      authorization_endpoint: "https://issuer.example/authorize",
      token_endpoint: "https://issuer.example/token",
      jwks_uri: "https://issuer.example/keys",
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
    });
  if (url === "https://issuer.example/keys")
    return Response.json({
      keys: [
        {
          ...publicKey.export({ format: "jwk" }),
          kid: "test",
          use: "sig",
          alg: "RS256",
        },
      ],
    });
  if (url === "https://issuer.example/token") {
    const now = Math.floor(Date.now() / 1000);
    return Response.json({
      access_token: "fake-access",
      token_type: "Bearer",
      expires_in: 300,
      id_token: jwt({
        iss: "https://issuer.example",
        aud: "client-test",
        sub: "student-subject",
        iat: now,
        exp: now + 300,
        nonce: badNonce ? "bad" : nonce,
        email: "student@emory.edu",
        email_verified: true,
      }),
    });
  }
  throw Error("Unexpected external test request: " + url);
};
const req = (p, { auth, method = "GET", json, body, headers = {} } = {}) =>
  fetch(base + p, {
    method,
    redirect: "manual",
    headers: {
      Origin: config.publicOrigin,
      ...(auth ? { Cookie: auth.cookie, "X-CSRF-Token": auth.csrf } : {}),
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json ? { body: JSON.stringify(json) } : body ? { body } : {}),
  });
const post = (p, a, j) => req(p, { auth: a, method: "POST", json: j }),
  patch = (p, a, j) => req(p, { auth: a, method: "PATCH", json: j });
async function check(p, code) {
  const r = await p;
  assert.equal(r.status, code, await r.clone().text());
  return r.json();
}
async function user(username) {
  const r = await post("/api/account/auth/register", null, {
    username,
    password: "fixture-long-strong-password",
  });
  assert.equal(r.status, 201);
  return {
    ...(await r.json()),
    cookie: r.headers.get("set-cookie").split(";")[0],
  };
}
const photo = await sharp({
  create: { width: 120, height: 80, channels: 3, background: "#00aaff" },
})
  .jpeg()
  .toBuffer();
async function upload(
  a,
  type = "backpack",
  mode = "collected",
  publish = false,
) {
  const body = new FormData();
  body.append("photo", new Blob([photo], { type: "image/jpeg" }), "test.jpg");
  body.append(
    "report",
    JSON.stringify({
      item_type: type,
      colors: ["blue"],
      color_description: "",
      found_at: "2026-09-20",
      location: "Woodruff Library",
      details: "PRIVATE-FINDER-NOTE",
      serial_number: "PRIVATE-SERIAL",
      report_mode: mode,
      public_listing: publish,
    }),
  );
  return check(
    req("/api/items", {
      auth: a,
      method: "POST",
      body,
      headers: { "Idempotency-Key": randomUUID() },
    }),
    201,
  );
}
const eventRequest = (event, valid = true) => {
  const body = JSON.stringify(event),
    t = String(Math.floor(Date.now() / 1000)),
    sig = createHmac("sha256", config.stripeWebhook)
      .update(t + "." + body)
      .digest("hex");
  return req("/api/integrations/stripe", {
    method: "POST",
    body,
    headers: {
      Origin: "https://stripe.example",
      "stripe-signature": `t=${t},v1=${valid ? sig : "0".repeat(64)}`,
    },
  });
};
try {
  ({ server } = await import("./src/index.ts"));
  if (!server.listening) await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
  const finder = await user("finder"),
    owner = await user("owner"),
    stranger = await user("stranger"),
    admin = await user("staff");
  config.staffIds = [admin.user.id];
  const payload = {
    item_type: "backpack",
    colors: ["blue"],
    area: "Woodruff Library",
    lost_at: "2026-09-20",
    details: "PRIVATE-LOST-NOTE",
    serial: "PRIVATE-LOST-SERIAL",
    rewardCents: 500,
    public: false,
  };
  await check(req("/api/account/lost-posts"), 401);
  const lost = await check(
    post("/api/account/lost-posts", owner, payload),
    201,
  );
  assert.equal((await check(req("/api/public/community"), 200)).lost.length, 0);
  await check(
    patch("/api/account/lost-posts/" + lost.id, stranger, {
      revision: 1,
      status: "open",
      public: true,
    }),
    404,
  );
  await check(
    patch("/api/account/lost-posts/" + lost.id, owner, {
      revision: 1,
      status: "open",
      public: true,
    }),
    200,
  );
  await check(
    patch("/api/account/lost-posts/" + lost.id, owner, {
      revision: 1,
      status: "resolved",
      public: true,
    }),
    409,
  );
  const hidden = await upload(finder),
    shared = await upload(finder, "backpack", "collected", true),
    seen = await upload(finder, "backpack", "sighting", true),
    sensitive = await upload(finder, "laptop");
  const feed = await check(req("/api/public/community"), 200);
  assert.equal(feed.lost.length, 1);
  assert.equal(feed.found.length, 2);
  assert(!feed.found.some((i) => i.id === hidden.id));
  assert.doesNotMatch(
    JSON.stringify(feed),
    /PRIVATE-|owner_id|finder_id|password|recovery/,
  );
  await check(
    post("/api/account/claims", owner, {
      itemId: seen.id,
      evidence: "Private unique evidence.",
    }),
    409,
  );
  await check(
    post("/api/account/lost-posts/" + lost.id + "/similar", stranger, {
      itemId: shared.id,
    }),
    404,
  );
  await check(
    post("/api/account/lost-posts/" + lost.id + "/similar", finder, {
      itemId: seen.id,
    }),
    404,
  );
  for (let i = 0; i < 2; i++)
    await check(
      post("/api/account/lost-posts/" + lost.id + "/similar", finder, {
        itemId: shared.id,
      }),
      201,
    );
  assert.equal(
    (await check(req("/api/account/lost-posts", { auth: owner }), 200)).posts[0]
      .suggestions.length,
    1,
  );
  assert.equal(
    (await check(req("/api/account/lost-posts", { auth: stranger }), 200)).posts
      .length,
    0,
  );
  const search = {
    item_type: "backpack",
    colors: ["blue"],
    area: "Cox Hall",
    lost_at: "2026-09-20",
    keywords: "",
    broaden: false,
  };
  assert.equal(
    (await check(post("/api/account/find-matches", owner, search), 200))
      .canBroaden,
    true,
  );
  const broad = await check(
    post("/api/account/find-matches", owner, { ...search, broaden: true }),
    200,
  );
  assert(broad.items.some((i) => i.id === shared.id));
  assert(!broad.items.some((i) => i.id === seen.id));
  assert.equal(
    rank(
      [
        {
          id: "dst",
          item_type: "backpack",
          colors: [],
          brand: null,
          caption: "",
          area: null,
          found_at: "2026-09-20T04:20:00Z",
          system: { status: "available" },
        },
      ],
      { item_type: "backpack", lost_after: "2026-09-20" },
    ).length,
    1,
  );
  assert((await readState()).staffCases.some((c) => c.itemId === sensitive.id));
  const desk = {
    id: randomUUID(),
    name: "Fictional test desk",
    area: "Woodruff Library",
    lat: 33.79,
    lng: -84.32,
    instructions: "Fixture only",
    hours: "Confirm first",
    sensitive: true,
    active: true,
  };
  await check(
    req("/api/account/staff/desks", {
      auth: owner,
      method: "PUT",
      json: { revision: 0, desks: [desk] },
    }),
    403,
  );
  await check(
    req("/api/account/staff/desks", {
      auth: admin,
      method: "PUT",
      json: { revision: 0, desks: [desk] },
    }),
    200,
  );
  assert.equal(nearestDesks([desk], desk.lat, desk.lng, true)[0].metres, 0);
  assert.deepEqual(
    nearestDesks([{ ...desk, sensitive: false }], desk.lat, desk.lng, true),
    [],
  );
  const form = new FormData();
  form.append("photo", new Blob([photo], { type: "image/jpeg" }), "crop.jpg");
  form.append("crop", JSON.stringify({ x: 0, y: 0, width: 0.5, height: 1 }));
  const crop = await check(
    req("/api/items/prepare", { auth: finder, method: "POST", body: form }),
    200,
  );
  assert.equal(
    (await sharp(Buffer.from(crop.jpeg, "base64")).metadata()).width,
    60,
  );
  const serialPhoto = await sharp(
    Buffer.from(
      '<svg width="1000" height="200"><rect width="1000" height="200" fill="white"/><text x="30" y="110" font-family="sans-serif" font-size="60">Serial: ABC1234567</text></svg>',
    ),
  )
    .jpeg()
    .toBuffer();
  assert((await scanSerial(serialPhoto)).includes("ABC1234567"));
  config.turnstileSiteKey = "test-site";
  config.turnstileSecret = "test-secret";
  await check(post("/api/account/lost-posts", owner, payload), 403);
  await check(
    req("/api/account/lost-posts", {
      auth: owner,
      method: "POST",
      json: payload,
      headers: { "X-FoundYou-Bot-Token": "valid-proof" },
    }),
    201,
  );
  await check(
    req("/api/account/lost-posts", {
      auth: owner,
      method: "POST",
      json: payload,
      headers: { "X-FoundYou-Bot-Token": "valid-proof" },
    }),
    403,
  );
  config.turnstileSecret = "";
  await check(post("/api/account/lost-posts", owner, payload), 403);
  config.turnstileSiteKey = "";
  const checkout = { clientId: randomUUID(), kind: "donation", amount: 500 };
  await check(post("/api/account/support/checkout", owner, checkout), 503);
  config.stripeKey = "sk_test_fake";
  config.stripeWebhook = "whsec_fake";
  config.stripeSubscriptionPrice = "price_fake";
  for (let i = 0; i < 2; i++)
    await check(post("/api/account/support/checkout", owner, checkout), 200);
  assert.equal(checkoutCount, 1);
  await check(
    post("/api/account/support/checkout", owner, { ...checkout, amount: 600 }),
    409,
  );
  const p = (await readState()).extensions.checkouts[0];
  const event = {
    id: "evt_test",
    created: Math.floor(Date.now() / 1000),
    type: "checkout.session.completed",
    data: {
      object: {
        id: p.sessionId,
        client_reference_id: p.id,
        metadata: { foundyou_request: p.id },
        currency: "usd",
        payment_status: "paid",
        amount_total: 500,
        customer: "cus_test",
      },
    },
  };
  await check(eventRequest(event, false), 400);
  assert.equal((await readState()).extensions.checkouts[0].status, "pending");
  for (let i = 0; i < 2; i++) await check(eventRequest(event), 200);
  assert.equal((await readState()).extensions.stripeEvents.length, 1);
  assert.equal((await readState()).extensions.checkouts[0].status, "paid");
  assert.equal(
    (await check(req("/api/account/support/payments", { auth: stranger }), 200))
      .payments.length,
    0,
  );
  await check(post("/api/account/support/portal", owner, {}), 200);
  const subPayload = {
    clientId: randomUUID(),
    kind: "subscription",
    amount: 500,
  };
  await check(post("/api/account/support/checkout", owner, subPayload), 200);
  const sub = (await readState()).extensions.checkouts.find(
    (x) => x.kind === "subscription",
  );
  const stamp = Math.floor(Date.now() / 1000);
  const subEvent = {
    id: "evt_sub_active",
    created: stamp,
    type: "customer.subscription.created",
    data: {
      object: {
        id: "sub_fixture",
        metadata: { foundyou_request: sub.id },
        status: "active",
      },
    },
  };
  await check(eventRequest(subEvent), 200);
  assert.equal(
    (await readState()).users.find((u) => u.id === owner.user.id).supporter
      .active,
    true,
  );
  await check(
    post("/api/account/support/checkout", owner, {
      ...subPayload,
      clientId: randomUUID(),
    }),
    409,
  );
  await check(
    eventRequest({
      ...subEvent,
      id: "evt_sub_deleted",
      created: stamp + 1,
      type: "customer.subscription.deleted",
    }),
    200,
  );
  await check(
    eventRequest({
      ...subEvent,
      id: "evt_sub_late_update",
      type: "customer.subscription.updated",
    }),
    200,
  );
  assert.equal(
    (await readState()).users.find((u) => u.id === owner.user.id).supporter
      .active,
    false,
    "Older subscription events must not revive a cancelled badge",
  );
  await check(req("/api/account/auth/sso/start"), 503);
  config.oidcIssuer = "https://issuer.example";
  config.oidcClientId = "client-test";
  config.oidcSecret = "secret-test";
  const start = await req("/api/account/auth/sso/start");
  assert.equal(start.status, 302, await start.clone().text());
  const url = new URL(start.headers.get("location")),
    state = url.searchParams.get("state");
  nonce = url.searchParams.get("nonce");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const cookie = start.headers.get("set-cookie").split(";")[0];
  await check(
    req("/api/account/auth/sso/callback?code=fake&state=forged", {
      headers: { Cookie: cookie },
    }),
    400,
  );
  const callback = await req(
    "/api/account/auth/sso/callback?code=fake&state=" + state,
    { headers: { Cookie: cookie } },
  );
  assert.equal(callback.status, 302, await callback.clone().text());
  await check(
    req("/api/account/auth/sso/callback?code=fake&state=" + state, {
      headers: { Cookie: cookie },
    }),
    400,
  );
  const sso = (await readState()).users.find((u) => u.sso);
  assert(sso);
  assert.equal(sso.campusEmail, "student@emory.edu");
  assert(!config.staffIds.includes(sso.id));
  const second = await req("/api/account/auth/sso/start"),
    u2 = new URL(second.headers.get("location"));
  nonce = u2.searchParams.get("nonce");
  badNonce = true;
  await check(
    req(
      "/api/account/auth/sso/callback?code=fake&state=" +
        u2.searchParams.get("state"),
      { headers: { Cookie: second.headers.get("set-cookie").split(";")[0] } },
    ),
    401,
  );
  const third = await req("/api/account/auth/sso/start"),
    u3 = new URL(third.headers.get("location"));
  nonce = u3.searchParams.get("nonce");
  badNonce = false;
  badSignature = true;
  await check(
    req(
      "/api/account/auth/sso/callback?code=fake&state=" +
        u3.searchParams.get("state"),
      { headers: { Cookie: third.headers.get("set-cookie").split(";")[0] } },
    ),
    401,
  );
  const aged = await check(
    post("/api/account/lost-posts", owner, { ...payload, public: false }),
    201,
  );
  await transaction((s) => {
    const x = s.extensions.posts.find((p) => p.id === aged.id);
    x.status = "withdrawn";
    x.updatedAt = new Date(Date.now() - 200 * 86400000).toISOString();
  });
  await queueExpired();
  assert(
    (await readState()).extensions.posts.some((p) => p.id === aged.id),
    "Retention stays off by default",
  );
  config.retentionEnabled = true;
  config.retentionDays = 180;
  await queueExpired();
  assert(
    !(await readState()).extensions.posts.some((p) => p.id === aged.id),
    "Enabled retention removes expired closed lost-form reports",
  );
  config.retentionEnabled = false;
  await check(
    req("/api/account/lost-posts/" + lost.id, {
      auth: owner,
      method: "DELETE",
    }),
    200,
  );
  assert(
    !(await readState()).extensions.similar.some((r) => r.postId === lost.id),
  );
  console.log(
    "PASS: public opt-in/privacy; owned lost reports/suggestions/dedup; manual broad/date/DST matching; sighting claim denial; sensitive routing; staff desks/distance; real crop and serial OCR; CAPTCHA/replay; checkout retries/signed events/private billing; OIDC PKCE/browser/state/nonce/replay without staff escalation. Fake external providers only.",
  );
} finally {
  if (server) await new Promise((r) => server.close(r));
  globalThis.fetch = oldFetch;
  Object.assign(config, saved);
  await rm(dir, { recursive: true, force: true });
}
