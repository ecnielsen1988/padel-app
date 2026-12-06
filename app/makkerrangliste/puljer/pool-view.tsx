"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader, PageShell, StatusPill } from "@/app/components/ui";
import { leagueDivisions, leaguePoolLabel, leagueStandings, LEAGUE_DIVISIONS, type LeagueFixture, type LeaguePool } from "@/lib/partnerLeague";
import { WINTER_2027 } from "@/lib/partnerTournaments";
import { matchCourtLabel, matchTimeLabel } from "@/lib/playerMatches";
import { LeagueNavigation } from "../league-navigation";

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
        const response = await fetch("/api/makkerrangliste/puljer", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setData(data);
      } catch {
        if (!controller.signal.aborted) setError("Puljerne kunne ikke hentes.");
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  const pool = data?.pools.find((pool) => pool.id === poolId);
  const ownPools = data?.pools.filter((pool) => pool.own_team_id) ?? [];
  const title = pool ? poolLabel(pool) : home ? WINTER_2027.name : "Makkerligaens puljer";
  const back = home ? "/startside" : "/makkerrangliste";

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <Link href={back} className="font-semibold text-[var(--brand-strong)]">
          ← {home ? "Til forsiden" : "Makkerliga"}
        </Link>
        <PageHeader title={title} description={home ? undefined : WINTER_2027.name} />
        <LeagueNavigation current={!home && !poolId ? "pools" : undefined} />
        {error && <p role="alert" className="padel-surface">{error}</p>}
        {!data && !error && <p role="status">Henter puljer …</p>}
        {data && poolId && (pool ? <PoolDetails pool={pool} /> : <p className="padel-surface">Puljen blev ikke fundet.</p>)}
        {data && !poolId && <>
          {home && ownPools.length > 0 && <section className="padel-surface space-y-4">
            <h2 className="text-xl font-bold">{ownPools.length === 1 ? "Din pulje" : "Dine puljer"}</h2>
            <BookingInstructions />
            {ownPools.map((pool) => <div key={pool.id} className="rounded-xl border border-[var(--border)] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold">{poolLabel(pool)}</h3>
                <Link href={poolPath(pool)} className="padel-secondary-button inline-flex">Se stilling og kontaktinfo<span className="sr-only"> i {poolLabel(pool)}</span></Link>
              </div>
              <Fixtures pool={pool} ownOnly />
            </div>)}
          </section>}
          {home && !data.signedIn && <p className="padel-surface">
            Deltager du i Makkerligaen? <Link href="/login?next=/makkerrangliste" className="font-semibold underline">Log ind for at se dine kampe og kontaktinfo i din pulje.</Link>
          </p>}
          {data.pools.length ? <PoolDirectory pools={data.pools} home={home} /> : <p className="padel-surface">Puljerne er endnu ikke offentliggjort.</p>}
        </>}
      </div>
    </PageShell>
  );
}

