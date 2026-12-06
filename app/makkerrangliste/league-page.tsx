import Link from "next/link";
import type { ReactNode } from "react";
import { PageShell } from "@/app/components/ui";
import { LeagueNavigation } from "./league-navigation";

export const leaguePanel = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4";
export const leagueAction = "inline-flex min-h-9 items-center rounded-lg border border-[var(--border)] px-3 text-sm font-semibold hover:bg-[var(--surface-strong)]";

export function LeaguePage({ title, backToStart = false, current, showNavigation = true, children }: {
  title: string;
  backToStart?: boolean;
  current?: "pools" | "calendar";
  showNavigation?: boolean;
  children: ReactNode;
}) {
  return <PageShell>
    <div className="mx-auto w-full max-w-3xl space-y-4 text-sm">
      <header className="space-y-2 border-b border-[var(--border)] pb-3">
        <Link href={backToStart ? "/startside" : "/makkerrangliste"} className="inline-flex min-h-8 items-center font-semibold text-[var(--brand-strong)]">
          ← {backToStart ? "Til forsiden" : "Makkerliga"}
        </Link>
        <h1 className="text-2xl font-bold leading-tight tracking-tight">{title}</h1>
        {showNavigation && <LeagueNavigation current={current} />}
      </header>
      {children}
    </div>
  </PageShell>;
}
