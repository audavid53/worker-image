import { errorResponse, json, requireUser } from "@/lib/server/http";
import { getBalance, PRICES } from "@/lib/server/credits";
import { features } from "@/lib/server/env";

export async function GET() {
  try {
    const user = await requireUser();
    return json({ balance: await getBalance(user.id), prices: PRICES, video: features.video }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
