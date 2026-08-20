import { prisma } from "../lib/db";
import { bookingStateMachine, StateTransitionError } from "../lib/services/booking-state-machine";
import { BookingStatus } from "@prisma/client";

async function expireStaleHolds() {
  console.log("Checking for expired holds...");
  const eightMinutesAgo = new Date(Date.now() - 8 * 60 * 1000);

  try {
    // Find all HELD bookings older than 8 minutes
    const staleHolds = await prisma.booking.findMany({
      where: {
        status: BookingStatus.HELD,
        createdAt: {
          lt: eightMinutesAgo,
        },
      },
      select: { id: true },
    });

    if (staleHolds.length === 0) {
      return;
    }

    console.log(`Found ${staleHolds.length} stale holds. Expiring...`);

    let expiredCount = 0;
    for (const hold of staleHolds) {
      try {
        await bookingStateMachine.expire(hold.id, BookingStatus.HELD, "Automated TTL expiration");
        expiredCount++;
      } catch (err) {
        if (err instanceof StateTransitionError) {
          // It might have been paid for or expired by another worker concurrently. Ignore.
          console.log(`Skipped ${hold.id}: state transition failed (likely concurrent update).`);
        } else {
          console.error(`Error expiring booking ${hold.id}:`, err);
        }
      }
    }

    console.log(`Successfully expired ${expiredCount} holds.`);
  } catch (error) {
    console.error("Error in expireStaleHolds worker:", error);
  }
}

// Run immediately, then every 1 minute
expireStaleHolds();
setInterval(expireStaleHolds, 60 * 1000);

console.log("Hold Expiration Worker started. Checking every 1 minute.");
