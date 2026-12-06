import { getCachedRangliste } from "@/lib/cachedRangliste";
import { messagingAdmin, messagingReply as reply } from "@/lib/messagingAuth";
import { LEAGUE_DIVISIONS, MAX_POOL_TEAMS, type LeagueRegistration, type LeagueRoster } from "@/lib/partnerLeague";
import { partnerContactPhone, UUID_PATTERN, WINTER_2027 } from "@/lib/partnerTournaments";
import { supabaseServiceRole } from "@/lib/supabaseServiceRole";
import type { SupabaseClient } from "@supabase/supabase-js";

const db = supabaseServiceRole as SupabaseClient;

function failure(error: { code?: string; message?: string }) {
  if (error.code === "PGRST202") return reply({ error: "Makkerligaens databaseopsætning mangler." }, 503);
  if (error.code === "42501") return reply({ error: "Kun admin har adgang." }, 403);
  if (error.code === "22023") return reply({ error: error.message }, 400);
  if (error.code === "23505" || error.code === "40001") return reply({ error: error.message }, 409);
  console.error("Makkerliga administration", error);
  return reply({ error: "Makkerligaen kunne ikke indlæses eller gemmes." }, 500);
}

async function rankingPoints() {
  const ranking = await getCachedRangliste();
  return Object.fromEntries(ranking.filter(({ elo }) => Number.isFinite(elo))
    .map(({ visningsnavn, elo }) => [visningsnavn.trim(), elo]));
}

function rosterPoints() {
  return rankingPoints().catch((error) => {
    console.error("Makkerliga ranglistepoint", error);
    return {} as Record<string, number>;
  });
}

function withPoints(entry: Omit<LeagueRegistration, "points">, points: Record<string, number>): LeagueRegistration {
  const [first, second] = entry.names.map((name) => {
    const key = name?.trim();
    return key && Object.hasOwn(points, key) ? points[key] : undefined;
  });
  return { ...entry, points: first !== undefined && second !== undefined ? (first + second) / 2 : null };
}

function isVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 2147483647;
}

function isTeamId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isDivision(value: unknown) {
  return typeof value === "string" && Object.hasOwn(LEAGUE_DIVISIONS, value);
}

export async function GET() {
  try {
    const access = await messagingAdmin();
    if (access.response) return access.response;
    const [{ data, error }, points] = await Promise.all([
      db.rpc("partner_league_roster", {
        p_actor: access.user!.id, p_tournament: WINTER_2027.id,
      }),
      rosterPoints(),
    ]);
    if (error) return failure(error);
    if (!data) return failure({ message: "Tilmeldingerne mangler i svaret." });
    const roster = data as unknown as LeagueRoster;
    return reply({
      ...roster,
      draft: roster.draft ?? { version: 0, pools: [] },
      registrations: roster.registrations.map((entry) => withPoints(entry, points)),
    });
  } catch (error) {
    return failure(error as Error);
  }
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "Ugyldig anmodning." }, 415);
  try {
    const access = await messagingAdmin();
    if (access.response) return access.response;
    const body = await request.json().catch(() => null);
    if (body?.action === "add_registration") {
      const { payerId, partnerId, division } = body;
      if (!isTeamId(payerId) || !isTeamId(partnerId) || payerId.toLowerCase() === partnerId.toLowerCase() || !isDivision(division)) {
        return reply({ error: "Vælg to forskellige spillere og en række." }, 400);
      }
      const phone = partnerContactPhone(body.contactPhone);
      if (!phone) return reply({ error: "Indtast et gyldigt telefonnummer med 8–15 cifre." }, 400);
      const [{ data, error }, points] = await Promise.all([
        db.rpc("add_partner_league_registration", {
          p_actor: access.user!.id, p_tournament: WINTER_2027.id,
          p_payer: payerId, p_partner: partnerId, p_division: division, p_phone: phone,
        }),
        rosterPoints(),
      ]);
      if (error || !data) return failure(error ?? { message: "Tilmeldingen mangler i svaret." });
      return reply({ registration: withPoints(data as Omit<LeagueRegistration, "points">, points) }, 201);
    }
    if (body?.action === "confirm_payment" && typeof body.id === "string" && UUID_PATTERN.test(body.id)) {
      const { error } = await db.rpc("confirm_manual_partner_payment", {
        p_actor: access.user!.id, p_id: body.id, p_tournament: WINTER_2027.id,
      });
      return error ? failure(error) : reply({ ok: true });
    }
    if (body?.action === "cancel_registration" && typeof body.id === "string" && UUID_PATTERN.test(body.id)) {
      const { error } = await db.rpc("cancel_partner_league_registration", {
        p_actor: access.user!.id, p_id: body.id, p_tournament: WINTER_2027.id,
      });
      return error ? failure(error) : reply({ ok: true });
    }
    if (body?.action === "save_draft" && isVersion(body.version)) {
      const { pools, divisions } = body;
      if (!Array.isArray(pools) || !pools.every((pool) =>
        isDivision(pool?.division) && Array.isArray(pool.teams) &&
        pool.teams.length <= MAX_POOL_TEAMS && pool.teams.every(isTeamId)) ||
        !divisions || typeof divisions !== "object" || Array.isArray(divisions) ||
        !Object.entries(divisions).every(([id, division]) => isTeamId(id) && isDivision(division))) {
        return reply({ error: "Ugyldig kladde. Der må højst være seks par i hver pulje." }, 400);
      }
      const { data: version, error } = await db.rpc("save_partner_league_draft", {
        p_actor: access.user!.id, p_tournament: WINTER_2027.id, p_version: body.version,
        p_pools: pools, p_divisions: divisions,
      });
      return error ? failure(error) : reply({ version });
    }

    if (body?.action !== "publish" || !isVersion(body.version)) return reply({ error: "Ukendt handling." }, 400);
    const includePending = body.includePending === true;
    const { error } = await db.rpc("publish_partner_league_pools", {
      p_actor: access.user!.id, p_tournament: WINTER_2027.id, p_version: body.version, p_elo: await rankingPoints(),
      ...(includePending ? { p_include_pending: true } : {}),
    });
    if (includePending && error?.code === "PGRST202") {
      return reply({ error: "Kør databaseopdateringen til offentliggørelse med ubetalte par først." }, 503);
    }
    return error ? failure(error) : reply({ ok: true });
  } catch (error) {
    return failure(error as Error);
  }
}
