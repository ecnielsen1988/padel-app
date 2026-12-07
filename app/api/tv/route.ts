import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, TV_DATA_CACHE_HEADERS } from "@/lib/publicCache";
import { readTvLeaguePools, readTvRankings } from "@/lib/tvDataServer";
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
  const [program, rankings, pools] = await Promise.all([
    readSection("ugeprogram", readWeekProgram),
    readSection("ranglister", readTvRankings),
    readSection("Makkerligaens stillinger", readTvLeaguePools),
  ]);
  return NextResponse.json(
    { program, rankings, pools, version: process.env.NEXT_PUBLIC_TV_VERSION },
    { headers: program && rankings && pools ? TV_DATA_CACHE_HEADERS : NO_STORE_HEADERS },
  );
}
