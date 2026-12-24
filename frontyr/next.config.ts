import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Content Security Policy: the app talks only to itself; AI and storage calls happen server-side.
// Images may come from Unsplash (marketing), data:/blob: (generated + uploads) and Supabase Storage.
// /media/* redirects to signed Supabase Storage URLs, and the browser uploads there directly.
const supabaseOrigin = (() => {
  try {
    const u = new URL(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    return u.protocol === "https:" ? u.origin : "";
  } catch {
    return "";
  }
})();
const storageHost = supabaseOrigin ? ` ${supabaseOrigin}` : "";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://images.unsplash.com https://lh3.googleusercontent.com${storageHost}`,
  `media-src 'self' data: blob:${storageHost}`,
  "font-src 'self' data:",
  `connect-src 'self' blob: data:${storageHost}${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join("; ");

// The sealed frame that runs AI-written scene code (public/scene/frame.html). `sandbox` gives it an
// origin of its own, so it has no access to the app's page, cookies or storage; nothing can be fetched
// or sent; code may only be evaluated here. The app's own policy (default-src 'self') stops it
// navigating anywhere else.
const sceneCsp = ["default-src 'none'", "script-src 'unsafe-inline' 'unsafe-eval' blob:", "worker-src blob:", "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'", "sandbox allow-scripts"].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/scene/frame.html",
        headers: [
          { key: "Content-Security-Policy", value: sceneCsp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/((?!scene/frame\\.html).*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};

export default nextConfig;
