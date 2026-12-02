import "server-only";
import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { WINTER_2027 } from "@/lib/partnerTournaments";
import { supabaseServiceRole } from "@/lib/supabaseServiceRole";

export async function leaguePoolsPublished() {
  await connection();
  try {
    const { data, error } = await (supabaseServiceRole as SupabaseClient).rpc("partner_league_is_published", {
      p_tournament: WINTER_2027.id,
    }).abortSignal(AbortSignal.timeout(5000));
    if (error && error.code !== "PGRST202") throw error;
    return data === true;
  } catch (error) {
    console.error("Makkerliga offentliggørelse", error);
    return false;
  }
}