function PoolDirectory({ pools, home }: { pools: LeaguePool[]; home: boolean }) {
  return <section className="space-y-5" aria-label="Puljeoversigt">
    {home && <h2 className="text-xl font-bold">Alle puljer</h2>}
    {leagueDivisions.map((division) => {
      const divisionPools = pools.filter((pool) => pool.division === division).sort((a, b) => a.number - b.number);
      if (!divisionPools.length) return null;
      const Heading = home ? "h3" : "h2";
      const PoolHeading = home ? "h4" : "h3";
      return <div key={division} className="space-y-3">
        <Heading className="text-xl font-bold">{LEAGUE_DIVISIONS[division]}</Heading>
        <ul className="space-y-3">
          {divisionPools.map((pool) => <li key={pool.id}>
            <section className="padel-surface space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PoolHeading className="text-lg font-bold">{poolLabel(pool)}</PoolHeading>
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

function BookingInstructions() {
  return <p className="text-sm text-[var(--muted)]">Aftal kampene med modstanderparret, og registrér bookingen i appen.{" "}
    <Link href="/makkerrangliste/reglement#booking" className="font-semibold underline">Sådan gør I</Link>
  </p>;
}

function Standings({ pool }: { pool: LeaguePool }) {
  return <div className="overflow-x-auto">
    <table aria-label={`Stilling i ${poolLabel(pool)}`} className="w-full text-left text-sm">
      <thead className="border-b border-[var(--border)]">
        <tr>{["Nr.", "Par", "Spillet", "Point", "Sætforskel", "Partiforskel"].map((title) => <th key={title} scope="col" className="py-2 pr-3">{title}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-[var(--border)]">
        {leagueStandings(pool).map((team) => <tr key={team.id}>
          {[team.place, team.names.join(" & "), team.played, team.points, team.setDifference, team.gameDifference].map((value, index) =>
            <td key={index} className={`py-2 pr-3 ${index === 3 ? "font-bold" : ""}`}>{value}</td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function CompletedResults({ pool }: { pool: LeaguePool }) {
  const completed = pool.matches.filter((match) => match.sets?.length);
  if (!completed.length) return <p className="text-sm text-[var(--muted)]">Ingen resultater endnu.</p>;
  const names = new Map(pool.teams.map((team) => [team.id, team.names.join(" & ")]));
  return <ul aria-label="Kampresultater" className="space-y-2 border-t border-[var(--border)] pt-3 text-sm">
    {completed.map((match) => <li key={match.team_a + match.team_b} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <span>{names.get(match.team_a)} mod {names.get(match.team_b)}</span>
      <strong>{resultLabel(match.sets!)}</strong>
    </li>)}
  </ul>;
}

function PoolDetails({ pool }: { pool: LeaguePool }) {
  const contacts = pool.teams.filter((team) => team.id !== pool.own_team_id && team.contact_phone);
  return <>
    {pool.own_team_id && <section className="padel-surface space-y-3">
      <h2 className="text-xl font-bold">Dine kampe</h2>
      <BookingInstructions />
      <Fixtures pool={pool} ownOnly />
    </section>}
    <section className="padel-surface space-y-3">
      <h2 className="text-xl font-bold">Stilling</h2>
      <Standings pool={pool} />
    </section>
    {contacts.length > 0 && <section className="padel-surface space-y-3">
      <h2 className="text-xl font-bold">Kontakt de andre par</h2>
      <ul className="space-y-3">{contacts.map((team) => <li key={team.id}>
        <p className="font-semibold">{team.names.join(" & ")}</p>
        <p className="text-sm">{team.names[0]} · <a className="underline" href={`tel:${team.contact_phone}`}>{team.contact_phone}</a></p>
      </li>)}</ul>
    </section>}
    <section className="padel-surface space-y-3">
      <h2 className="text-xl font-bold">{pool.own_team_id ? "Øvrige puljekampe" : "Puljekampe"}</h2>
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
      const action = match.sets?.length || match.confirmed ? "Se kamp" : match.date ? "Se og bekræft aftale" : "Planlæg kamp";
      return <li key={match.team_a + match.team_b} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="space-y-1">
          <p className="font-semibold">{fixture}</p>
          <p className="text-sm text-[var(--muted)]">
            {matchTimeLabel(match)}
            {match.location && match.court && ` · ${match.location} · ${matchCourtLabel(match.court)}`}
          </p>
          {match.sets?.length ? <p className="text-sm font-semibold">{resultLabel(match.sets)}</p>
            : match.date && <StatusPill tone={match.confirmed ? "success" : "warning"}>{match.confirmed ? "Bekræftet" : "Afventer bekræftelse"}</StatusPill>}
        </div>
        {match.id && <Link href={`/kampe/${match.id}`} className="padel-secondary-button inline-flex">{action}<span className="sr-only"> – {fixture}</span></Link>}
      </li>;
    })}
  </ul>;
}
