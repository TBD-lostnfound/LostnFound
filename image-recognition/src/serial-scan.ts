import { Worker } from "node:worker_threads";
import sharp from "sharp";
let busy = false;
export async function scanSerial(photo: Buffer): Promise<string[]> {
  if (busy) throw Error("A label scan is already running. Try shortly.");
  busy = true;
  try {
    const meta = await sharp(photo).metadata();
    return await new Promise((resolve, reject) => {
      const worker = new Worker(
        new URL("./pipeline/ocr-worker.mjs", import.meta.url),
        { execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 256 } },
      );
      let settled = false;
      const done = (err: Error | null, result: string[] = []) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        err ? reject(err) : resolve(result);
      };
      const timer = setTimeout(
        () =>
          done(
            Error("Label scan timed out. Enter the serial number manually."),
          ),
        20000,
      );
      worker.once("message", (m) =>
        m.error
          ? done(Error("Could not read this label. Enter it manually."))
          : done(null, m.candidates ?? []),
      );
      worker.once("error", () => done(Error("Label scan failed.")));
      worker.once("exit", () => {
        if (!settled) done(Error("Label scan stopped."));
      });
      worker.postMessage({
        photo,
        width: meta.width,
        height: meta.height,
        mode: "serial",
      });
    });
  } finally {
    busy = false;
  }
}
