// Atomic application state. Local: serialized atomic rename; GCS: generation-checked CAS.
// Never use the legacy items.json writer alongside this store after migration.
import { Storage } from "@google-cloud/storage";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  unlink,
  open,
} from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import type { Item, Extraction } from "./schema.js";
import {emptyExtensions,type Extensions} from "./extensions-types.js";
export interface User {
  returnPoints?:number;
  sso?:{issuer:string;sub:string};
  supporter?:{subscriptionId:string;active:boolean;checkedAt:string;eventCreated?:number};
  id: string;
  username: string;
  password: string;
  recovery: string;
  createdAt: string;
  campusEmail?: string;
  campusVerifiedAt?: string;
  verificationMethod?: "email" | "local_test";
  emailChallenge?: { id: string; email: string; hash: string; expires: number; attempts: number };
  preferences?: { messages: boolean; claims: boolean; matches?: boolean; operations?: boolean };
  blockedUsers?: string[];
  mutedClaims?: string[];
}
export interface Session {
  hash: string;
  userId: string;
  expires: number;
  csrf: string;
}
export interface AnalysisRecord {
  id: string;
  userId: string;
  photoHash: string;
  expires: number;
  extraction: Extraction;
  model: string;
  latency_ms: number;
  cost_usd: number | null;
  taken_at: string | null;
}
export interface Pickup {
  revision: number; status: "proposed" | "confirmed" | "cancelled" | "completed";
  proposedBy: string; at: string; location: string; note: string;
}
export interface Handoff {
  hash: string; sealed: string; expires: number; usedAt?: string;
}
export interface MailJob {
  id: string; userId: string; claimId: string; kind: "messages" | "claims" | "matches" | "operations";
  searchId?: string; itemId?: string; alertId?: string;
  sequence?: number; created: number; retryAt: number; attempts: number;
  lease?: string; leaseUntil?: number; done?: boolean;
  // Freeze the payload before the first request so provider retries are byte-for-byte identical.
  payload?: { from: string; to: string[]; subject: string; text: string };
}
export interface SafetyReport {
  id: string; claimId: string; reporterId: string; reportedId: string;
  reason: string; details: string; messageId?: string; createdAt: string;
  status: "open" | "reviewed"; reviewedBy?: string; revision?: number; reviewNote?: string;
}
export interface Claim {
  id: string;
  itemId: string;
  userId: string;
  evidence: string;
  pickup?: Pickup;
  handoff?: Handoff;
  handoffVerifiedAt?: string;
  status: "pending" | "approved" | "rejected" | "returned";
  createdAt: string;
}
export interface SavedSearch {
  id: string;
  userId: string;
  item_type: string;
  colors: string[];
  keywords: string;
  area: string;
  alerts: boolean;
  brand?: string;
  lost_after?: string;
  createdAt: string;
}
export interface ClaimMessage {
  id: string;
  claimId: string;
  senderId: string;
  clientId: string;
  sequence: number;
  text: string;
  createdAt: string;
}
export interface Alert {
  id: string;
  userId: string;
  searchId: string;
  itemId: string;
  read: boolean;
  createdAt: string;
}
export interface StaffCase {
  id: string; itemId: string; claimId?: string; openedBy: string;
  kind: "dispute" | "item_review"; reason: string;
  status: "open" | "in_review" | "resolved";
  assignedTo: string | null; resolution: string; revision: number;
  createdAt: string; updatedAt: string;
}
export interface StaffAudit {
  id: string; actorId: string; action: string; at: string; note: string;
  itemId?: string; claimId?: string; caseId?: string; safetyId?: string;
}
export interface DeletionJob {itemId:string;created:number;retryAt:number;attempts:number;lease?:string;leaseUntil?:number}
export interface LocalMail {id:string;to:string;subject:string;text:string;createdAt:string}
export interface Operations {
  days:Record<string,{requests:number;knownCost:number;unknownCost:number;failures:number}>;
  tickets:{id:string;day:string;kind:string;created:number;done?:boolean}[];
  alerts:{id:string;kind:string;at:string;message:string;read:boolean}[];
  lastMaintenance?:string; lastMaintenanceError?:string;
}
export interface State {
  extensions:Extensions;
  version: 2;
  items: Item[];
  users: User[];
  sessions: Session[];
  analyses: AnalysisRecord[];
  claims: Claim[];
  searches: SavedSearch[];
  alerts: Alert[];
  messages: ClaimMessage[];
  messageReads: Record<string, number>;
  messageReadTimes: Record<string, string>;
  typing: Record<string, number>;
  mailJobs: MailJob[];
  safetyReports: SafetyReport[];
  staffCases: StaffCase[];
  staffAudit: StaffAudit[];
  deletions: DeletionJob[];
  localMail: LocalMail[];
  operations: Operations;
  limits: Record<string, { count: number; until: number }>;
}
const empty = (items: Item[] = []): State => ({
  extensions:emptyExtensions(),
  version: 2,
  items,
  users: [],
  sessions: [],
  analyses: [],
  claims: [],
  searches: [],
  alerts: [],
  messages: [],
  messageReads: {}, messageReadTimes: {}, typing: {}, mailJobs: [], safetyReports: [], staffCases: [], staffAudit: [], deletions: [], localMail: [], operations: {days:{},tickets:[],alerts:[]},
  limits: {},
});
const isMissing = (e: unknown) =>
  ["ENOENT", 404].includes((e as { code: string | number }).code);
const bucket = () =>
  config.gcsBucket ? new Storage().bucket(config.gcsBucket) : null;
