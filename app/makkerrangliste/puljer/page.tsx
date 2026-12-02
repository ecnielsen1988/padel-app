import { notFound } from "next/navigation";
import { leaguePoolsPublished } from "@/lib/partnerLeagueServer";
import { PoolView } from "./pool-view";

export default async function LeaguePoolsPage() {
  if (!await leaguePoolsPublished()) notFound();
  return <PoolView />;
}
