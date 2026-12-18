import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Several quizzes can share one Supabase project: every Vercel deployment sets NEXT_PUBLIC_QUIZ_INSTANCE
 * (e.g. "chef"). Each instance has its own quiz file in Storage, its own games (games.instance) and its own
 * admin password (ADMIN_PASSWORD on that deployment). Without the variable the instance is "main" – the original quiz.
 */
const raw = (process.env.NEXT_PUBLIC_QUIZ_INSTANCE ?? "").trim().toLowerCase();
export const INSTANCE = /^[a-z0-9-]{1,30}$/.test(raw) ? raw : "main";
export const IS_MAIN = INSTANCE === "main";

/**
 * The active game of this instance (newest). Until supabase/upgrade-now.sql has added games.instance,
 * the main quiz falls back to the old query, so deploying before the SQL is run breaks nothing.
 */
export async function fetchActiveGame<T>(sb: SupabaseClient): Promise<T | null> {
  const base = () => sb.from("games").select("*").eq("active", true).order("created_at", { ascending: false }).limit(1);
  const r = await base().eq("instance", INSTANCE).maybeSingle();
  if (r.error && IS_MAIN) return ((await base().maybeSingle()).data as T | null) ?? null;
  return (r.data as T | null) ?? null;
}

/** Join codes in use in any active game – of every instance, since a phone joins by code alone. */
export async function activeJoinCodes(sb: SupabaseClient): Promise<Set<string>> {
  const { data: games } = await sb.from("games").select("id").eq("active", true);
  const ids = (games ?? []).map((g) => g.id as string);
  if (!ids.length) return new Set();
  const { data: teams } = await sb.from("teams").select("join_code").in("game_id", ids);
  return new Set((teams ?? []).map((t) => t.join_code as string));
}
