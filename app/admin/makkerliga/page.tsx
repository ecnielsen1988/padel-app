"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader, PageShell, StatusPill } from "@/app/components/ui";
import {
  leagueDivisions, leaguePoolLabel, LEAGUE_DIVISIONS, MAX_POOL_TEAMS,
  type LeagueDraftPool, type LeagueRegistration, type LeagueRoster,
} from "@/lib/partnerLeague";
import { copenhagenDate, WINTER_2027, type PartnerDivision } from "@/lib/partnerTournaments";
import { AddRegistrationForm, type NewLeagueRegistration } from "./add-registration-form";

const endpoint = "/api/admin/makkerliga";
const labels = { paid: "Betalt", pending: "Afventer betaling", cancelled: "Annulleret" };
const numberFormat = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 1 });
const selectClass = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm sm:w-auto";

function compareElo(a: LeagueRegistration, b: LeagueRegistration) {
  return ((b.points ?? -Infinity) - (a.points ?? -Infinity)) || a.id.localeCompare(b.id);
}

async function loadRoster(): Promise<LeagueRoster> {
  const response = await fetch(endpoint, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function postAction(body: object, keepalive = false) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export default function MakkerligaAdminPage() {
  const [roster, setRoster] = useState<LeagueRoster>();
  const [pools, setPools] = useState<LeagueDraftPool[]>([]);
  const [divisions, setDivisions] = useState<Record<string, PartnerDivision>>({});
  const [size, setSize] = useState(MAX_POOL_TEAMS);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addingRegistration, setAddingRegistration] = useState(false);
  const [includePending, setIncludePending] = useState(false);

  useEffect(() => {
    void loadRoster().then((data) => {
      setRoster(data);
      setPools(data.draft.pools);
    }).catch((error: Error) => setError(error.message));
  }, []);

  useEffect(() => {
    if (!dirty) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  const entries = (roster?.registrations ?? []).map((entry) => ({
    ...entry, division: divisions[entry.id] ?? entry.division,
  }));
  const active = entries.filter((entry) => entry.status !== "cancelled");
  const byId = new Map(active.map((entry) => [entry.id, entry]));
  const poolCards = pools.map((pool, index) => ({
    ...pool,
    label: leaguePoolLabel(pool.division, pools.slice(0, index + 1).filter((other) => other.division === pool.division).length),
    entries: pool.teams.flatMap((id) => {
      const entry = byId.get(id);
      return entry ? [entry] : [];
    }).sort(compareElo),
  }));
  const placed = new Set(poolCards.flatMap((pool) => pool.entries.map((entry) => entry.id)));
  const paid = active.filter((entry) => entry.status === "paid");
  const pending = active.filter((entry) => entry.status === "pending");
  const unplacedPaid = paid.filter((entry) => !placed.has(entry.id)).length;
  const placedPending = pending.filter((entry) => placed.has(entry.id)).length;
  const missingPoints = active.filter((entry) => entry.points === null &&
    (entry.status === "paid" || (includePending && placed.has(entry.id)))).length;
  const deadlinePassed = Boolean(roster?.closes_on && roster.closes_on < copenhagenDate());
  const canEdit = Boolean(roster?.closes_on && !roster.pools_published);
  const hasEligibleTeams = paid.length > 0 || (includePending && placedPending > 0);
  const canPublish = canEdit && deadlinePassed && hasEligibleTeams && !unplacedPaid &&
    (!placedPending || includePending) && !missingPoints && !dirty;

  async function saveDraft(nextPools: LeagueDraftPool[], nextDivisions = divisions) {
    if (!roster || busy) return;
    const draft = nextPools.map((pool) => ({ ...pool, teams: pool.teams.filter((id) => byId.has(id)) }));
    setPools(draft);
    setDivisions(nextDivisions);
    setDirty(true);
    setSaving(true);
    setBusy(true);
    setSaveError("");
    setError("");
    try {
      const { version } = await postAction({
        action: "save_draft", version: roster.draft.version, pools: draft, divisions: nextDivisions,
      }, true);
      setRoster({
        ...roster,
        registrations: roster.registrations.map((entry) => ({
          ...entry, division: nextDivisions[entry.id] ?? entry.division,
        })),
        draft: { version, pools: draft },
      });
      setDivisions({});
      setDirty(false);
    } catch (error) {
      setSaveError((error as Error).message);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  async function addRegistration(entry: NewLeagueRegistration) {
    if (!roster || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { registration }: { registration: LeagueRegistration } = await postAction({ action: "add_registration", ...entry });
      setRoster({ ...roster, registrations: [...roster.registrations, registration] });
      setAddingRegistration(false);
      setNotice(`${registration.names.join(" & ")} er tilmeldt og afventer betaling.`);
    } finally {
      setBusy(false);
    }
  }

  async function mutate(action: "publish" | "confirm_payment" | "cancel_registration", id?: string) {
    if (!roster || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postAction({ action, id, version: roster.draft.version, includePending: action === "publish" && includePending });
      if (action === "publish") {
        setRoster({ ...roster, pools_published: true });
        setNotice("Puljerne er offentliggjort.");
      } else {
        const status = action === "confirm_payment" ? "paid" : "cancelled";
        setRoster({ ...roster, registrations: roster.registrations.map((entry) => entry.id === id ? { ...entry, status } : entry) });
        if (action === "cancel_registration") {
          setDivisions((current) => Object.fromEntries(Object.entries(current).filter(([team]) => team !== id)));
        }
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function moveTeam(entry: LeagueRegistration, destination: string) {
    const target = destination.startsWith("pool-") ? Number(destination.slice(5)) : -1;
    const division = target >= 0 ? pools[target].division : destination as PartnerDivision;
    if (target >= 0 && poolCards[target].entries.length >= MAX_POOL_TEAMS) return;
    const nextPools = poolCards.map((pool, index) => {
      const teams = pool.entries.map(({ id }) => id).filter((id) => id !== entry.id);
      if (index === target) teams.push(entry.id);
      return { division: pool.division, teams };
    });
    const nextDivisions = { ...divisions };
    const original = roster?.registrations.find(({ id }) => id === entry.id);
    if (original?.division === division) delete nextDivisions[entry.id];
    else nextDivisions[entry.id] = division;
    void saveDraft(nextPools, nextDivisions);
  }

  function suggestPools() {
    if (placed.size && !window.confirm("Erstat den nuværende fordeling med et forslag efter gennemsnitlig Elo?")) return;
    void saveDraft(leagueDivisions.flatMap((division) => {
      const teams = active.filter((entry) => entry.division === division).sort(compareElo);
      if (!teams.length) return [];
      const count = Math.ceil(teams.length / size);
      const base = Math.floor(teams.length / count);
      const extra = teams.length % count;
      let start = 0;
      return Array.from({ length: count }, (_, index) => {
        const end = start + base + Number(index < extra);
        const pool = { division, teams: teams.slice(start, end).map(({ id }) => id) };
        start = end;
        return pool;
      });
    }));
  }

  function renderTeam(entry: LeagueRegistration, poolIndex?: number) {
    const names = entry.names.join(" & ");
    return (
      <li key={entry.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="font-semibold">{names}</span>
          <span className="text-sm font-semibold tabular-nums">{entry.points === null ? "Elo mangler" : `${numberFormat.format(entry.points)} Elo i snit`}</span>
        </div>
        {entry.contact_phone && <p className="text-sm text-[var(--muted)]">{entry.names[0]} · <a href={`tel:${entry.contact_phone}`} className="underline">{entry.contact_phone}</a></p>}
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={entry.status === "paid" ? "success" : entry.status === "pending" ? "warning" : "neutral"}>
            {labels[entry.status]}
          </StatusPill>
          {entry.status === "pending" && <button type="button" disabled={busy} className="padel-secondary-button text-sm" onClick={() => void mutate("confirm_payment", entry.id)}>Markér betaling modtaget</button>}
          {canEdit && entry.status !== "cancelled" && <>
            <select className={selectClass} value={poolIndex === undefined ? entry.division : `pool-${poolIndex}`}
              aria-label={`Flyt ${names} til række eller pulje`} disabled={busy} onChange={(event) => moveTeam(entry, event.target.value)}>
              {leagueDivisions.map((division) => (
                <optgroup key={division} label={LEAGUE_DIVISIONS[division]}>
                  <option value={division}>{LEAGUE_DIVISIONS[division]} · Uden pulje</option>
                  {poolCards.map((pool, index) => pool.division === division && (
                    <option key={index} value={`pool-${index}`} disabled={index !== poolIndex && pool.entries.length >= MAX_POOL_TEAMS}>
                      {pool.label} ({pool.entries.length}/{MAX_POOL_TEAMS})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" disabled={busy} className="text-sm font-semibold underline" onClick={() => {
              const refund = entry.status === "paid" ? " Håndtér en eventuel tilbagebetaling manuelt." : "";
              if (window.confirm(`Fjern ${names} fra Makkerligaen?${refund}`)) void mutate("cancel_registration", entry.id);
            }}>Fjern par</button>
          </>}
        </div>
      </li>
    );
  }

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <Link href="/admin" className="font-semibold text-[var(--brand-strong)]">← Admin</Link>
        <PageHeader title="Makkerliga admin" description={WINTER_2027.name} />
        {error && <p role="alert" className="padel-surface">{error}</p>}
        {!roster && !error && <p role="status">Henter tilmeldinger …</p>}
        {roster && <>
          {canEdit && <div className="sticky top-2 z-10 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-strong)] px-3 py-2 text-sm shadow-sm">
            <p role={saveError ? "alert" : "status"}>
              {saving ? "Gemmer automatisk …" : saveError ? `Kladden kunne ikke gemmes. ${saveError}` : "Alle puljeændringer er gemt"}
            </p>
            {saveError && <button type="button" className="padel-secondary-button" disabled={busy}
              onClick={() => void saveDraft(pools)}>Prøv at gemme igen</button>}
          </div>}
          <section className="padel-surface space-y-3">
            <h2 className="text-xl font-bold">{roster.pools_published ? "Offentliggjorte puljer" : "Puljekladde"}</h2>
            <p>{active.length} tilmeldte par · {paid.length} betalt · {pending.length} afventer betaling</p>
            {roster.pools_published && <Link href="/makkerrangliste/puljer" className="padel-secondary-button inline-flex">Se offentliggjorte puljer</Link>}
            {notice && <p role="status">{notice}</p>}
            {canEdit && <>
              <p className="text-sm text-[var(--muted)]">Brug menuen ved parret til at skifte række eller pulje. Puljerne viser parrene med højeste Elo i snit først.</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Højst par pr. pulje i forslaget
                  <select className={selectClass} value={size} disabled={busy} onChange={(event) => setSize(Number(event.target.value))}>
                    {[4, 5, MAX_POOL_TEAMS].map((limit) => <option key={limit}>{limit}</option>)}
                  </select>
                </label>
                <button type="button" className="padel-secondary-button disabled:opacity-50" disabled={busy || !active.length} onClick={suggestPools}>Foreslå puljer efter gennemsnitlig Elo</button>
              </div>
              <div className="space-y-3 border-t border-[var(--border)] pt-3">
                {placedPending > 0 && <label className="flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" className="mt-1 accent-[var(--brand-strong)]" checked={includePending} disabled={busy}
                    onChange={(event) => setIncludePending(event.target.checked)} />
                  Medtag {placedPending} par, der afventer betaling
                </label>}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="padel-primary-button disabled:opacity-50" disabled={busy || !canPublish} onClick={() => {
                    const message = includePending && placedPending
                      ? `Offentliggør puljerne og opret kampene, inklusive ${placedPending} par med udestående betaling?`
                      : "Offentliggør de gemte puljer og opret kampene?";
                    if (window.confirm(message)) void mutate("publish");
                  }}>Offentliggør puljer</button>
                  {busy && !saving && <span role="status" className="text-sm">Opdaterer …</span>}
                </div>
              </div>
              <p className="text-sm text-[var(--muted)]">
                {!deadlinePassed && <>Puljerne kan offentliggøres efter tilmeldingsfristen. </>}
                {unplacedPaid} betalte par uden pulje · {placedPending} par i puljer afventer betaling
                {missingPoints > 0 && ` · ${missingPoints} par mangler Elo`}
              </p>
            </>}
          </section>
          {canEdit && <section className="padel-surface space-y-3">
            {addingRegistration ? <>
              <h2 className="text-xl font-bold">Tilføj par manuelt</h2>
              <AddRegistrationForm busy={busy} onAdd={addRegistration} onClose={() => setAddingRegistration(false)} />
            </> : <button type="button" className="padel-secondary-button" disabled={busy}
              onClick={() => setAddingRegistration(true)}>Tilføj par manuelt</button>}
          </section>}
          {leagueDivisions.map((division) => {
            const unplaced = active.filter((entry) => entry.division === division && (!canEdit || !placed.has(entry.id)));
            const cards = poolCards.map((pool, index) => ({ ...pool, index })).filter((pool) => pool.division === division);
            return (
              <section key={division} className="padel-surface space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-bold">{LEAGUE_DIVISIONS[division]} <span className="text-sm font-normal text-[var(--muted)]">· {active.filter((entry) => entry.division === division).length} par</span></h2>
                  {canEdit && <button type="button" className="padel-secondary-button" disabled={busy} onClick={() => void saveDraft([...pools, { division, teams: [] }])}>Tilføj {leaguePoolLabel(division, cards.length + 1)}</button>}
                </div>
                {canEdit && cards.length > 0 && <div className="grid gap-3 lg:grid-cols-2">
                  {cards.map(({ index, label, entries }) => (
                    <div className="rounded-xl border border-[var(--border)] p-3" key={label}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold">{label} <span className="text-sm font-normal text-[var(--muted)]">· {entries.length}/{MAX_POOL_TEAMS} par</span></h3>
                        {!entries.length && <button type="button" disabled={busy} className="text-sm font-semibold underline" onClick={() => void saveDraft(pools.filter((_, position) => position !== index))}>Fjern tom pulje</button>}
                      </div>
                      <ul className="divide-y divide-[var(--border)]">{entries.map((entry) => renderTeam(entry, index))}</ul>
                    </div>
                  ))}
                </div>}
                {canEdit && <h3 className="font-semibold">Uden pulje · {unplaced.length} par</h3>}
                {unplaced.length > 0 && <ul className="divide-y divide-[var(--border)]">{unplaced.map((entry) => renderTeam(entry))}</ul>}
              </section>
            );
          })}
          {entries.some((entry) => entry.status === "cancelled") && <section className="padel-surface">
            <h2 className="text-xl font-bold">Annullerede par</h2>
            <ul className="divide-y divide-[var(--border)]">{entries.filter((entry) => entry.status === "cancelled").map((entry) => renderTeam(entry))}</ul>
          </section>}
        </>}
      </div>
    </PageShell>
  );
}
