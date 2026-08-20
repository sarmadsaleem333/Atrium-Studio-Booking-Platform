import { prisma } from "../db";
import { bookingStateMachine } from "./booking-state-machine";
import { BookingStatus, PaymentKind } from "@prisma/client";

const PAYGATE_URL = process.env.PAYGATE_URL || "http://localhost:4000";

export async function submitPayment(bookingId: string, amount: number, currency: string = "USD") {
  // Deterministic per booking-attempt key: safe retries map to one provider-side charge.
  const idempotencyKey = `charge-${bookingId}`;

  // Upsert ensures repeated submits/retries reuse one charge row.
  const payment = await prisma.payment.upsert({
    where: {
      bookingId_idempotencyKey: {
        bookingId,
        idempotencyKey,
      },
    },
    update: {
      amount,
      currency,
    },
    create: {
      bookingId,
      kind: PaymentKind.CHARGE,
      amount,
      currency,
      idempotencyKey,
    },
  });

  // 3. Call POST /paygate/charges
  try {
    const res = await fetch(`${PAYGATE_URL}/charges`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ amount, currency }),
    });

    if (res.status === 500) {
      console.warn(
        `[Payment Service] Transient 500 from Paygate for ${idempotencyKey}. Re-throwing to allow safe retry.`
      );
      throw new Error("PAYGATE_TRANSIENT_ERROR");
    }

    if (!res.ok) {
      throw new Error(`Paygate error: ${res.status}`);
    }

    const data = await res.json();

    // Update payment with provider reference
    await prisma.payment.update({
      where: { id: payment.id },
      data: { providerReference: data.id },
    });

    // Handle race-on-response: check if webhook already arrived
    const existingWebhook = await prisma.paymentWebhookEvent.findFirst({
      where: { chargeId: data.id, eventType: "charge.succeeded" },
    });

    if (existingWebhook) {
      console.log(
        `[Payment Service] Race-on-response detected. Webhook arrived before response for ${data.id}. Processing state transition now.`
      );
      // The webhook handler couldn't transition because payment providerReference was missing. Now we do it.
      await bookingStateMachine.submitPayment(
        bookingId,
        BookingStatus.HELD,
        "Payment submitted (race resolved)"
      );
      await bookingStateMachine.confirm(
        bookingId,
        BookingStatus.PENDING_PAYMENT,
        "Payment confirmed (race resolved)"
      );
    } else {
      // Normal transition to PENDING_PAYMENT
      await bookingStateMachine.submitPayment(bookingId, BookingStatus.HELD, "Payment submitted");
    }

    return payment;
  } catch (err: any) {
    if (err.message === "PAYGATE_TRANSIENT_ERROR") {
      // It's safe to retry since Idempotency-Key is stored and deterministic.
      // But for simplicity, we bubble up the error and assume the caller or a job handles the retry.
      throw err;
    }
    // If it's a hard failure, we could transition to FAILED, but since we haven't even transitioned to PENDING_PAYMENT yet,
    // we can just leave it HELD, or explicitly transition to some failed state. The brief implies submitPayment handles PENDING.
    console.error(`[Payment Service] Failed to call paygate:`, err);
    throw err;
  }
}

export async function issueRefund(
  bookingId: string,
  chargeId: string,
  amount: number,
  currency: string = "USD"
) {
  const idempotencyKey = `refund-${bookingId}-${chargeId}`;

  const payment = await prisma.payment.upsert({
    where: {
      bookingId_idempotencyKey: {
        bookingId,
        idempotencyKey,
      },
    },
    update: {
      amount,
      currency,
    },
    create: {
      bookingId,
      kind: PaymentKind.REFUND,
      amount,
      currency,
      idempotencyKey,
    },
  });

  const res = await fetch(`${PAYGATE_URL}/refunds`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ charge_id: chargeId, amount, currency }),
  });

  if (!res.ok) {
    throw new Error(`Paygate refund error: ${res.status}`);
  }

  const data = await res.json();
  await prisma.payment.update({
    where: { id: payment.id },
    data: { providerReference: data.id },
  });

  return payment;
}
