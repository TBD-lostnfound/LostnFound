import { Storage } from "@google-cloud/storage";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import { readState, transaction } from "./state.js";
import type { Item } from "./schema.js";
export const nextId = async () => `item_${randomUUID()}`;
const validName = (name: string) =>
  /^item_(?:\d+|[a-f0-9-]{36})\.jpg$/.test(name);
export async function saveImage(id: string, jpeg: Buffer): Promise<string> {
  const name = `${id}.jpg`;
  if (!validName(name)) throw new Error("Invalid image name");
  if (config.gcsBucket)
    await new Storage()
      .bucket(config.gcsBucket)
      .file(`images/${name}`)
      .save(jpeg, {
        resumable: false,
        contentType: "image/jpeg",
        preconditionOpts: { ifGenerationMatch: 0 },
      });
  else {
    await mkdir(resolve(config.dataDir, "images"), { recursive: true });
    await writeFile(resolve(config.dataDir, "images", name), jpeg, {
      flag: "wx",
      mode: 0o600,
    });
  }
  return `/images/${name}`;
}
export async function deleteImage(id: string) {
  const name = `${id}.jpg`;
  if (!validName(name)) return;
  if (config.gcsBucket)
    await new Storage()
      .bucket(config.gcsBucket)
      .file(`images/${name}`)
      .delete({ ignoreNotFound: true });
  else
    await unlink(resolve(config.dataDir, "images", name)).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
}
export async function getImage(name: string): Promise<Buffer | undefined> {
  if (!validName(name)) return;
  try {
    return config.gcsBucket
      ? (
          await new Storage()
            .bucket(config.gcsBucket)
            .file(`images/${name}`)
            .download()
        )[0]
      : await readFile(resolve(config.dataDir, "images", name));
  } catch (e) {
    if (["ENOENT", 404].includes((e as { code: string | number }).code)) return;
    throw e;
  }
}
export async function saveItem(item: Item): Promise<void> {
  await transaction((s) => {
    if (s.items.some((x) => x.id === item.id))
      throw new Error("Duplicate item ID");
    s.items.push(item);
  });
}
export async function listItems() {
  return (await readState()).items.slice().reverse();
}
export async function getItem(id: string) {
  return (await readState()).items.find((x) => x.id === id);
}
