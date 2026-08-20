import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { bookingStateMachine } from "@/lib/services/booking-state-machine";
import { issueRefund } from "@/lib/services/payment";
import { BookingStatus } from "@prisma/client";

const SECRET = process.env.PAYGATE_SECRET || "test-secret";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paygate-signature");
    const deliveryId = req.headers.get("x-paygate-delivery");

    if (!signature || !deliveryId) {
      return NextResponse.json({ error: "Missing headers" }, { status: 400 });
    }

    const expectedSignature = crypto.createHmac("sha256", SECRET).update(rawBody).digest("hex");
    if (signature !== expectedSignature) {
      console.warn(`[Webhook] Invalid signature for delivery ${deliveryId}`);
      let parsedForAudit;
      try {
        parsedForAudit = JSON.parse(rawBody);
      } catch (e) {}
      await prisma.auditEvent.create({
        data: {
          toState: "SYSTEM_REJECT",
          reason: `Invalid webhook signature for charge ${parsedForAudit?.charge_id}`,
        },
      });
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const { type, charge_id, occurred_at } = payload;
    const eventTime = new Date(occurred_at);

    try {
      await prisma.paymentWebhookEvent.create({
        data: { chargeId: charge_id, eventType: type, occurredAt: eventTime, payload: payload },
      });
    } catch (dbError: any) {
      if (dbError.code === "P2002") {
        console.log(`[Webhook] Duplicate delivery ignored for ${charge_id}:${type}`);
        return NextResponse.json({ received: true }, { status: 200 });
      }
      throw dbError;
    }

    const payment = await prisma.payment.findFirst({
      where: { providerReference: charge_id },
      include: { booking: true },
    });

    if (!payment) {
      console.log(
        `[Webhook] Race-on-response: Payment row not yet linked for ${charge_id}. Skipping transition.`
      );
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const previousEvents = await prisma.paymentWebhookEvent.findMany({
      where: { chargeId: charge_id },
      orderBy: { occurredAt: "desc" },
    });

    if (
      previousEvents.length > 1 &&
      previousEvents[0].id !== previousEvents.find((e) => e.eventType === type)?.id
    ) {
      const latest = previousEvents[0];
      if (eventTime < latest.occurredAt) {
        console.log(`[Webhook] Out-of-order delivery ignored for ${charge_id}:${type}`);
        return NextResponse.json({ received: true }, { status: 200 });
      }
    }

    const bookingId = payment.bookingId;
    const currentStatus = payment.booking.status;

    if (type === "charge.succeeded") {
      if (currentStatus === BookingStatus.EXPIRED) {
        console.log(
          `[Webhook] INV-4 triggered: Booking ${bookingId} is EXPIRED but charge succeeded. Auto-refunding.`
        );
        await issueRefund(bookingId, charge_id, payment.amount, payment.currency);
        await prisma.auditEvent.create({
          data: {
            bookingId,
            fromState: BookingStatus.EXPIRED,
            toState: BookingStatus.EXPIRED,
            reason: `Late charge succeeded for EXPIRED booking. Auto-refund issued.`,
          },
        });
      } else {
        // Fetch active policy
        const policy = await prisma.cancellationPolicy.findFirst({
          where: { venueId: payment.booking.venueId },
          orderBy: { version: "desc" },
        });

        // Default policy based on brief if none is set
        const policyRules = policy
          ? policy.rules
          : {
              tiers: [
                { thresholdHours: 48, roomRefundPercent: 100, equipmentRefundPercent: 100 },
                { thresholdHours: 24, roomRefundPercent: 50, equipmentRefundPercent: 50 },
                { thresholdHours: 0, roomRefundPercent: 0, equipmentRefundPercent: 0 },
              ],
            };

        await bookingStateMachine.confirm(
          bookingId,
          BookingStatus.PENDING_PAYMENT,
          "Charge succeeded via webhook",
          policyRules
        );

        await prisma.outboxEvent.create({
          data: { type: "SEND_CONFIRMATION_EMAIL", payload: { bookingId } },
        });
      }
    } else if (type === "charge.failed") {
      if (currentStatus === BookingStatus.PENDING_PAYMENT) {
        await bookingStateMachine.fail(
          bookingId,
          BookingStatus.PENDING_PAYMENT,
          "Charge failed via webhook"
        );
      }
    } else if (type === "charge.refunded") {
      if (currentStatus === BookingStatus.CANCELLED) {
        await bookingStateMachine.refund(
          bookingId,
          BookingStatus.CANCELLED,
          "Refund processed via webhook"
        );
      } else if (currentStatus === BookingStatus.EXPIRED) {
        // INV-4: late successful charge on an expired booking must not revive or reclassify status.
        await prisma.auditEvent.create({
          data: {
            bookingId,
            fromState: BookingStatus.EXPIRED,
            toState: BookingStatus.EXPIRED,
            reason: "Refund processed for EXPIRED booking; booking remains EXPIRED",
          },
        });
      }
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("[Webhook Error]", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
