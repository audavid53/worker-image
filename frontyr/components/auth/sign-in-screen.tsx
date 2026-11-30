"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Component as ProSignIn } from "@/components/ui/pro-sign-in-animation";
import { FrontyrMark, Wordmark } from "@/components/brand";
import { api, type Me } from "@/lib/api";

const ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't configured yet. Use your email instead.",
  state_mismatch: "That sign-in link expired. Please try again.",
  exchange_failed: "Google sign-in failed. Please try again.",
  no_subject: "Google didn't return an account. Please try again.",
};

/** Email + password: create an account or sign in. */
function EmailForm({ next, busy, setBusy, setError }: { next: string; busy: boolean; setBusy: (b: boolean) => void; setError: (e: string | null) => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode, name: name || undefined, email, password, next }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Could not sign in.");
      window.location.replace(d.next ?? next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setBusy(false);
    }
  };

  return (
    <form className="email-form rise" onSubmit={submit}>
      <div className="or">
        <i />
        or with email
        <i />
      </div>
      {mode === "signup" ? (
        <label className="field">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={60} />
        </label>
      ) : null}
      <label className="field">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="email" required />
      </label>
      <label className="field">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "signup" ? "Password (8+ characters)" : "Password"}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          minLength={8}
          required
        />
      </label>
      <button className="soc" type="submit" disabled={busy}>
        {busy ? "One moment…" : mode === "signup" ? "Create account" : "Sign in with email"}
      </button>
      <button type="button" className="switch" onClick={() => (setMode(mode === "signup" ? "signin" : "signup"), setError(null))}>
        {mode === "signup" ? "Have an account? Sign in" : "New here? Create an account"}
      </button>
    </form>
  );
}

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
      subtitle="Continue with Google, or use your email."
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
      {me?.features.email ? <EmailForm next={next} busy={busy} setBusy={setBusy} setError={setError} /> : null}
      {me?.features.guest ? (
        <button className="soc rise" type="button" onClick={guest} disabled={busy}>
          Try it as a guest
        </button>
      ) : null}
      <p className="note rise">We only keep your name and email. Projects are private to your account.</p>
    </ProSignIn>
  );
}
