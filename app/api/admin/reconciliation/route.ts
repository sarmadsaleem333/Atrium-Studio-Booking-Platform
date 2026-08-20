import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";
import { BookingStatus, PaymentKind } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (auth.role !== "PLATFORM_ADMIN") {
      return NextResponse.json({ error: "Unauthorized. Requires PLATFORM_ADMIN." }, { status: 403 });
    }

    // Find all successful charges
    const charges = await prisma.payment.findMany({
      where: {
        kind: PaymentKind.CHARGE,
        providerReference: { not: null }
      },
      include: {
        booking: true
      }
    });

    const discrepancies = [];
    let checkedCount = 0;
    let healthyCount = 0;

    for (const charge of charges) {
      checkedCount++;
      const booking = charge.booking;
      
      const validTerminalStates: BookingStatus[] = [
        BookingStatus.CONFIRMED, 
        BookingStatus.COMPLETED, 
        BookingStatus.CANCELLED, 
        BookingStatus.REFUNDED
      ];

      if (validTerminalStates.includes(booking.status)) {
        // Bookings that are Cancelled or Refunded should ideally have a matching refund, but technically 
        // a 0% refund cancellation is valid. Let's strictly check if the booking is in a valid post-payment state.
        
        // Wait, the requirement says: "verify it maps to exactly one CONFIRMED-or-later booking OR exactly one matching REFUND payment of the same amount."
        if (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED) {
           healthyCount++;
           continue;
        }

        // If it's cancelled/refunded, look for a matching refund of the same amount
        const refunds = await prisma.payment.findMany({
          where: {
            bookingId: booking.id,
            kind: PaymentKind.REFUND,
            amount: charge.amount, // "same amount"
            providerReference: { not: null } // must be successful
          }
        });

        if (refunds.length === 1) {
          healthyCount++;
        } else if (refunds.length > 1) {
          discrepancies.push({
            chargeId: charge.id,
            bookingId: booking.id,
            issue: "Multiple refunds found matching charge amount",
            refundCount: refunds.length
          });
        } else {
           // No matching full refund found. Maybe partial refund? But spec says "same amount". 
           // If they cancel with 50% refund, there's no REFUND of the SAME amount. 
           // We will flag it as discrepancy based on strict reading, but note that partial refunds would flag here.
           discrepancies.push({
            chargeId: charge.id,
            bookingId: booking.id,
            issue: `Booking is ${booking.status} but no exact matching full refund found. (Could be a partial refund).`
          });
        }
      } else {
        // Booking is HELD, PENDING_PAYMENT, EXPIRED, FAILED
        // A successful charge for these states is a discrepancy (orphaned charge)
        
        // Let's also check if an auto-refund fixed it (INV-4 edge case for EXPIRED).
        const refunds = await prisma.payment.findMany({
          where: { bookingId: booking.id, kind: PaymentKind.REFUND, amount: charge.amount, providerReference: { not: null } }
        });
        
        if (refunds.length === 1) {
           healthyCount++; // Auto-refund covered it
        } else {
          discrepancies.push({
            chargeId: charge.id,
            bookingId: booking.id,
            issue: `Orphaned successful charge for booking in non-terminal/unconfirmed state: ${booking.status}`
          });
        }
      }
    }

    return NextResponse.json({
      summary: {
        totalChargesChecked: checkedCount,
        healthyCharges: healthyCount,
        discrepanciesFound: discrepancies.length
      },
      discrepancies
    }, { status: 200 });

  } catch (error) {
    console.error("Reconciliation Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
