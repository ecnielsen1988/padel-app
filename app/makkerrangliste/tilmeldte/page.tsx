import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PageHeader, PageShell } from "@/app/components/ui";
import { leagueDivisions, LEAGUE_DIVISIONS } from "@/lib/partnerLeague";
import { WINTER_2027, type PartnerDivision } from "@/lib/partnerTournaments";
import { supabaseServiceRole } from "@/lib/supabaseServiceRole";

export const metadata: Metadata = { title: "Tilmeldte par · Makkerliga" };

type RegisteredPair = {
  id: string;
  division: PartnerDivision;
  payer: { visningsnavn: string };
  partner: { visningsnavn: string };
};

async function registeredPairs() {
  const pageSize = 500;
  const pairs: RegisteredPair[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseServiceRole.from("partner_registrations")
      .select("id, division, payer:profiles!partner_registrations_payer_id_fkey(visningsnavn), partner:profiles!partner_registrations_partner_id_fkey(visningsnavn)")
      .eq("tournament_id", WINTER_2027.id).in("status", ["pending", "paid"])
      .order("id").range(offset, offset + pageSize - 1).abortSignal(AbortSignal.timeout(5000))
      .overrideTypes<RegisteredPair[], { merge: false }>();
    if (error) throw error;
    pairs.push(...data);
    if (data.length < pageSize) return pairs;
  }
}

export default async function RegisteredPairsPage() {
  await connection();
  let pairs: RegisteredPair[] | undefined;
  try {
    pairs = await registeredPairs();
  } catch (error) {
    console.error("Makkerliga tilmeldte par", error);
  }
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <Link href="/makkerrangliste" className="font-semibold text-[var(--brand-strong)]">← Makkerliga</Link>
        <PageHeader title="Tilmeldte par" description={WINTER_2027.name} />
        {pairs ? leagueDivisions.map((division) => {
          const entries = pairs.filter((pair) => pair.division === division);
          return (
            <section key={division} className="padel-surface space-y-2">
              <h2 className="text-xl font-bold">{LEAGUE_DIVISIONS[division]} <span className="text-sm font-normal text-[var(--muted)]">· {entries.length} par</span></h2>
              {entries.length ? (
                <ul className="divide-y divide-[var(--border)] sm:grid sm:grid-cols-2 sm:divide-y-0 sm:gap-x-6">
                  {entries.map((pair) => (
                    <li key={pair.id} className="py-2 sm:border-b sm:border-[var(--border)]">
                      {pair.payer.visningsnavn} &amp; {pair.partner.visningsnavn}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-[var(--muted)]">Ingen tilmeldte par endnu.</p>}
            </section>
          );
        }) : <p role="alert" className="padel-surface">De tilmeldte par kunne ikke hentes lige nu.</p>}
      </div>
    </PageShell>
  );
}
