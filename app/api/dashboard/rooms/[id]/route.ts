import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext();
    if (auth.role !== "VENUE_ADMIN" || !auth.venueId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    // Confirm room belongs to venue
    const room = await prisma.room.findFirst({ where: { id, venueId: auth.venueId } });
    if (!room) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.room.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
