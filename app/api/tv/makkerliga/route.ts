import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, TV_DATA_CACHE_HEADERS } from "@/lib/publicCache";
import { readTvLeague } from "@/lib/tvDataServer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const league = await readTvLeague();
    return NextResponse.json(league, { headers: TV_DATA_CACHE_HEADERS });
  } catch (error) {
    console.error("TV Makkerliga", error);
    return NextResponse.json({ error: "Kunne ikke hente Makkerligaens stillinger." }, { status: 503, headers: NO_STORE_HEADERS });
  }
}
