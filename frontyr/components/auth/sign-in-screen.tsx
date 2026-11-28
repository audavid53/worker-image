"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Component as ProSignIn } from "@/components/ui/pro-sign-in-animation";
import { FrontyrMark, Wordmark } from "@/components/brand";
import { api, type Me } from "@/lib/api";

const ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
  state_mismatch: "That sign-in link expired. Please try again.",
  exchange_failed: "Google sign-in failed. Please try again.",
  no_subject: "Google didn't return an account. Please try again.",
};

export function SignInScreen() {
  const params = useSearchParams();
  const next = params.get("next") || "/studio";
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(ERRORS[params.get("error") ?? ""] ?? null);

  useEffect(() => {
    api<Me>("/api/auth/me")
      .then((m) => {
        if (m.user) window.location.replace(next);
        else setMe(m);
      })
      .catch(() => setMe(null));
  }, [next]);

  const google = () => {
    if (me && !me.features.google) {
      setError(ERRORS.google_not_configured);
      return;
    }
    setBusy(true);
    window.location.href = `/api/auth/google?next=${encodeURIComponent(next)}`;
  };

  const guest = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/auth/guest?next=${encodeURIComponent(next)}`, { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      window.location.replace(d.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start a guest session");
      setBusy(false);
    }
  };

  return (
    <ProSignIn
      brand={<Wordmark />}
      mark={<FrontyrMark animated className="mark rise size-14" />}
      title="Lights. Camera. Sign in."
      subtitle="One tap with Google and you're in the director's chair."
      joinText="New here?"
      joinLabel="Back to start"
      joinHref="/"
      footerText="Direct it before you generate."
      termsHref="/legal/terms"
      privacyHref="/legal/privacy"
      showEmail={false}
      googleLabel="Continue with Google"
      onGoogle={google}
      busy={busy}
      error={error}
    >
      {me?.features.guest ? (
        <button className="soc rise" type="button" onClick={guest} disabled={busy}>
          Try it as a guest
        </button>
      ) : null}
      <p className="note rise">We only read your name, email and photo. Projects are private to your account.</p>
    </ProSignIn>
  );
}
