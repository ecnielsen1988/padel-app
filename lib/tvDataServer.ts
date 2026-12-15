import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leagueDivisions, leagueStandings, type LeaguePool, upcomingLeagueMatches } from "@/lib/partnerLeague";
import { danishNow } from "@/lib/playerMatches";
import { WINTER_2027 } from "@/lib/partnerTournaments";
import { getCachedRankingOverview, type TvRankingData } from "@/lib/rankingOverview";
import { supabaseServiceRole } from "@/lib/supabaseServiceRole";

export async function readTvRankings(): Promise<TvRankingData> {
  const { activeRanking, monthly, women, eggs } = await getCachedRankingOverview();
  return { rangliste: activeRanking, monthly, women, eggs };
}

export async function readTvLeague() {
  const { data, error } = await (supabaseServiceRole as SupabaseClient).rpc("partner_league_pools_for", {
    p_actor: null, p_tournament: WINTER_2027.id,
  }).abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;

  const pools = (data ?? []) as LeaguePool[];
  const standings = pools
    .sort((a, b) => leagueDivisions.indexOf(a.division) - leagueDivisions.indexOf(b.division) || a.number - b.number)
    .map((pool) => ({
      id: pool.id, division: pool.division, number: pool.number,
      standings: leagueStandings(pool).map(({ place, names, points, setDifference }) => ({ place, names, points, setDifference })),
    }));
  return { pools: standings, matches: upcomingLeagueMatches(pools, danishNow()) };
}
