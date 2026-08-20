import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext();
    const { id } = await params;

    const booking = await prisma.booking.findFirst({
      where: { id, userId: auth.userId },
      include: {
        room: { include: { venue: true } },
        lineItems: { include: { equipmentUnit: { include: { equipmentType: true } } } },
        payments: true,
      },
    });

    if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(booking);
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
