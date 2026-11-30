// Exercise GCS compare-and-swap and migration without contacting Google Cloud.
import assert from "node:assert/strict";
import { Storage } from "@google-cloud/storage";
const { config } = await import("./src/config.ts");
const original = { ...config };
const oldBucket = Storage.prototype.bucket;
const objects = new Map();
let gen = 1,
  conflict = false;
const versions = new Map();
const err = (code) => Object.assign(new Error(String(code)), { code });
function put(name, bytes) {
  const record = { generation: String(gen++), bytes: Buffer.from(bytes) };
  objects.set(name, record);
  versions.set(name + ":" + record.generation, record);
}
Storage.prototype.bucket = function () {
  return {
    file: (name, options = {}) => ({
      getMetadata: async () => {
        const x = objects.get(name);
        if (!x) throw err(404);
        return [{ generation: x.generation }];
      },
      download: async () => {
        const x = options.generation
          ? versions.get(name + ":" + options.generation)
          : objects.get(name);
        if (!x) throw err(404);
        return [x.bytes];
      },
      save: async (bytes, opts) => {
        if (conflict && name === "data/state-v2.json") {
          conflict = false;
          const other = JSON.parse(objects.get(name).bytes.toString());
          other.limits.otherWriter = { count: 7, until: Date.now() + 60000 };
          put(name, JSON.stringify(other));
        }
        const generation = objects.get(name)?.generation ?? 0;
        if (
          String(opts.preconditionOpts.ifGenerationMatch) !== String(generation)
        )
          throw err(412);
        put(name, bytes);
      },
      delete: async () => {
        objects.delete(name);
      },
    }),
  };
};
try {
  config.gcsBucket = "fake-bucket";
  put(
    "data/items.json",
    JSON.stringify([{ id: "item_0001", system: { status: "available" } }]),
  );
  const { readState, transaction } = await import("./src/state.ts");
  assert.equal((await readState()).items[0].id, "item_0001");
  await transaction((s) => {
    s.limits.first = { count: 1, until: Date.now() + 60000 };
  });
  assert.ok(objects.has("data/state-v2.json"));
  assert.ok(objects.has("data/items.json"), "Legacy source remains intact");
  // Existing v2 files predate chat. Reading upgrades in memory without deleting claims.
  const oldState = JSON.parse(objects.get("data/state-v2.json").bytes.toString());
  delete oldState.messages;
  delete oldState.messageReads;
  oldState.claims = [{ id: "existing-claim", itemId: "item_0001", userId: "owner" }];
  put("data/state-v2.json", JSON.stringify(oldState));
  assert.deepEqual((await readState()).messages, []);
  assert.deepEqual((await readState()).messageReads, {});
  await transaction(s => {
    s.messages.push({ id: "message-1", claimId: "existing-claim", senderId: "owner", clientId: "retry-1", sequence: 1, text: "Existing chat", createdAt: "2026-11-23T12:00:00Z" });
    s.messageReads["existing-claim:finder"] = 1;
  });
  conflict = true;
  let attempts = 0;
  await transaction((s) => {
    attempts++;
    s.limits.ourWriter = { count: 3, until: Date.now() + 60000 };
  });
  assert.equal(attempts, 2);
  const state = await readState();
  assert.equal(state.limits.otherWriter.count, 7);
  assert.equal(state.limits.ourWriter.count, 3);
  assert.equal(state.items[0].id, "item_0001");
  assert.equal(state.claims[0].id, "existing-claim");
  assert.equal(state.messages[0].text, "Existing chat");
  assert.equal(state.messageReads["existing-claim:finder"], 1);
  await assert.rejects(
    transaction((s) => {
      s.items = [];
      throw Error("injected failure");
    }),
  );
  assert.equal((await readState()).items.length, 1);
  await transaction((s) => {
    s.limits.afterError = { count: 1, until: Date.now() + 60000 };
  });
  const { saveImage } = await import("./src/store.ts");
  await saveImage("item_0002", Buffer.from("one"));
  await assert.rejects(saveImage("item_0002", Buffer.from("two")));
  assert.equal(objects.get("images/item_0002.jpg").bytes.toString(), "one");
  put("data/state-v2.json", "broken JSON");
  await assert.rejects(readState());
  assert.equal(
    objects.get("data/state-v2.json").bytes.toString(),
    "broken JSON",
    "Corruption must not silently erase data",
  );
  console.log(
    "PASS: legacy import, immutable image creation, generation conflict/retry, no lost update, transaction recovery, corrupt-state protection (simulated GCS).",
  );
} finally {
  Object.assign(config, original);
  Storage.prototype.bucket = oldBucket;
}
