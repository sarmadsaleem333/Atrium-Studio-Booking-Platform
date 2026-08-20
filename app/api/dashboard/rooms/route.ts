import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (auth.role !== "VENUE_ADMIN" || !auth.venueId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { name, capacity, amenities } = await req.json();
    if (!name || !capacity) return NextResponse.json({ error: "name and capacity required" }, { status: 400 });

    const room = await prisma.room.create({
      data: { name, capacity: parseInt(capacity), amenities: amenities || [], venueId: auth.venueId },
    });

    return NextResponse.json(room, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
