import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute, HttpError } from "@/lib/server/http";
import { env, features } from "@/lib/server/env";
import { storeMedia } from "@/lib/server/media";
import { limit } from "@/lib/server/ratelimit";
import { ELEVEN_VOICE_IDS } from "@/lib/voices";

export const maxDuration = 120;

// ElevenLabs, ported from Aesyr Studio (server/audio.ts): a character's line in their chosen voice,
// or a sound effect from a description. The key stays on the server.
const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("voice"), text: z.string().trim().min(1).max(1000), delivery: z.string().max(200).default(""), voice: z.enum(ELEVEN_VOICE_IDS) }),
  z.object({ kind: z.literal("sfx"), text: z.string().trim().min(2).max(400), seconds: z.number().min(0.5).max(22) }),
]);

/** Louder, looser delivery for shouting; steadier for calm or whispered lines. */
function voiceSettings(delivery: string) {
  const hot = /shout|yell|excit|panic|angry|scream/i.test(delivery);
  const soft = /whisper|calm|sad|slow|tired/i.test(delivery);
  return { stability: hot ? 0.3 : soft ? 0.65 : 0.5, similarity_boost: 0.75, style: hot ? 0.6 : 0.2 };
}

export const POST = aiRoute(
  Body,
  async (b, user) => {
    if (!features.audio) throw new HttpError(501, "Audio generation needs ELEVENLABS_API_KEY on the server. Use the free voice or upload audio meanwhile.");
    if (!(await limit(user.id, "audio", 60, 3600))) throw new HttpError(429, "Hourly audio limit reached. Try again later.");
    const [path, payload] =
      b.kind === "sfx"
        ? ["/v1/sound-generation?output_format=mp3_44100_128", { text: b.text, duration_seconds: b.seconds, prompt_influence: 0.5 }]
        : // Same model as Aesyr Studio. The delivery note shapes the voice settings instead of being read aloud.
          [`/v1/text-to-speech/${b.voice}?output_format=mp3_44100_128`, { text: b.text, model_id: "eleven_multilingual_v2", voice_settings: voiceSettings(b.delivery) }];
    let res: Response;
    try {
      res = await fetch(`https://api.elevenlabs.io${path}`, {
        method: "POST",
        headers: { "xi-api-key": env.elevenlabsKey, "content-type": "application/json", accept: "audio/mpeg" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      throw new HttpError(502, "The audio service did not answer. Try again.");
    }
    if (!res.ok) {
      if (res.status === 401) throw new HttpError(502, `The ElevenLabs key was refused: it needs ${b.kind === "sfx" ? "sound effects" : "text to speech"} permission.`);
      if (res.status === 429) throw new HttpError(429, "The audio service is busy. Try again in a minute.");
      throw new HttpError(502, `Audio generation failed (${res.status}).`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { url: await storeMedia(user.id, b.kind === "sfx" ? "sfx" : "voice", bytes, "audio/mpeg", "mp3") };
  },
  { credits: (b) => (b.kind === "sfx" ? PRICES.audioSfx : PRICES.audioVoice), reason: "audio" },
);
