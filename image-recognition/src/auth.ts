import {
  randomBytes,
  createHash,
  scrypt as derive,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { config } from "./config.js";
import type { Item } from "./schema.js";
import { readState, transaction, type User, type Session, type State } from "./state.js";
const scrypt = promisify(derive);
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const opaque = () => randomBytes(32).toString("base64url");
export const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
export async function passwordHash(password: string) {
  const salt = opaque();
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return equal(hash.toString("hex"), expected ?? "");
}
export function internal(c: Context) {
  const token = c.req.header("authorization")?.replace(/^Bearer /, "") ?? "";
  return config.serviceToken.length >= 32 && equal(token, config.serviceToken);
}
// Keep metadata and image-byte access under the same account permission check.
export function canViewPhoto(userId: string, item: Item, state: State) {
  if(item.deletion_pending)return false;
  return item.owner_id === userId || config.staffIds.includes(userId) ||
    (item.system.status !== "withdrawn" && state.claims.some(claim =>
      claim.itemId === item.id && claim.userId === userId &&
      ["approved", "returned"].includes(claim.status)));
}
export async function identity(
  c: Context,
): Promise<{ user: User; session: Session } | null> {
  const token = getCookie(c, "foundyou_session");
  if (!token) return null;
  const s = await readState();
  const session = s.sessions.find(
    (x) => x.hash === digest(token) && x.expires > Date.now(),
  );
  const user = session && s.users.find((x) => x.id === session.userId);
  return user && session ? { user, session } : null;
}
export function csrf(c: Context, session: Session) {
  return equal(c.req.header("x-csrf-token") ?? "", session.csrf);
}
export async function startSession(c: Context, userId: string) {
  const token = opaque();
  const session = {
    hash: digest(token),
    userId,
    expires: Date.now() + 7 * 86400000,
    csrf: opaque(),
  };
  await transaction((s) => {
    s.sessions = s.sessions
      .filter((x) => x.userId !== userId || x.expires > Date.now())
      .slice(-5000);
    s.sessions.push(session);
  });
  setCookie(c, "foundyou_session", token, {
    httpOnly: true,
    secure:
      Boolean(config.gcsBucket) || config.publicOrigin.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    maxAge: 7 * 86400,
  });
  return session.csrf;
}
