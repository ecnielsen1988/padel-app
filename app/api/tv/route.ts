import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, TV_DATA_CACHE_HEADERS } from "@/lib/publicCache";
import { readTvLeague, readTvRankings } from "@/lib/tvDataServer";
import { readWeekProgram } from "@/lib/tvWeekProgramServer";

export const dynamic = "force-dynamic";

async function readSection<T>(name: string, read: () => Promise<T>) {
  try {
    return await read();
  } catch (error) {
    console.error(`TV: Kunne ikke hente ${name}`, error);
    return null;
  }
}

export async function GET() {
  const [program, rankings, league] = await Promise.all([
    readSection("ugeprogram", readWeekProgram),
    readSection("ranglister", readTvRankings),
    readSection("Makkerligaens stillinger", readTvLeague),
  ]);
  return NextResponse.json(
    { program, rankings, pools: league?.pools ?? null, matches: league?.matches ?? null, version: process.env.NEXT_PUBLIC_TV_VERSION },
    { headers: program && rankings && league ? TV_DATA_CACHE_HEADERS : NO_STORE_HEADERS },
  );
}
