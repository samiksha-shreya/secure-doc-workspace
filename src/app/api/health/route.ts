import { NextResponse } from "next/server";
import { publicRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

export const GET = publicRoute(async ({ db }) => {
  try {
    await db.db?.admin().ping();
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
}, "health:read");
