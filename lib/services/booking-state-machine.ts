import { prisma } from "../db";
import { BookingStatus } from "@prisma/client";

export class StateTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateTransitionError";
  }
}

async function performTransition(
  bookingId: string,
  expectedStatus: BookingStatus,
  newStatus: BookingStatus,
  reason: string,
  actorId?: string,
  snapshotData?: any
) {
  return await prisma.$transaction(async (tx) => {
    // 1. Issue raw UPDATE with CAS guard
    let updated = 0;
    
    if (snapshotData !== undefined) {
      updated = await tx.$executeRaw`
        UPDATE bookings 
        SET status = ${newStatus}::"BookingStatus", updated_at = NOW(), refund_policy_snapshot = ${JSON.stringify(snapshotData)}::jsonb
        WHERE id = ${bookingId}::uuid AND status = ${expectedStatus}::"BookingStatus"
      `;
    } else {
      updated = await tx.$executeRaw`
        UPDATE bookings 
        SET status = ${newStatus}::"BookingStatus", updated_at = NOW() 
        WHERE id = ${bookingId}::uuid AND status = ${expectedStatus}::"BookingStatus"
      `;
    }

    // 2. Check affected row count
    if (updated === 0) {
      throw new StateTransitionError(
        `Illegal transition: booking ${bookingId} is not in expected state ${expectedStatus} (or does not exist)`
      );
    }

    // 3. Write exactly one AuditEvent row in the same transaction
    await tx.$executeRaw`
      INSERT INTO audit_events (id, booking_id, timestamp, from_state, to_state, reason, actor_id, created_at)
      VALUES (gen_random_uuid(), ${bookingId}::uuid, NOW(), ${expectedStatus}, ${newStatus}, ${reason}, ${actorId ? actorId : null}::uuid, NOW())
    `;

    return true;
  });
}

export const bookingStateMachine = {
  async submitPayment(bookingId: string, expectedStatus: BookingStatus, reason: string = "Payment submitted") {
    return performTransition(bookingId, expectedStatus, BookingStatus.PENDING_PAYMENT, reason);
  },

  async confirm(bookingId: string, expectedStatus: BookingStatus, reason: string = "Payment confirmed", policySnapshot: any = null) {
    return performTransition(bookingId, expectedStatus, BookingStatus.CONFIRMED, reason, undefined, policySnapshot);
  },

  async expire(bookingId: string, expectedStatus: BookingStatus, reason: string = "TTL elapsed") {
    return performTransition(bookingId, expectedStatus, BookingStatus.EXPIRED, reason);
  },

  async fail(bookingId: string, expectedStatus: BookingStatus, reason: string = "Charge failed") {
    return performTransition(bookingId, expectedStatus, BookingStatus.FAILED, reason);
  },

  async cancel(bookingId: string, expectedStatus: BookingStatus, reason: string = "User requested cancellation", actorId?: string) {
    return performTransition(bookingId, expectedStatus, BookingStatus.CANCELLED, reason, actorId);
  },

  async refund(bookingId: string, expectedStatus: BookingStatus, reason: string = "Refund processed") {
    return performTransition(bookingId, expectedStatus, BookingStatus.REFUNDED, reason);
  },

  async complete(bookingId: string, expectedStatus: BookingStatus, reason: string = "Booking end time passed") {
    return performTransition(bookingId, expectedStatus, BookingStatus.COMPLETED, reason);
  }
};
