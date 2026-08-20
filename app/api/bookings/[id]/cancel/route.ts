import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";
import { bookingStateMachine } from "@/lib/services/booking-state-machine";
import { BookingStatus } from "@prisma/client";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext();
    const { id: bookingId } = await params;

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { payments: true }
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // Tenant isolation
    if (auth.role === "CUSTOMER" && booking.userId !== auth.userId) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
    if (auth.role === "VENUE_ADMIN" && booking.venueId !== auth.venueId) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // Must be CONFIRMED
    if (booking.status !== BookingStatus.CONFIRMED) {
      return NextResponse.json({ error: `Cannot cancel a booking in state ${booking.status}` }, { status: 400 });
    }

    // Calculate refund based on snapshot
    const snapshot = booking.refundPolicySnapshot as any;

    const now = new Date();
    const start = new Date(booking.startTime);
    const hoursToStart = (start.getTime() - now.getTime()) / (1000 * 60 * 60);

    // Default 100% refund if no policy snapshot
    let refundPercent = 100;
    if (snapshot?.tiers) {
      const sortedTiers = [...snapshot.tiers].sort((a: any, b: any) => b.thresholdHours - a.thresholdHours);
      const applicableTier = sortedTiers.find((t: any) => hoursToStart >= t.thresholdHours) || sortedTiers[sortedTiers.length - 1];
      refundPercent = applicableTier?.roomRefundPercent ?? 0;
    }

    const chargePayment = booking.payments.find((p) => p.kind === "CHARGE" && p.providerReference);
    const refundAmount = chargePayment ? Math.floor(chargePayment.amount * refundPercent / 100) : 0;

    // 1. Transition to CANCELLED (CAS guard — second concurrent call will get 409)
    await bookingStateMachine.cancel(bookingId, BookingStatus.CONFIRMED, "User requested cancellation", auth.userId);

    if (refundAmount > 0 && chargePayment) {
      // 2. Idempotent refund — deterministic key means double-click is a no-op
      const idempotencyKey = `cancel-${bookingId}`;

      // Upsert the payment row first so duplicate calls share the row
      const refundRow = await prisma.payment.upsert({
        where: {
          bookingId_idempotencyKey: {
            bookingId,
            idempotencyKey,
          },
        },
        update: {},
        create: {
          bookingId,
          kind: "REFUND",
          amount: refundAmount,
          currency: chargePayment.currency,
          idempotencyKey,
        },
      });

      try {
        const PAYGATE_URL = process.env.PAYGATE_URL || "http://localhost:4000";
        const res = await fetch(`${PAYGATE_URL}/refunds`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({ charge_id: chargePayment.providerReference, amount: refundAmount, currency: chargePayment.currency })
        });

        if (res.ok) {
          const data = await res.json();
          await prisma.payment.update({
            where: { id: refundRow.id },
            data: { providerReference: data.id }
          });
        }
      } catch (refundErr) {
        console.error("Refund call failed, booking stays CANCELLED:", refundErr);
      }
    }

    // 3. Transition to REFUNDED
    try {
      await bookingStateMachine.refund(bookingId, BookingStatus.CANCELLED, `Refund processed: ${refundAmount} cents`);
    } catch {
      // May already be REFUNDED from a concurrent call that won — that's fine
    }

    return NextResponse.json({ success: true, refundAmount }, { status: 200 });

  } catch (error: any) {
    if (error.name === "StateTransitionError") {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("Cancel API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
