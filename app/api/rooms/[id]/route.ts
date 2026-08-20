import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const room = await prisma.room.findUnique({
      where: { id },
      include: { venue: true },
    });

    if (!room) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Get equipment types for this venue
    const equipment = await prisma.equipmentType.findMany({
      where: { venueId: room.venueId },
      include: { _count: { select: { units: true } } },
    });

    return NextResponse.json({ room, equipment });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
