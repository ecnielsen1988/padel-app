import Link from "next/link";

const links = [
  ["pools", "/makkerrangliste/puljer", "Alle puljer"],
  ["calendar", "/makkerrangliste/kalender", "Kampkalender"],
  ["rules", "/makkerrangliste/reglement", "Reglement"],
] as const;

export function LeagueNavigation({ current }: { current?: "pools" | "calendar" }) {
  return <nav aria-label="Makkerliga" className="flex flex-wrap gap-x-1 gap-y-1">
    {links.map(([key, href, label]) => (
      <Link key={key} href={href} aria-current={current === key ? "page" : undefined}
        className={`inline-flex min-h-9 items-center rounded-lg px-2.5 text-sm font-semibold hover:bg-[var(--surface-strong)] ${current === key
          ? "bg-[var(--surface-strong)] text-[var(--brand-strong)]"
          : "text-[var(--foreground)]"}`}>{label}</Link>
    ))}
  </nav>;
}
