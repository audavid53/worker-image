import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, features } from "./env";
import { HttpError } from "./errors";

// One server-side Supabase client (secret key: bypasses RLS, never sent to the browser).
// Tables and functions: supabase/migrations/*.sql
let client: SupabaseClient | null = null;
export function supa(): SupabaseClient | null {
  if (!features.db) return null;
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseSecret, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }) },
    });
  }
  return client;
}

export function must(): SupabaseClient {
  const s = supa();
  if (!s) throw new HttpError(501, "Supabase is not configured (SUPABASE_URL, SUPABASE_SECRET_KEY).");
  return s;
}

/** Map database errors to user-facing ones; never echo raw messages (they can contain URLs or data). */
export function dbError(error: { message: string } | null): void {
  if (!error) return;
  const m = error.message;
  if (m.includes("INSUFFICIENT_CREDITS")) throw new HttpError(402, "Not enough credits for this.");
  if (m.includes("PROJECT_TOO_LARGE")) throw new HttpError(413, "This project is too large to sync. Remove some embedded images.");
  if (m.includes("PAYMENT_AMOUNT_MISMATCH")) throw new HttpError(409, "The amount paid does not match the checkout. Contact support with your reference.");
  if (m.includes("PAYMENT_NOT_FOUND")) throw new HttpError(404, "Payment not found.");
  console.error("[frontyr] supabase", m.replace(/https?:\/\/\S+/g, "[url]").slice(0, 300));
  throw new HttpError(503, "Storage is temporarily unavailable. Try again shortly.");
}

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await must().rpc(name, args);
  dbError(error);
  return data as T;
}
