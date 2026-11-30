"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

const TABLES = ["missions", "applications", "notifications", "messages", "deliveries"];

/**
 * Met la page à jour toute seule : abonnement Supabase Realtime (respecte RLS)
 * + rafraîchissement de secours toutes les 30 s quand l'onglet est visible.
 */
export function LiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);

    if (!url || !key) return () => clearInterval(poll);
    const supabase = createBrowserClient(url, key);
    let channel = supabase.channel("micromissions-live");
    for (const table of TABLES) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe();

    return () => {
      clearInterval(poll);
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
