import { PRICES } from "@/lib/server/credits";
import { z } from "zod";
import { aiRoute, HttpError } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { speech } from "@/lib/ai/openai";
import { TTS_VOICES } from "@/lib/ai/schemas";
import { storeMedia } from "@/lib/server/media";

const Body = z.object({
  text: z.string().min(1).max(1500),
  delivery: z.string().max(400),
  voiceNote: z.string().max(600),
  voice: z.enum(TTS_VOICES),
});

export const POST = aiRoute(Body, async (b, user) => {
  if (!features.ai) throw new HttpError(501, "AI voices need OPENAI_API_KEY — using the free browser voice instead.");
  const audio = await speech(b.text, b.voice, `Voice: ${b.voiceNote}\nDelivery: ${b.delivery || "natural"}. Perform it like an actor, not a narrator.`);
  return { url: await storeMedia(user.id, "tts", audio, "audio/mpeg", "mp3") };
}, { credits: PRICES.tts, reason: "tts" });
