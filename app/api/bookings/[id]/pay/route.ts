import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";
import { submitPayment } from "@/lib/services/payment";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext();
    const { id: bookingId } = await params;

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
    });

    if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (booking.userId !== auth.userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Transition HELD -> PENDING_PAYMENT, then call paygate
    const duration = (new Date(booking.endTime).getTime() - new Date(booking.startTime).getTime()) / 3600000;
    const amount = Math.round(duration * 7500); // $75/hr in cents

    await submitPayment(bookingId, amount, "USD");

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Payment error:", error);
    return NextResponse.json({ error: error.message || "Failed to process payment" }, { status: 500 });
  }
}
