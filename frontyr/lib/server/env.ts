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
  /** Writes and reviews scene code. */
  modelScene: e.OPENAI_SCENE_MODEL || e.OPENAI_REASONING_MODEL || "gpt-5.5",
  modelFast: e.OPENAI_FAST_MODEL || "gpt-5.4-mini",
  modelImage: e.OPENAI_IMAGE_MODEL || "gpt-image-2",
  modelTts: e.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
  dailyAiLimit: Number(e.AI_DAILY_LIMIT ?? 150),
  signupCredits: Number(e.SIGNUP_CREDITS ?? 40),
  devCredits: Number(e.DEV_CREDITS ?? 1000),
  // Supabase: Postgres (projects, credits, jobs, payments, rate limits) and Storage (media).
  // The Vercel ↔ Supabase integration names the secret SUPABASE_SERVICE_ROLE_KEY; both names work.
  supabaseUrl: (e.SUPABASE_URL || e.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
  supabaseSecret: e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY || "",
  mediaBucket: e.SUPABASE_MEDIA_BUCKET || "frontyr-media",
  // Video and image providers, billed to your own accounts (the same keys as Aesyr Studio).
  minimaxKey: e.MINIMAX_API_KEY || e.minimax_api_key || "",
  replicateKey: e.REPLICATE_API_TOKEN || e.REPLICATE_API_KEY || e.replicate_api_key || "",
  // Google AI Studio: Nano Banana pictures. The misspelt name is one a real deployment uses.
  geminiKey: (e.GEMINI_API_KEY || e.GOOGLE_API_KEY || e.GEMININ_API_KEY || "").trim(),
  geminiImageModel: e.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1",
  // WaveSpeed: Seedance 2.0 and Wan 3.0 video.
  wavespeedKey: (e.WAVESPEED_API_TOKEN || e.WAVESPEED_API_KEY || "").trim(),
  videoEnabled: e.VIDEO_GENERATION_ENABLED !== "false",
  videoCallbacks: e.VIDEO_CALLBACKS_DISABLED !== "true",
  // Paystack (NGN) credit top-ups.
  paystackSecret: (e.PAYSTACK_SECRET_KEY || "").trim(),
  // ElevenLabs voices and sound effects.
  elevenlabsKey: e.ELEVENLABS_API_KEY || "",
  // Tripo 3D models (text or image to model, auto-rig).
  tripoKey: e.TRIPO_API_KEY || "",
  tripoModel: e.TRIPO_MODEL || "v3.1-20260211",
  tripoRigModel: e.TRIPO_RIG_MODEL || "v3.0-20260909",
  // RunPod serverless workers shared with Aesyr Studio (min workers 0).
  runpodKey: e.RUNPOD_API_KEY || "",
  runpodUnimate: e.RUNPOD_UNIMATE_ENDPOINT_ID || "",
  runpodBlender: e.RUNPOD_BLENDER_ENDPOINT_ID || "",
};

export const features = {
  google: !!(env.googleClientId && env.googleClientSecret),
  ai: !!env.openaiKey,
  db: !!(env.supabaseUrl && env.supabaseSecret),
  storage: !!(env.supabaseUrl && env.supabaseSecret),
  /** Video needs stored references (Supabase) and at least one provider key. */
  video: !!(env.supabaseUrl && env.supabaseSecret && (env.minimaxKey || env.replicateKey || env.wavespeedKey) && env.videoEnabled),
  replicate: !!env.replicateKey,
  wavespeed: !!env.wavespeedKey,
  gemini: !!env.geminiKey,
  billing: !!(env.paystackSecret && env.appUrl && env.supabaseUrl && env.supabaseSecret),
  audio: !!env.elevenlabsKey,
  /** Async jobs hand the provider a signed link to the stored model, so they need storage too. */
  tripo: !!(env.tripoKey && env.supabaseUrl && env.supabaseSecret),
  unimate: !!(env.runpodKey && env.runpodUnimate && env.supabaseUrl && env.supabaseSecret),
  blender: !!(env.runpodKey && env.runpodBlender && env.supabaseUrl && env.supabaseSecret),
};

export function secretKey(): Uint8Array {
  const s = env.authSecret || (e.NODE_ENV !== "production" ? "frontyr-dev-only-secret-change-me-0000000000" : "");
  if (s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars). Generate one with: openssl rand -base64 32");
  return new TextEncoder().encode(s);
}
