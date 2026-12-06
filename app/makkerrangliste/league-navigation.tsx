import Link from "next/link";

const links = [
  ["pools", "/makkerrangliste/puljer", "Alle puljer"],
  ["calendar", "/makkerrangliste/kalender", "Kampkalender"],
  ["rules", "/makkerrangliste/reglement", "Reglement"],
] as const;

export function LeagueNavigation({ current }: { current?: "pools" | "calendar" | "rules" }) {
  return <nav aria-label="Makkerliga" className="flex flex-wrap gap-2">
    {links.map(([key, href, label]) => (
      <Link key={key} href={href} aria-current={current === key ? "page" : undefined}
        className={current === key ? "padel-primary-button inline-flex" : "padel-secondary-button inline-flex"}>{label}</Link>
    ))}
  </nav>;
}
