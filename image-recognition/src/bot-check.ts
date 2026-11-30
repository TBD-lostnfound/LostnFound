import type { Context } from "hono";
import { config } from "./config.js";
import { digest } from "./auth.js";
import { transaction } from "./state.js";
export const protectedBotPath = (p: string) =>
  /^\/api\/account\/auth\/(register|login|recover)$/.test(p) ||
  p === "/api/items" ||
  p === "/api/items/serial-scan" ||
  p === "/api/account/lost-posts" ||
  /^\/api\/account\/lost-posts\/[^/]+\/similar$/.test(p) ||
  p === "/api/account/support/checkout";
export async function botCheck(c: Context) {
  if (!config.turnstileSiteKey && !config.turnstileSecret) return true;
  if (!config.turnstileSiteKey || !config.turnstileSecret) return false;
  const token = c.req.header("x-foundyou-bot-token") ?? "";
  if (!token || token.length > 2048) return false;
  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: config.turnstileSecret,
          response: token,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) return false;
    const result = await response.json();
    if (
      result.success !== true ||
      result.hostname !== new URL(config.publicOrigin).hostname ||
      result.action !== "foundyou"
    )
      return false;
    const key = "bot-proof:" + digest(token);
    return transaction((s) => {
      if (s.limits[key]?.until > Date.now()) return false;
      s.limits[key] = { count: 1, until: Date.now() + 300000 };
      return true;
    });
  } catch {
    return false;
  }
}
