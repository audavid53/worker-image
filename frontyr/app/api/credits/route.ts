import { errorResponse, json, requireUser } from "@/lib/server/http";
import { getBalance, PRICES } from "@/lib/server/credits";
import { features } from "@/lib/server/env";
import { availableOptions } from "@/lib/server/video";

export async function GET() {
  try {
    const user = await requireUser();
    return json(
      {
        balance: await getBalance(user.id),
        prices: PRICES,
        video: features.video && !user.guest,
        videoOptions: features.video ? availableOptions() : [],
        images: { openai: features.ai, nanoBanana: features.replicate, free: true },
        audio: features.audio,
        tripo: features.tripo && !user.guest,
        motion: { unimate: features.unimate && !user.guest, blender: features.blender && !user.guest },
        billing: features.billing && !user.guest,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
