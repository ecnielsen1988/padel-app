"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { leagueDivisions, leaguePoolLabel, leagueStandings, LEAGUE_DIVISIONS, type LeagueFixture, type LeaguePool } from "@/lib/partnerLeague";
import { WINTER_2027 } from "@/lib/partnerTournaments";
import { matchCourtLabel, matchTimeLabel } from "@/lib/playerMatches";
import { LeaguePage, leagueAction, leaguePanel } from "../league-page";

const poolLabel = (pool: LeaguePool) => leaguePoolLabel(pool.division, pool.number);
const poolPath = (pool: LeaguePool) => `/makkerrangliste/puljer/${pool.id}`;
const resultLabel = (sets: NonNullable<LeagueFixture["sets"]>) => sets.map(({ a, b }) => `${a}–${b}`).join(", ");

export function PoolView({ home = false, poolId }: { home?: boolean; poolId?: string }) {
  const [data, setData] = useState<{ pools: LeaguePool[]; signedIn: boolean }>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const path = "/api/makkerrangliste/puljer" + (home ? "?view=mine" : "");
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setData(data);
      } catch {
        if (!controller.signal.aborted) setError("Puljerne kunne ikke hentes.");
      }
    }
    void load();
    return () => controller.abort();
  }, [home]);

  const pool = data?.pools.find((pool) => pool.id === poolId);
  const ownPools = data?.pools.filter((pool) => pool.own_team_id) ?? [];
  const title = pool ? poolLabel(pool) : home ? WINTER_2027.name : "Alle puljer";

  return (
    <LeaguePage title={title} backToStart={home} current={!home && !poolId ? "pools" : undefined}>
      {error && <p role="alert" className={leaguePanel}>{error}</p>}
      {!data && !error && <p role="status">Henter puljer …</p>}
      {data && home && (ownPools.length > 0 ? <OwnPools pools={ownPools} /> : <p className={leaguePanel}>
        {data.signedIn ? "Du har ingen pulje i denne sæson." : <Link href="/login?next=/makkerrangliste" className="font-semibold underline">
          Log ind for at se dine puljer.
        </Link>}
      </p>)}
      {data && poolId && (pool ? <PoolDetails pool={pool} /> : <p className={leaguePanel}>Puljen blev ikke fundet.</p>)}
      {data && !home && !poolId && (data.pools.length ? <PoolDirectory pools={data.pools} /> : <p className={leaguePanel}>Puljerne er endnu ikke offentliggjort.</p>)}
    </LeaguePage>
  );
}

function OwnPools({ pools }: { pools: LeaguePool[] }) {
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <h2 className="text-base font-bold">{pools.length === 1 ? "Din pulje" : "Dine puljer"}</h2>
      <BookingGuide />
    </div>
    {pools.map((pool) => <div key={pool.id} className={leaguePanel}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div>
          <h3 className="text-base font-bold">{poolLabel(pool)}</h3>
          <p className="text-[var(--muted)]">{pool.teams.find((team) => team.id === pool.own_team_id)?.names.join(" & ")}</p>
        </div>
        <Link href={poolPath(pool)} className={leagueAction}>Se pulje<span className="sr-only"> {poolLabel(pool)}</span></Link>
      </div>
      <Fixtures pool={pool} ownOnly />
    </div>)}
  </section>;
}

