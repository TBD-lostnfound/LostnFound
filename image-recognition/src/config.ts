import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");
// Shares the repo-root .env (OPENROUTER_API_KEY lives there).
try {
  process.loadEnvFile(resolve(ROOT, "../.env"));
} catch {
  /* fall back to the real environment */
}

export const config = {
  sensitiveRouting:process.env.SENSITIVE_ROUTING!=="false",
  oidcIssuer:process.env.OIDC_ISSUER??"",oidcClientId:process.env.OIDC_CLIENT_ID??"",oidcSecret:process.env.OIDC_CLIENT_SECRET??"",
  turnstileSiteKey:process.env.TURNSTILE_SITE_KEY??"",turnstileSecret:process.env.TURNSTILE_SECRET_KEY??"",
  stripeKey:process.env.STRIPE_SECRET_KEY??"",stripeWebhook:process.env.STRIPE_WEBHOOK_SECRET??"",stripeSubscriptionPrice:process.env.STRIPE_SUBSCRIPTION_PRICE??"",
  schedulerAccount: process.env.SCHEDULER_ACCOUNT ?? "",
  schedulerAudience: process.env.SCHEDULER_AUDIENCE ?? "",
  localMode: process.env.LOCAL_TEST_MODE === "true",
  emailMode: process.env.EMAIL_DELIVERY_MODE ?? "resend",
  safetyEnabled: process.env.PHOTO_SAFETY_ENABLED !== "false",
  retentionEnabled: process.env.RETENTION_ENABLED === "true",
  retentionDays: Math.max(7, Number(process.env.RETENTION_DAYS) || 180),
  dailyAICalls: Math.max(1, Number(process.env.AI_DAILY_REQUEST_LIMIT) || 300),
  dailyAIDollars: Math.max(.01, Number(process.env.AI_DAILY_KNOWN_COST_LIMIT) || 5),
  host: process.env.IMAGE_SERVICE_HOST ?? "0.0.0.0",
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
};
