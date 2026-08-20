import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

export async function GET() {
  try {
    const auth = await getAuthContext();
    if (auth.role !== "PLATFORM_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const venues = await prisma.venue.findMany({
      include: { _count: { select: { rooms: true, bookings: true } } },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ venues });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
