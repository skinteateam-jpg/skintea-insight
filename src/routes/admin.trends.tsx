// Admin: trends (stage 7, 2026-12-18). Only admins (profiles.is_admin) see or change anything here; the database
// enforces the same. Trends are pages Skintea creates. A new tag used by 5+ different members in 30 days shows as a
// candidate with a similar existing trend as a hint; Chi picks Same as / New trend / Just a hashtag. Similar never
// joins by itself. Rules: src/lib/trends.ts (mirrors the database trend_key).
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isPastTrend, seasonWordKey, similarTrend, trendKey, trendSlug, type TrendAlias, type TrendSummary } from "@/lib/trends";
import { loadTrendData } from "@/lib/useTrendData";

export const Route = createFileRoute("/admin/trends")({
  head: () => ({ meta: [{ title: "Trends — Skintea Admin" }, { name: "robots", content: "noindex" }] }),
  component: AdminTrends,
});

const ESPRESSO = "#1C0A00";
const CREAM = "#FFFCF8";
const BORDER = "#E8DDD4";
const CRIMSON = "#A8001C";
const MUTED = "#8A7A70";
const card: React.CSSProperties = { background: "#fff", border: `0.5px solid ${BORDER}`, borderRadius: 12, padding: 16, marginBottom: 16 };
const input: React.CSSProperties = { background: CREAM, border: `0.5px solid ${BORDER}`, borderRadius: 8, padding: "0 10px", minHeight: 44, fontSize: 16, color: ESPRESSO, fontFamily: "inherit", outline: "none", minWidth: 0 };
const button: React.CSSProperties = { background: ESPRESSO, color: CREAM, border: "none", borderRadius: 8, minHeight: 44, padding: "0 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
const ghost: React.CSSProperties = { ...button, background: "#fff", color: ESPRESSO, border: `1px solid ${BORDER}` };

type Candidate = { tag_key: string; sample_tag: string; user_count: number; post_count: number };

function AdminTrends() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [trends, setTrends] = useState<TrendSummary[]>([]);
  const [aliases, setAliases] = useState<TrendAlias[]>([]);
  const [seasonKeys, setSeasonKeys] = useState<string[]>([]);
  const [seasonWords, setSeasonWords] = useState<{ word_key: string; word: string }[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSeason, setNewSeason] = useState("");
  const [aliasDraft, setAliasDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (!cancelled) navigate({ to: "/" }); return; }
      const { data: profile } = await supabase.from("profiles").select("is_admin").eq("user_id", user.id).maybeSingle();
      if (cancelled) return;
      if (!profile?.is_admin) { navigate({ to: "/" }); return; }
      setUserId(user.id);
      setAllowed(true);
      await reload();
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  async function reload() {
    const db = supabase as any;
    const [data, season, cand] = await Promise.all([
      loadTrendData(true),
      db.from("trend_season_words").select("word_key, word").order("word"),
      db.rpc("trend_candidates"),
    ]);
    setTrends(data.trends);
    setAliases(data.aliases);
    setSeasonKeys(data.seasonKeys);
    setSeasonWords(season.error ? [] : season.data ?? []);
    setCandidates(cand.error ? [] : cand.data ?? []);
    if (cand.error) setError(`Couldn't load candidates: ${cand.error.message}`);
  }

  async function run(label: string, action: () => Promise<{ error: { message: string } | null }>) {
    if (busy) return;
    setBusy(true); setError(null); setNote(null);
    const { error: actionError } = await action();
    setBusy(false);
    if (actionError) { setError(`${label} failed: ${actionError.message}`); return; }
    setNote(`${label} done.`);
    await reload();
  }

  const db = supabase as any;
  const createTrend = (name: string, fromTag?: string) => run(`New trend "${name}"`, async () => {
    const clean = name.trim().replace(/\s+/g, " ").slice(0, 60);
    const key = trendKey(clean, seasonKeys);
    const slug = trendSlug(clean);
    if (clean.length < 2 || !key || !slug) return { error: { message: "Use a name of at least 2 letters that is not only a season word." } };
    const made = await db.from("trends").insert({ name: clean, slug, name_key: key, created_by: userId }).select("id").single();
    if (made.error) return made;
    if (fromTag) {
      const decided = await db.from("trend_tag_decisions").upsert({ tag_key: fromTag, decision: "trend", trend_id: made.data.id, decided_by: userId });
      if (decided.error) return decided;
      if (fromTag !== key) return db.from("trend_aliases").insert({ alias_key: fromTag, trend_id: made.data.id });
    }
    return { error: null };
  });
  const addAlias = (tagKey: string, trendId: string, decide: boolean) => run(`Alias "${tagKey}"`, async () => {
    const key = trendKey(tagKey, seasonKeys);
    if (!key) return { error: { message: "That word is empty after removing makeup/look and season words." } };
    const added = await db.from("trend_aliases").insert({ alias_key: key, trend_id: trendId });
    if (added.error) return added;
    return decide ? db.from("trend_tag_decisions").upsert({ tag_key: tagKey, decision: "alias", trend_id: trendId, decided_by: userId }) : { error: null };
  });
  const justHashtag = (tagKey: string) => run(`"${tagKey}" as a hashtag`, () =>
    db.from("trend_tag_decisions").upsert({ tag_key: tagKey, decision: "hashtag", decided_by: userId }));

  const aliasesOf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const alias of aliases) map.set(alias.trendId, [...(map.get(alias.trendId) ?? []), alias.aliasKey]);
    return map;
  }, [aliases]);

  if (!allowed) return <div style={{ minHeight: "100vh", background: CREAM }} />;

  return (
    <div style={{ minHeight: "100vh", background: CREAM, fontFamily: "DM Sans, sans-serif", color: ESPRESSO }}>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "20px 16px 80px" }}>
        <Link to="/admin" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Admin</Link>
        <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, fontSize: 26, margin: "8px 0 16px" }}>Trends</h1>
        {error && <p role="alert" style={{ color: CRIMSON, fontSize: 13 }}>{error}</p>}
        {note && <p role="status" style={{ color: MUTED, fontSize: 13 }}>{note}</p>}

        <section style={card} aria-label="Candidates">
          <h2 style={{ fontSize: 16, margin: "0 0 4px" }}>New candidates</h2>
          <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>Tags used by 5+ different members in the last 30 days that are not a trend, alias, season word or decided tag.</p>
          {candidates.length === 0 && <p style={{ fontSize: 13, color: MUTED }}>No candidates right now.</p>}
          {candidates.map((cand) => {
            const hint = similarTrend(cand.tag_key, trends, aliases, seasonKeys);
            return (
              <div key={cand.tag_key} style={{ borderTop: `0.5px solid ${BORDER}`, padding: "10px 0" }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>#{cand.sample_tag}</div>
                <div style={{ fontSize: 12, color: MUTED }}>{cand.user_count} members · {cand.post_count} posts{hint ? ` · looks like ${hint.name}` : ""}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {hint && <button type="button" style={button} disabled={busy} onClick={() => void addAlias(cand.tag_key, hint.id, true)}>Same as {hint.name}</button>}
                  <button type="button" style={hint ? ghost : button} disabled={busy} onClick={() => {
                    // The hashtag is only a starting point: Chi names the trend ("toastymakeup" -> "Toasty").
                    const name = window.prompt("Trend name", cand.sample_tag);
                    if (name && name.trim()) void createTrend(name, cand.tag_key);
                  }}>New trend</button>
                  <button type="button" style={ghost} disabled={busy} onClick={() => void justHashtag(cand.tag_key)}>Just a hashtag</button>
                </div>
              </div>
            );
          })}
        </section>

        <section style={card} aria-label="Trends">
          <h2 style={{ fontSize: 16, margin: "0 0 10px" }}>Trends</h2>
          <form onSubmit={(event) => { event.preventDefault(); if (newName.trim()) void createTrend(newName).then(() => setNewName("")); }} style={{ display: "flex", gap: 6, marginBottom: 12 }}>
            <input aria-label="New trend name" placeholder="Trend name, e.g. Toasty" value={newName} onChange={(event) => setNewName(event.target.value)} style={{ ...input, flex: 1 }} />
            <button type="submit" style={button} disabled={busy || !newName.trim()}>Create</button>
          </form>
          {trends.length === 0 && <p style={{ fontSize: 13, color: MUTED }}>No trends yet.</p>}
          {trends.map((trend) => (
            <div key={trend.id} style={{ borderTop: `0.5px solid ${BORDER}`, padding: "10px 0" }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <Link to="/trends/$slug" params={{ slug: trend.slug }} style={{ fontSize: 15, fontWeight: 600, color: ESPRESSO }}>{trend.name}</Link>
                <span style={{ fontSize: 12, color: MUTED }}>{trend.postCount} posts{isPastTrend(trend.lastPostAt, trend.createdAt) ? " · Past trend" : ""}</span>
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button type="button" style={{ ...ghost, minHeight: 32, padding: "0 10px", fontWeight: 400 }} disabled={busy} onClick={() => {
                  const name = window.prompt("Rename trend", trend.name)?.trim().replace(/\s+/g, " ").slice(0, 60);
                  if (!name || name === trend.name) return;
                  const key = trendKey(name, seasonKeys);
                  const slug = trendSlug(name);
                  if (name.length < 2 || !key || !slug) { setError("Use a name of at least 2 letters that is not only a season word."); return; }
                  void run(`Rename to "${name}"`, () => db.from("trends").update({ name, slug, name_key: key }).eq("id", trend.id));
                }}>Rename</button>
                <button type="button" style={{ ...ghost, minHeight: 32, padding: "0 10px", fontWeight: 400, color: CRIMSON }} disabled={busy} onClick={() => {
                  if (window.confirm(`Delete the trend "${trend.name}"? Its page and aliases go away. Posts and their hashtags stay.`)) void run(`Delete "${trend.name}"`, () => db.from("trends").delete().eq("id", trend.id));
                }}>Delete</button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {(aliasesOf.get(trend.id) ?? []).map((alias) => (
                  <button key={alias} type="button" disabled={busy} aria-label={`Remove alias ${alias}`}
                    onClick={() => { if (window.confirm(`Remove the alias "${alias}" from ${trend.name}?`)) void run(`Remove alias "${alias}"`, () => db.from("trend_aliases").delete().eq("alias_key", alias)); }}
                    style={{ ...ghost, minHeight: 32, padding: "0 10px", fontWeight: 400 }}>{alias} ×</button>
                ))}
              </div>
              <form onSubmit={(event) => { event.preventDefault(); const value = aliasDraft[trend.id]?.trim(); if (value) void addAlias(value, trend.id, false).then(() => setAliasDraft((prev) => ({ ...prev, [trend.id]: "" }))); }}
                style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input aria-label={`New alias for ${trend.name}`} placeholder="Add an alias, e.g. toasted" value={aliasDraft[trend.id] ?? ""} onChange={(event) => setAliasDraft((prev) => ({ ...prev, [trend.id]: event.target.value }))} style={{ ...input, flex: 1 }} />
                <button type="submit" style={ghost} disabled={busy || !(aliasDraft[trend.id] ?? "").trim()}>Add alias</button>
              </form>
            </div>
          ))}
        </section>

        <section style={card} aria-label="Season and occasion words">
          <h2 style={{ fontSize: 16, margin: "0 0 4px" }}>Season and occasion words</h2>
          <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>Removed from a hashtag before it is matched to a trend ("toasty fall" joins Toasty).</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            {seasonWords.map((row) => (
              <button key={row.word_key} type="button" disabled={busy} aria-label={`Remove ${row.word}`}
                onClick={() => { if (window.confirm(`Remove "${row.word}"?`)) void run(`Remove "${row.word}"`, () => db.from("trend_season_words").delete().eq("word_key", row.word_key)); }}
                style={{ ...ghost, minHeight: 32, padding: "0 10px", fontWeight: 400 }}>{row.word} ×</button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); const word = newSeason.trim().toLowerCase(); const key = seasonWordKey(word); if (key.length >= 2) void run(`Add "${word}"`, () => db.from("trend_season_words").insert({ word_key: key, word })).then(() => setNewSeason("")); }}
            style={{ display: "flex", gap: 6 }}>
            <input aria-label="New season or occasion word" placeholder="e.g. graduation" value={newSeason} onChange={(event) => setNewSeason(event.target.value)} style={{ ...input, flex: 1 }} />
            <button type="submit" style={ghost} disabled={busy || seasonWordKey(newSeason).length < 2}>Add</button>
          </form>
        </section>
      </div>
    </div>
  );
}
