import * as oidc from "openid-client";
import type { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { config } from "./config.js";
import { opaque, digest, passwordHash, startSession, equal } from "./auth.js";
import { randomUUID } from "node:crypto";
import { transaction, takeLimit } from "./state.js";
const enabled = () =>
  Boolean(config.oidcIssuer && config.oidcClientId && config.oidcSecret);
let cached: { key: string; client: oidc.Configuration } | undefined;
async function client() {
  const issuer = new URL(config.oidcIssuer);
  if (
    issuer.protocol !== "https:" ||
    issuer.username ||
    issuer.password ||
    issuer.search ||
    issuer.hash
  )
    throw Error("Use an approved HTTPS issuer.");
  const key =
    config.oidcIssuer + "\0" + config.oidcClientId + "\0" + config.oidcSecret;
  if (cached?.key === key) return cached.client;
  const c = await oidc.discovery(
    issuer,
    config.oidcClientId,
    config.oidcSecret,
    undefined,
    { timeout: 10 },
  );
  oidc.enableNonRepudiationChecks(c);
  cached = { key, client: c };
  return c;
}
export function registerSSO(accounts: Hono) {
  accounts.get("/auth/sso/config", (c) =>
    c.json({
      enabled: enabled(),
      label: "Institutional sign-in",
      notice:
        "This is available only when an institution authorizes and configures this application.",
    }),
  );
  accounts.get("/auth/sso/start", async (c) => {
    if (!enabled())
      return c.json(
        {
          error:
            "Institutional SSO is not configured or approved for this app.",
        },
        503,
      );
    if (!(await takeLimit("sso-global", 100, 3600000)))
      return c.json({ error: "Try later." }, 429);
    try {
      const setup = await client(),
        state = opaque(),
        browser = opaque(),
        nonce = oidc.randomNonce(),
        verifier = oidc.randomPKCECodeVerifier();
      await transaction((s) => {
        s.extensions.ssoFlows = s.extensions.ssoFlows
          .filter((f) => f.expires > Date.now())
          .slice(-500);
        s.extensions.ssoFlows.push({
          state: digest(state),
          browser: digest(browser),
          verifier,
          nonce,
          expires: Date.now() + 600000,
        });
      });
      setCookie(c, "foundyou_sso", browser, {
        httpOnly: true,
        secure: config.publicOrigin.startsWith("https:"),
        sameSite: "Lax",
        path: "/api/account/auth/sso",
        maxAge: 600,
      });
      const url = oidc.buildAuthorizationUrl(setup, {
        redirect_uri: config.publicOrigin + "/api/account/auth/sso/callback",
        scope: "openid email",
        state,
        nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
      });
      return c.redirect(url.href);
    } catch {
      return c.json(
        {
          error:
            "Institutional sign-in is unavailable. Your existing FoundYou login still works.",
        },
        503,
      );
    }
  });
  accounts.get("/auth/sso/callback", async (c) => {
    const state = c.req.query("state") ?? "",
      browser = getCookie(c, "foundyou_sso") ?? "";
    deleteCookie(c, "foundyou_sso", { path: "/api/account/auth/sso" });
    const flow = await transaction((s) => {
      const i = s.extensions.ssoFlows.findIndex(
        (f) =>
          f.state === digest(state) &&
          equal(f.browser, digest(browser)) &&
          f.expires > Date.now(),
      );
      return i < 0 ? null : s.extensions.ssoFlows.splice(i, 1)[0];
    });
    if (!enabled() || !flow)
      return c.json(
        {
          error:
            "Sign-in expired or the browser did not start this request. Start again.",
        },
        400,
      );
    try {
      const setup = await client(),
        url = new URL(config.publicOrigin + "/api/account/auth/sso/callback");
      url.search = new URL(c.req.url).search;
      const tokens = await oidc.authorizationCodeGrant(setup, url, {
        pkceCodeVerifier: flow.verifier,
        expectedState: state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims?.sub) throw Error("Missing identity.");
      const sub = claims.sub,
        issuer = claims.iss;
      const email =
        typeof claims.email === "string" && claims.email_verified === true
          ? claims.email.toLowerCase()
          : undefined;
      const campus =
        email && config.campusDomains.includes(email.split("@")[1])
          ? email
          : undefined;
      const hash = await passwordHash(opaque());
      const uid = await transaction((s) => {
        let u = s.users.find(
          (u) => u.sso?.issuer === issuer && u.sso.sub === sub,
        );
        if (!u) {
          u = {
            id: randomUUID(),
            username: "campus_" + randomUUID().replaceAll("-", "").slice(0, 20),
            password: hash,
            recovery: digest(opaque()),
            createdAt: new Date().toISOString(),
            sso: { issuer, sub },
          };
          s.users.push(u);
        }
        if (campus) {
          u.campusEmail = campus;
          u.campusVerifiedAt = new Date().toISOString();
          u.verificationMethod = "email";
        }
        return u.id;
      });
      await startSession(c, uid);
      return c.redirect(config.publicOrigin + "/account/reports");
    } catch {
      return c.json(
        {
          error:
            "Institutional sign-in could not be verified. Start again or use your FoundYou login.",
        },
        401,
      );
    }
  });
}