const parse = (raw: string): State => {
  const state = JSON.parse(raw);
  // Additive migration: existing reports/accounts/claims stay in the same state file.
  if (state.messages === undefined) state.messages = [];
  if (state.messageReads === undefined) state.messageReads = {};
  for (const key of ["messageReadTimes", "typing"]) if (state[key] === undefined) state[key] = {};
  for (const key of ["mailJobs", "safetyReports", "staffCases", "staffAudit", "deletions", "localMail"]) if (state[key] === undefined) state[key] = [];
  state.extensions ??= emptyExtensions();
  state.extensions.configRevision??=0;
  if(!Number.isSafeInteger(state.extensions.configRevision)||state.extensions.configRevision<0||!Object.keys(emptyExtensions()).filter(k=>k!=="configRevision").every(k=>Array.isArray(state.extensions[k])))throw new Error("Invalid extension state.");
  state.operations ??= {days:{},tickets:[],alerts:[]};
  if (!state.operations.days || !Array.isArray(state.operations.tickets) || !Array.isArray(state.operations.alerts)) throw new Error("Invalid operations state.");
  if (
    state.version !== 2 ||
    ![
      "items",
      "users",
      "sessions",
      "analyses",
      "claims",
      "searches",
      "alerts",
      "messages", "mailJobs", "safetyReports", "staffCases", "staffAudit", "deletions", "localMail",
    ].every((k) => Array.isArray(state[k])) ||
    !state.limits ||
    !state.messageReads || typeof state.messageReads !== "object" ||
    Array.isArray(state.messageReads) ||
    ["messageReadTimes", "typing"].some(k => !state[k] || typeof state[k] !== "object" || Array.isArray(state[k]))
  )
    throw new Error(
      "Invalid application state; restore a backup before restarting.",
    );
  return state;
};
async function snapshot(): Promise<{
  state: State;
  generation: string | number;
}> {
  const b = bucket();
  if (b) {
    try {
      const f = b.file("data/state-v2.json");
      const [meta] = await f.getMetadata();
      const [bytes] = await b
        .file("data/state-v2.json", { generation: meta.generation })
        .download();
      return {
        state: parse(bytes.toString("utf8")),
        generation: meta.generation!,
      };
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
    try {
      const [bytes] = await b.file("data/items.json").download();
      return {
        state: empty(JSON.parse(bytes.toString("utf8"))),
        generation: 0,
      };
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
  } else {
    await mkdir(resolve(config.dataDir, "images"), { recursive: true });
    try {
      return {
        state: parse(
          await readFile(resolve(config.dataDir, "state-v2.json"), "utf8"),
        ),
        generation: 0,
      };
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
    try {
      return {
        state: empty(
          JSON.parse(
            await readFile(resolve(config.dataDir, "items.json"), "utf8"),
          ),
        ),
        generation: 0,
      };
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
  }
  return { state: empty(), generation: 0 };
}
let queue: Promise<unknown> = Promise.resolve();
// Callback must be synchronous and have no external effects: CAS can call it again.
export function transaction<T>(update: (state: State) => T): Promise<T> {
  const run = async () => {
    // The local file lock also protects separate local Node processes using this directory.
    let lock: Awaited<ReturnType<typeof open>> | undefined;
    const lockPath = resolve(config.dataDir, "state-v2.lock");
    if (!config.gcsBucket) {
      await mkdir(config.dataDir, { recursive: true });
      for (let i = 0; i < 100; i++) {
        try {
          lock = await open(lockPath, "wx");
          break;
        } catch (e) {
          if ((e as { code: string }).code !== "EEXIST") throw e;
          await new Promise((r) => setTimeout(r, 20));
        }
      }
      if (!lock)
        throw new Error(
          "State is locked. Stop all app processes before removing a stale state-v2.lock.",
        );
    }
    try {
      for (let attempt = 0; attempt < 12; attempt++) {
        const { state, generation } = await snapshot();
        const result = update(state);
        const now = Date.now();
        state.sessions = state.sessions.filter((x) => x.expires > now);
        state.analyses = state.analyses.filter((x) => x.expires > now);
        for (const key of Object.keys(state.limits))
          if (state.limits[key].until < now) delete state.limits[key];
        const b = bucket();
        if (b) {
          try {
            await b
              .file("data/state-v2.json")
              .save(JSON.stringify(state), {
                resumable: false,
                contentType: "application/json",
                preconditionOpts: { ifGenerationMatch: generation },
              });
            return result;
          } catch (e) {
            if ((e as { code: number }).code !== 412) throw e;
            await new Promise((r) => setTimeout(r, 10 + Math.random() * 40));
          }
        } else {
          const tmp = resolve(config.dataDir, `state-${randomUUID()}.tmp`);
          try {
            await writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
            await rename(tmp, resolve(config.dataDir, "state-v2.json"));
          } finally {
            await unlink(tmp).catch(() => {});
          }
          return result;
        }
      }
      throw new Error("Storage is busy. Please retry.");
    } finally {
      if (lock) {
        await lock.close();
        await unlink(lockPath);
      }
    }
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
export async function readState(): Promise<State> {
  await queue;
  return (await snapshot()).state;
}
export async function takeLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  return transaction((s) => {
    const now = Date.now();
    const x = s.limits[key];
    if (!x || x.until <= now) {
      s.limits[key] = { count: 1, until: now + windowMs };
      return true;
    }
    if (x.count >= max) return false;
    x.count++;
    return true;
  });
}
