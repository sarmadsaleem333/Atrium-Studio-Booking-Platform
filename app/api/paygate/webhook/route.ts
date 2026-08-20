import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { bookingStateMachine } from "@/lib/services/booking-state-machine";
import { issueRefund } from "@/lib/services/payment";
import { BookingStatus } from "@prisma/client";

const SECRET = process.env.PAYGATE_SECRET || 'test-secret';

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paygate-signature");
    const deliveryId = req.headers.get("x-paygate-delivery");

    if (!signature || !deliveryId) {
      return NextResponse.json({ error: "Missing headers" }, { status: 400 });
    }

    // 1. Verify HMAC-SHA256 signature
    const expectedSignature = crypto.createHmac("sha256", SECRET).update(rawBody).digest("hex");
    if (signature !== expectedSignature) {
      console.warn(`[Webhook] Invalid signature for delivery ${deliveryId}`);
      // Log to AuditEvent (System level, no bookingId if we don't parse it yet, but we can parse it for logs)
      let parsedForAudit;
      try { parsedForAudit = JSON.parse(rawBody); } catch (e) {}
      
      await prisma.auditEvent.create({
        data: {
          toState: "SYSTEM_REJECT",
          reason: `Invalid webhook signature for charge ${parsedForAudit?.charge_id}`,
        }
      });
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const { type, charge_id, occurred_at } = payload;
    const eventTime = new Date(occurred_at);

    // 2. Business-effect deduplication
    try {
      await prisma.paymentWebhookEvent.create({
        data: {
          chargeId: charge_id,
          eventType: type,
          occurredAt: eventTime,
          payload: payload
        }
      });
    } catch (dbError: any) {
      // P2002 is Prisma unique constraint violation (charge_id + event_type)
      if (dbError.code === "P2002") {
        console.log(`[Webhook] Duplicate delivery ignored for ${charge_id}:${type}`);
        return NextResponse.json({ received: true }, { status: 200 });
      }
      throw dbError;
    }

    // 3. Lookup Payment row
    const payment = await prisma.payment.findFirst({
      where: { providerReference: charge_id },
      include: { booking: true }
    });

    if (!payment) {
      // Race-on-response case: We recorded the webhook event, the outbound charge code will pick it up.
      console.log(`[Webhook] Race-on-response: Payment row not yet linked for ${charge_id}. Skipping transition.`);
      return NextResponse.json({ received: true }, { status: 200 });
    }

    // 4. Out-of-order check
    const previousEvents = await prisma.paymentWebhookEvent.findMany({
      where: { chargeId: charge_id },
      orderBy: { occurredAt: 'desc' }
    });
    
    // If the first event in descending order is not the current one, and the current one is older, skip.
    // Actually, for a single charge, we just ensure we only apply if it's strictly the latest we've seen.
    if (previousEvents.length > 1 && previousEvents[0].id !== previousEvents.find(e => e.eventType === type)?.id) {
       const latest = previousEvents[0];
       if (eventTime < latest.occurredAt) {
         console.log(`[Webhook] Out-of-order delivery ignored for ${charge_id}:${type}`);
         return NextResponse.json({ received: true }, { status: 200 });
       }
    }

    // 5. Apply state transition based on event type
    const bookingId = payment.bookingId;
    const currentStatus = payment.booking.status;

    if (type === "charge.succeeded") {
      // INV-4: If booking is EXPIRED, issue auto-refund instead of confirming
      if (currentStatus === BookingStatus.EXPIRED) {
        console.log(`[Webhook] INV-4 triggered: Booking ${bookingId} is EXPIRED but charge succeeded. Auto-refunding.`);
        await issueRefund(bookingId, charge_id, payment.amount, payment.currency);
        
        await prisma.auditEvent.create({
          data: {
            bookingId,
            fromState: BookingStatus.EXPIRED,
            toState: BookingStatus.EXPIRED,
            reason: `Late charge succeeded for EXPIRED booking. Auto-refund issued.`
          }
        });
      } else {
        // Normal confirmation
        await bookingStateMachine.confirm(bookingId, BookingStatus.PENDING_PAYMENT, "Charge succeeded via webhook");
        
        // Push heavy work to outbox
        await prisma.outboxEvent.create({
          data: {
            type: "SEND_CONFIRMATION_EMAIL",
            payload: { bookingId }
          }
        });
      }
    } else if (type === "charge.failed") {
      if (currentStatus === BookingStatus.PENDING_PAYMENT) {
        await bookingStateMachine.fail(bookingId, BookingStatus.PENDING_PAYMENT, "Charge failed via webhook");
      }
    } else if (type === "charge.refunded") {
      if (currentStatus === BookingStatus.CANCELLED || currentStatus === BookingStatus.EXPIRED) {
        await bookingStateMachine.refund(bookingId, currentStatus, "Refund processed via webhook");
      }
    }

    return NextResponse.json({ received: true }, { status: 200 });

  } catch (error) {
    console.error("[Webhook Error]", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
