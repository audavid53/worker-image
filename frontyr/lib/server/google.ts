import "server-only";
import { Google } from "arctic";
import { env } from "./env";

export function googleClient(origin: string) {
  const base = env.appUrl || origin;
  return new Google(env.googleClientId, env.googleClientSecret, `${base}/api/auth/callback/google`);
}
