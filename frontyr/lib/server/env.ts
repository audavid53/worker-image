import "server-only";

// Centralised, server-only configuration. Nothing here is ever sent to the browser.
const e = process.env;

export const env = {
  appUrl: e.APP_URL?.replace(/\/$/, ""),
  authSecret: e.AUTH_SECRET ?? "",
  googleClientId: e.GOOGLE_CLIENT_ID ?? "",
  googleClientSecret: e.GOOGLE_CLIENT_SECRET ?? "",
  allowGuest: e.ALLOW_GUEST === "true" || e.NODE_ENV !== "production",
  openaiKey: e.OPENAI_API_KEY ?? "",
  modelReasoning: e.OPENAI_REASONING_MODEL || "gpt-5.5",
  modelFast: e.OPENAI_FAST_MODEL || "gpt-5.4-mini",
  modelImage: e.OPENAI_IMAGE_MODEL || "gpt-image-2",
  modelTts: e.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
  databaseUrl: e.DATABASE_URL ?? "",
  upstashUrl: e.UPSTASH_REDIS_REST_URL ?? "",
  upstashToken: e.UPSTASH_REDIS_REST_TOKEN ?? "",
  dailyAiLimit: Number(e.AI_DAILY_LIMIT ?? 150),
  signupCredits: Number(e.SIGNUP_CREDITS ?? 200),
  devCredits: Number(e.DEV_CREDITS ?? 1000),
  video: {
    base: e.VIDEO_API_BASE?.replace(/\/$/, "") ?? "",
    key: e.VIDEO_API_KEY ?? "",
    seedance: e.VIDEO_MODEL_SEEDANCE || "seedance",
    minimax: e.VIDEO_MODEL_MINIMAX || "minimax",
  },
  r2: {
    accountId: e.R2_ACCOUNT_ID ?? "",
    accessKeyId: e.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: e.R2_SECRET_ACCESS_KEY ?? "",
    bucket: e.R2_BUCKET ?? "",
    publicBase: e.R2_PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "",
  },
};

export const features = {
  google: !!(env.googleClientId && env.googleClientSecret),
  ai: !!env.openaiKey,
  db: !!env.databaseUrl,
  redis: !!(env.upstashUrl && env.upstashToken),
  video: !!(env.video.base && env.video.key),
  storage: !!(env.r2.accountId && env.r2.accessKeyId && env.r2.secretAccessKey && env.r2.bucket && env.r2.publicBase),
};

export function secretKey(): Uint8Array {
  const s = env.authSecret || (e.NODE_ENV !== "production" ? "frontyr-dev-only-secret-change-me-0000000000" : "");
  if (s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars). Generate one with: openssl rand -base64 32");
  return new TextEncoder().encode(s);
}
