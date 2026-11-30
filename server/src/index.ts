import { createServer } from "node:http";
import { resolve } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { ROOT } from "./lists.js";
try {
  process.loadEnvFile(resolve(ROOT, ".env"));
} catch {}
const { runTurn } = await import("./agent.js");
const PORT = Number(process.env.SERVER_PORT ?? 8787);
createServer(async (req, res) => {
  const send = (code: number, body: unknown) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(body));
  };
  if (req.method === "GET" && req.url === "/api/health")
    return send(200, { ok: true });
  if (req.method !== "POST" || req.url !== "/api/chat")
    return send(404, { error: "Not found" });
  const origin = process.env.PUBLIC_ORIGIN ?? "http://localhost:5174";
  if (req.headers.origin !== new URL(origin).origin)
    return send(403, { error: "Use the FoundYou website." });
  let raw = "";
  try {
    for await (const chunk of req) {
      raw += chunk;
      if (Buffer.byteLength(raw) > 128 * 1024) {
        return send(413, {
          error: "Conversation is too large. Start a new search.",
        });
      }
    }
    const base = process.env.IMAGE_BACKEND_URL ?? "http://localhost:8790";
    const sessionResponse = await fetch(`${base}/api/account/session`, {
      headers: { cookie: req.headers.cookie ?? "" },
      signal: AbortSignal.timeout(10000),
    });
    if (!sessionResponse.ok) {
      console.error(`Chat session check failed: item service HTTP ${sessionResponse.status}`);
      return send(503, { error: "Search is temporarily unavailable. Please try again shortly." });
    }
    const session = await sessionResponse.json();
    if (!session.user) return send(401, { error: "Sign in to search." });
    const supplied = String(req.headers["x-csrf-token"] ?? "");
    if (
      typeof session.csrf !== "string" ||
      Buffer.byteLength(supplied) !== Buffer.byteLength(session.csrf) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(session.csrf))
    )
      return send(403, { error: "Refresh your session." });
    const serviceToken = process.env.IMAGE_SERVICE_TOKEN ?? "";
    if (serviceToken.length < 32) {
      console.error("Chat configuration: IMAGE_SERVICE_TOKEN must contain at least 32 characters. Update the repo-root .env and restart both services.");
      return send(503, { error: "Search is temporarily unavailable. Please try again shortly." });
    }
    // Stored server-side rate limiter shared across replicas, before any AI calls.
    const limit = await fetch(`${base}/api/internal/chat-limit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceToken}`,
        "X-FoundYou-Bot-Token":String(req.headers["x-foundyou-bot-token"]??""),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: session.user.id }),
      signal: AbortSignal.timeout(10000),
    });
    if(limit.status===403){const failure=await limit.json().catch(()=>null);if(failure?.code==="bot_required")return send(403,{error:"Complete the security check and retry."});}
    if (limit.status === 429)
      return send(429, { error: "Search limit reached. Please try later." });
    if (!limit.ok) {
      console.error(`Chat service check failed: item service HTTP ${limit.status}. Verify both services use the same IMAGE_SERVICE_TOKEN and restart both services.`);
      return send(503, { error: "Search is temporarily unavailable. Please try again shortly." });
    }
    const { messages } = JSON.parse(raw);
    if (
      !Array.isArray(messages) ||
      messages.length > 100 ||
      messages.some(
        (m) =>
          !m ||
          !["user", "assistant", "tool"].includes(m.role) ||
          (m.content !== null && typeof m.content !== "string") ||
          String(m.content ?? "").length > 20000,
      )
    )
      return send(400, { error: "Invalid conversation." });
    return send(200, await runTurn(messages));
  } catch (e) {
    console.error("Chat failed:", (e as Error).message);
    return send(502, {
      error: "The agent is unavailable. Your message can be retried.",
    });
  }
}).listen(PORT, process.env.SERVER_HOST??"0.0.0.0", () => console.log(`FoundYou agent on port ${PORT}`));
