import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");
// Shares the repo-root .env (OPENROUTER_API_KEY lives there).
try {
  process.loadEnvFile(resolve(ROOT, "../.env"));
} catch {
  /* fall back to the real environment */
}

export const config = {
  resendKey: process.env.RESEND_API_KEY ?? "",
  emailFrom: process.env.EMAIL_FROM ?? "",
  campusDomains: (process.env.CAMPUS_EMAIL_DOMAINS ?? "emory.edu").split(",").map(s => s.trim().toLowerCase()).filter(Boolean),
  serviceToken: process.env.IMAGE_SERVICE_TOKEN ?? "",
  publicOrigin: process.env.PUBLIC_ORIGIN ?? "http://localhost:5174",
  staffIds: (process.env.STAFF_USER_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean),
  port: Number(process.env.IMAGE_RECOGNITION_PORT ?? 8790),
  openrouterKey: process.env.OPENROUTER_API_KEY ?? "",
  visionModel: process.env.VISION_MODEL ?? "openai/gpt-6-luna",
  dataDir: resolve(ROOT, "data"),
  // Set on Cloud Run (e.g. lostnfound-370-images). Empty = use the local data/ folder.
  gcsBucket: process.env.GCS_BUCKET ?? "",
  publicDir: resolve(ROOT, "public"),
  timeZone: "America/New_York",
  // Class showcase: demo accounts only, real sign-ups off, old demo reports deleted. See demo.ts.
  // On by default; set DEMO_MODE=false for real accounts (the self-checks do this).
  demoMode: process.env.DEMO_MODE !== "false",
  demoKeepDays: Number(process.env.DEMO_KEEP_DAYS ?? 7),
};
