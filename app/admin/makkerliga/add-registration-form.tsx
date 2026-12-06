"use client";

import { type FormEvent, useEffect, useState } from "react";
import Select from "react-select";
import { leagueDivisions, LEAGUE_DIVISIONS } from "@/lib/partnerLeague";
import { partnerContactPhone, type PartnerDivision } from "@/lib/partnerTournaments";

export type NewLeagueRegistration = {
  payerId: string;
  partnerId: string;
  division: PartnerDivision;
  contactPhone: string;
};

type PlayerOption = { value: string; label: string };
const inputClass = "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm";

export function AddRegistrationForm({ busy, onAdd, onClose }: {
  busy: boolean;
  onAdd: (entry: NewLeagueRegistration) => Promise<void>;
  onClose: () => void;
}) {
  const [players, setPlayers] = useState<PlayerOption[]>();
  const [payer, setPayer] = useState<PlayerOption | null>(null);
  const [partner, setPartner] = useState<PlayerOption | null>(null);
  const [division, setDivision] = useState<PartnerDivision | "">("");
  const [contactPhone, setContactPhone] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadPlayers() {
      try {
        const response = await fetch("/api/admin/player-names", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        const profiles: { id: string; visningsnavn: string | null }[] = data.players;
        setPlayers(profiles.flatMap(({ id, visningsnavn }) => {
          const label = visningsnavn?.trim();
          return label ? [{ value: id, label }] : [];
        }));
      } catch {
        if (!controller.signal.aborted) setError("Spillerlisten kunne ikke hentes. Luk formularen, og prøv igen.");
      }
    }
    void loadPlayers();
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !payer || !partner || !division) return;
    const phone = partnerContactPhone(contactPhone);
    if (!phone) {
      setError("Indtast et gyldigt telefonnummer med 8–15 cifre.");
      return;
    }
    setError("");
    try {
      await onAdd({ payerId: payer.value, partnerId: partner.value, division, contactPhone: phone });
    } catch (error) {
      setError((error as Error).message);
    }
  }

  const playerFields = [
    { id: "league-contact", label: "Kontaktperson", value: payer, other: partner, onChange: setPayer },
    { id: "league-partner", label: "Makker", value: partner, other: payer, onChange: setPartner },
  ];

  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-3 sm:grid-cols-2">
        {playerFields.map(({ id, label, value, other, onChange }) => (
          <div className="grid gap-1" key={id}>
            <label htmlFor={id} className="text-sm font-semibold">{label}</label>
            <Select inputId={id} instanceId={id} value={value} onChange={onChange}
              options={players?.filter(({ value }) => value !== other?.value)}
              isClearable isDisabled={busy || !players} placeholder={players ? "Søg efter spiller" : "Henter spillere …"}
              noOptionsMessage={() => "Ingen spillere matcher din søgning"}
              theme={(theme) => ({
                ...theme, borderRadius: 8,
                colors: {
                  ...theme.colors, primary: "var(--brand-strong)", primary25: "var(--surface)",
                  neutral0: "var(--surface-strong)", neutral20: "var(--border)", neutral50: "var(--muted)",
                  neutral80: "var(--foreground)",
                },
              })} />
          </div>
        ))}
        <label className="grid gap-1 text-sm font-semibold">
          Række
          <select className={inputClass} value={division} required disabled={busy}
            onChange={(event) => setDivision(event.target.value as PartnerDivision | "")}>
            <option value="">Vælg række</option>
            {leagueDivisions.map((value) => <option key={value} value={value}>{LEAGUE_DIVISIONS[value]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Kontaktpersonens telefonnummer
          <input className={inputClass} type="tel" value={contactPhone} required disabled={busy}
            onChange={(event) => setContactPhone(event.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="padel-primary-button disabled:opacity-50"
          disabled={busy || !payer || !partner || !division || !contactPhone.trim()}>Gem tilmelding</button>
        <button type="button" className="padel-secondary-button" disabled={busy} onClick={onClose}>Annullér</button>
      </div>
    </form>
  );
}
