"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.href = `/signin?next=${encodeURIComponent(window.location.pathname)}`;
  }
  if (/^\/api\/(ai|video)\//.test(url) && typeof window !== "undefined") window.dispatchEvent(new Event("frontyr:credits"));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export interface Me {
  user: { id: string; name: string; email?: string; picture?: string; guest?: boolean } | null;
  features: { google: boolean; ai: boolean; offline?: boolean; db: boolean; storage: boolean; video: boolean; replicate: boolean; billing: boolean; guest: boolean; email?: boolean };
}

/** Upload a file: straight to Supabase Storage when configured, otherwise kept as a local object URL. */
export async function uploadFile(file: File, kind: "video" | "audio" | "image" | "model"): Promise<{ url: string; local: boolean }> {
  const presign = await api<{ local?: boolean; uploadUrl?: string; publicUrl?: string }>("/api/upload", { contentType: file.type, size: file.size, kind });
  if (presign.local || !presign.uploadUrl) {
    // Small files become data URLs so they survive reloads; big ones stay session-only.
    if (file.size < 4 * 1024 * 1024) {
      const url = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(file);
      });
      return { url, local: true };
    }
    return { url: URL.createObjectURL(file), local: true };
  }
  const put = await fetch(presign.uploadUrl, { method: "PUT", body: file, headers: { "content-type": file.type, "x-upsert": "false" } });
  if (!put.ok) throw new ApiError(put.status, "Upload failed");
  return { url: presign.publicUrl!, local: false };
}
