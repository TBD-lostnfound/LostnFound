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
export interface User {
  id: string;
  username: string;
  password: string;
  recovery: string;
  createdAt: string;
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
export interface Claim {
  id: string;
  itemId: string;
  userId: string;
  evidence: string;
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
export interface Alert {
  id: string;
  userId: string;
  searchId: string;
  itemId: string;
  read: boolean;
  createdAt: string;
}
export interface State {
  version: 2;
  items: Item[];
  users: User[];
  sessions: Session[];
  analyses: AnalysisRecord[];
  claims: Claim[];
  searches: SavedSearch[];
  alerts: Alert[];
  limits: Record<string, { count: number; until: number }>;
}
const empty = (items: Item[] = []): State => ({
  version: 2,
  items,
  users: [],
  sessions: [],
  analyses: [],
  claims: [],
  searches: [],
  alerts: [],
  limits: {},
});
const isMissing = (e: unknown) =>
  ["ENOENT", 404].includes((e as { code: string | number }).code);
const bucket = () =>
  config.gcsBucket ? new Storage().bucket(config.gcsBucket) : null;
const parse = (raw: string): State => {
  const state = JSON.parse(raw);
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
    ].every((k) => Array.isArray(state[k])) ||
    !state.limits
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
