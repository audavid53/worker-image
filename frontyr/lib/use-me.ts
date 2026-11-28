"use client";
import { useEffect, useState } from "react";
import { api, type Me } from "./api";

let cache: Promise<Me> | null = null;
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    cache ??= api<Me>("/api/auth/me");
    cache.then(setMe).catch(() => (cache = null));
  }, []);
  return me;
}