function PoolDirectory({ pools }: { pools: LeaguePool[] }) {
  return <section className="space-y-4" aria-label="Puljeoversigt">
    {leagueDivisions.map((division) => {
      const divisionPools = pools.filter((pool) => pool.division === division).sort((a, b) => a.number - b.number);
      if (!divisionPools.length) return null;
      return <div key={division} className="space-y-2">
        <h2 className="text-base font-bold">{LEAGUE_DIVISIONS[division]}</h2>
        <ul className="space-y-2">
          {divisionPools.map((pool) => <li key={pool.id}>
            <section className={`${leaguePanel} space-y-2`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{poolLabel(pool)}</h3>
                <Link href={poolPath(pool)} className="text-sm font-semibold underline">Se puljekampe<span className="sr-only"> i {poolLabel(pool)}</span></Link>
              </div>
              <Standings pool={pool} />
              <CompletedResults pool={pool} />
            </section>
          </li>)}
        </ul>
      </div>;
    })}
  </section>;
}

function BookingGuide() {
  return <Link href="/makkerrangliste/reglement#booking" className="inline-flex min-h-8 items-center font-semibold text-[var(--brand-strong)] underline">Sådan gør I</Link>;
}

function Standings({ pool }: { pool: LeaguePool }) {
  const columns = ["Nr.", "Par", "Spillet", "Point", "Sætforskel", "Partiforskel"];
  return <div className="overflow-x-auto" role="region" aria-label={`Rul i stillingen for ${poolLabel(pool)}`} tabIndex={0}>
    <table aria-label={`Stilling i ${poolLabel(pool)}`} className="w-full text-left text-sm">
      <thead className="border-b border-[var(--border)]">
        <tr>{columns.map((title) => <th key={title} scope="col" className={title === "Par" ? "w-[55%] min-w-68 py-1.5 pr-4" : "py-1.5 pr-2"}>{title}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-[var(--border)]">
        {leagueStandings(pool).map((team) => <tr key={team.id}>
          {[team.place, team.names.join(" & "), team.played, team.points, team.setDifference, team.gameDifference].map((value, index) =>
            <td key={index} className={`py-1.5 pr-2 ${index === 3 ? "font-bold" : ""}`}>{value}</td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function CompletedResults({ pool }: { pool: LeaguePool }) {
  const completed = pool.matches.filter((match) => match.sets?.length);
  if (!completed.length) return <p className="text-sm text-[var(--muted)]">Ingen resultater endnu.</p>;
  const names = new Map(pool.teams.map((team) => [team.id, team.names.join(" & ")]));
  return <ul aria-label="Kampresultater" className="space-y-1 border-t border-[var(--border)] pt-2 text-sm">
    {completed.map((match) => <li key={match.team_a + match.team_b} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <span>{names.get(match.team_a)} mod {names.get(match.team_b)}</span>
      <strong>{resultLabel(match.sets!)}</strong>
    </li>)}
  </ul>;
}

function PoolDetails({ pool }: { pool: LeaguePool }) {
  const contacts = pool.teams.filter((team) => team.id !== pool.own_team_id && team.contact_phone);
  return <>
    {pool.own_team_id && <section className={leaguePanel}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-base font-bold">Dine kampe</h2>
        <BookingGuide />
      </div>
      <Fixtures pool={pool} ownOnly />
    </section>}
    <section className={`${leaguePanel} space-y-2`}>
      <h2 className="text-base font-bold">Stilling</h2>
      <Standings pool={pool} />
    </section>
    {contacts.length > 0 && <section className={`${leaguePanel} space-y-2`}>
      <h2 className="text-base font-bold">Kontakt de andre par</h2>
      <ul className="space-y-2">{contacts.map((team) => <li key={team.id}>
        <p className="font-semibold">{team.names.join(" & ")}</p>
        <p className="text-sm">{team.names[0]} · <a className="underline" href={`tel:${team.contact_phone}`}>{team.contact_phone}</a></p>
      </li>)}</ul>
    </section>}
    <section className={`${leaguePanel} space-y-2`}>
      <h2 className="text-base font-bold">{pool.own_team_id ? "Øvrige puljekampe" : "Puljekampe"}</h2>
      <Fixtures pool={pool} />
    </section>
  </>;
}

function Fixtures({ pool, ownOnly = false }: { pool: LeaguePool; ownOnly?: boolean }) {
  const names = new Map(pool.teams.map((team) => [team.id, team.names.join(" & ")]));
  const matches = pool.matches.filter((match) => Boolean(match.id) === ownOnly);
  if (!matches.length) return <p className="text-sm text-[var(--muted)]">{pool.matches.length ? "Ingen øvrige kampe i puljen." : "Der er ingen kampe i puljen."}</p>;

  return <ul className="divide-y divide-[var(--border)]">
    {matches.map((match) => {
      const fixture = `${names.get(match.team_a)} mod ${names.get(match.team_b)}`;
      const opponent = names.get(match.team_a === pool.own_team_id ? match.team_b : match.team_a);
      const action = match.sets?.length || match.confirmed ? "Se kamp" : match.date ? "Se aftale" : "Planlæg";
      const sets = ownOnly && match.team_b === pool.own_team_id ? match.sets?.map(({ a, b }) => ({ a: b, b: a })) : match.sets;
      return <li key={match.team_a + match.team_b} className="flex items-center justify-between gap-x-2 py-2">
        <div className="min-w-0">
          <p className="font-semibold">{ownOnly ? `Mod ${opponent}` : fixture}</p>
          {(match.date || !ownOnly) && <p className="text-sm text-[var(--muted)]">
            {matchTimeLabel(match)}
            {match.location && match.court && ` · ${match.location} · ${matchCourtLabel(match.court)}`}
            {match.date && !sets?.length && (match.confirmed ? " · Bekræftet" : " · Afventer bekræftelse")}
          </p>}
          {sets?.length ? <p className="font-semibold">{resultLabel(sets)}</p> : null}
        </div>
        {match.id && <Link href={`/kampe/${match.id}`} className={`${leagueAction} shrink-0`}>{action}<span className="sr-only"> – {fixture}</span></Link>}
      </li>;
    })}
  </ul>;
}
