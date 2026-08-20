import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../lib/db";
import { BookingStatus } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import fetch from "node-fetch";

// Mock auth context for Next.js API
jest.mock("../lib/auth/context", () => ({
  getAuthContext: () => ({
    userId: testUserId,
    role: "CUSTOMER",
    venueId: null
  })
}));

let testUserId: string;

describe("Cancellation and Refund Concurrency", () => {
  let testVenueId: string;
  let testRoomId: string;
  let bookingId: string;

  beforeAll(async () => {
    // Setup Data
    const venue = await prisma.venue.create({ data: { name: "Cancel Venue", city: "Test" }});
    testVenueId = venue.id;
    const room = await prisma.room.create({ data: { venueId: testVenueId, name: "Cancel Room", capacity: 10, amenities: [] }});
    testRoomId = room.id;
    const user = await prisma.user.create({ data: { email: `cancel-${uuidv4()}@test.com`, name: "Cancel User", passwordHash: "dummy" }});
    testUserId = user.id;

    // Create a CONFIRMED booking with a refund policy snapshot (24h out)
    const start = new Date(Date.now() + 36 * 60 * 60 * 1000); // 36 hours from now
    const end = new Date(start.getTime() + 3600000);
    
    const policy = {
      tiers: [
        { thresholdHours: 48, roomRefundPercent: 100, equipmentRefundPercent: 100 },
        { thresholdHours: 24, roomRefundPercent: 50, equipmentRefundPercent: 50 },
        { thresholdHours: 0, roomRefundPercent: 0, equipmentRefundPercent: 0 }
      ]
    };

    const booking = await prisma.booking.create({
      data: {
        userId: testUserId, roomId: testRoomId, venueId: testVenueId,
        startTime: start, endTime: end, status: BookingStatus.CONFIRMED,
        refundPolicySnapshot: policy as any
      }
    });
    bookingId = booking.id;

    // Create a successful mock charge
    await prisma.payment.create({
      data: {
        bookingId, kind: "CHARGE", amount: 10000, currency: "USD",
        idempotencyKey: "charge-key", providerReference: "ch_mock_123"
      }
    });
  });

  afterAll(async () => {
    await prisma.auditEvent.deleteMany({});
    await prisma.payment.deleteMany({});
    await prisma.booking.deleteMany({ where: { id: bookingId } });
    await prisma.room.deleteMany({ where: { id: testRoomId } });
    await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.venue.deleteMany({ where: { id: testVenueId } });
  });

  it("should process exactly one refund when canceled concurrently", async () => {
    // Since we can't easily mock NextRequest for a full integration test outside of Next.js,
    // we'll invoke the route handler directly.
    const { POST } = await import("../app/api/bookings/[id]/cancel/route");
    
    // Simulate 2 concurrent requests
    const req1 = new Request(`http://localhost:3000/api/bookings/${bookingId}/cancel`, { method: 'POST' });
    const req2 = new Request(`http://localhost:3000/api/bookings/${bookingId}/cancel`, { method: 'POST' });

    // In a real env, auth is injected, but we mocked getAuthContext above.
    const results = await Promise.allSettled([
      POST(req1 as any, { params: { id: bookingId } }),
      POST(req2 as any, { params: { id: bookingId } })
    ]);

    // Check responses
    let successCount = 0;
    let conflictCount = 0;
    for (const res of results) {
      if (res.status === "fulfilled") {
        const response = res.value as any;
        if (response.status === 200) successCount++;
        else if (response.status === 409) conflictCount++; // StateTransitionError
      }
    }

    expect(successCount).toBe(1);
    expect(conflictCount).toBe(1);

    // Verify DB state
    const finalBooking = await prisma.booking.findUnique({ where: { id: bookingId } });
    expect(finalBooking?.status).toBe(BookingStatus.REFUNDED);

    const refunds = await prisma.payment.findMany({ where: { bookingId, kind: "REFUND" } });
    expect(refunds.length).toBe(1);
    
    // 36 hours means we hit the 24h tier -> 50% refund. 50% of 10000 is 5000.
    expect(refunds[0].amount).toBe(5000);
  });
});
