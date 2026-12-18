// Trends, aliases and season words for the screens (stage 7). Read once per page load and shared; anyone can read
// them. A failed read leaves empty lists, so nothing trend-related shows rather than anything made up.
import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import type { TrendAlias, TrendSummary } from "@/lib/trends";

export type TrendData = { trends: TrendSummary[]; aliases: TrendAlias[]; seasonKeys: string[]; ready: boolean };
const EMPTY: TrendData = { trends: [], aliases: [], seasonKeys: [], ready: false };
let cache: Promise<TrendData> | null = null;

export function loadTrendData(force = false): Promise<TrendData> {
  if (cache && !force) return cache;
  cache = (async () => {
    const db = supabase as any;
    const [summaries, aliases, season] = await Promise.all([
      db.rpc("trend_summaries"),
      db.from("trend_aliases").select("alias_key, trend_id"),
      db.from("trend_season_words").select("word_key"),
    ]);
    return {
      trends: summaries.error ? [] : ((summaries.data ?? []) as any[]).map((row) => ({
        id: row.id, name: row.name, slug: row.slug, createdAt: row.created_at, postCount: row.post_count ?? 0, lastPostAt: row.last_post_at ?? null,
      })),
      aliases: aliases.error ? [] : ((aliases.data ?? []) as any[]).map((row) => ({ aliasKey: row.alias_key, trendId: row.trend_id })),
      seasonKeys: season.error ? [] : ((season.data ?? []) as any[]).map((row) => row.word_key as string),
      ready: true,
    };
  })();
  return cache;
}

export function useTrendData(): TrendData {
  const [data, setData] = React.useState<TrendData>(EMPTY);
  React.useEffect(() => {
    let alive = true;
    void loadTrendData().then((value) => { if (alive) setData(value); });
    return () => { alive = false; };
  }, []);
  return data;
}
