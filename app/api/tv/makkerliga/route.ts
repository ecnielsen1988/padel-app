import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leagueDivisions, leagueStandings, type LeaguePool, type TvLeaguePool } from "@/lib/partnerLeague";
import { WINTER_2027 } from "@/lib/partnerTournaments";
import { NO_STORE_HEADERS } from "@/lib/publicCache";
import { supabaseServiceRole } from "@/lib/supabaseServiceRole";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { data, error } = await (supabaseServiceRole as SupabaseClient).rpc("partner_league_pools_for", {
      p_actor: null, p_tournament: WINTER_2027.id,
    }).abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;

    const pools: TvLeaguePool[] = ((data ?? []) as LeaguePool[])
      .sort((a, b) => leagueDivisions.indexOf(a.division) - leagueDivisions.indexOf(b.division) || a.number - b.number)
      .map((pool) => ({
        id: pool.id, division: pool.division, number: pool.number,
        standings: leagueStandings(pool).map(({ place, names, points, setDifference }) => ({ place, names, points, setDifference })),
      }));
    return NextResponse.json({ pools }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("TV Makkerliga", error);
    return NextResponse.json({ error: "Kunne ikke hente Makkerligaens stillinger." }, { status: 503, headers: NO_STORE_HEADERS });
  }
}
