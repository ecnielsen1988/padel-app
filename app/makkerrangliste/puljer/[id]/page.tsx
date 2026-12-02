import { notFound } from "next/navigation";
import { leaguePoolsPublished } from "@/lib/partnerLeagueServer";
import { isMatchId } from "@/lib/playerMatches";
import { PoolView } from "../pool-view";

export default async function LeaguePoolPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMatchId(id) || !await leaguePoolsPublished()) notFound();
  return <PoolView poolId={id} />;
}
