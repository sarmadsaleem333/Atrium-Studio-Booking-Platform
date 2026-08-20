import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { bookingStateMachine } from "../lib/services/booking-state-machine";
import { prisma } from "../lib/db";
import { BookingStatus } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";

describe("Booking State Machine E2E", () => {
  let venueId: string;
  let roomId: string;
  let userId: string;
  let bookingId: string;

  beforeAll(async () => {
    // Setup test data
    const venue = await prisma.venue.create({
      data: { name: "E2E Test Venue", city: "Test City" }
    });
    venueId = venue.id;

    const room = await prisma.room.create({
      data: { venueId, name: "E2E Test Room", capacity: 10, amenities: [] }
    });
    roomId = room.id;

    const user = await prisma.user.create({
      data: { email: `test-${uuidv4()}@example.com`, name: "E2E User", passwordHash: "dummy" }
    });
    userId = user.id;

    // Create a manual hold (simulating the API)
    const start = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours from now
    const end = new Date(start.getTime() + 60 * 60 * 1000); // 1 hour duration

    const booking = await prisma.booking.create({
      data: {
        userId,
        roomId,
        venueId,
        startTime: start,
        endTime: end,
        status: BookingStatus.HELD
      }
    });
    bookingId = booking.id;
  });

  afterAll(async () => {
    // Cleanup test data
    await prisma.auditEvent.deleteMany({ where: { bookingId } });
    await prisma.booking.deleteMany({ where: { id: bookingId } });
    await prisma.room.deleteMany({ where: { id: roomId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.venue.deleteMany({ where: { id: venueId } });
  });

  it("should successfully traverse the happy path: hold -> submit payment -> confirm -> completed", async () => {
    // 1. Submit Payment
    await bookingStateMachine.submitPayment(bookingId, BookingStatus.HELD);
    let currentBooking = await prisma.booking.findUnique({ where: { id: bookingId } });
    expect(currentBooking?.status).toBe(BookingStatus.PENDING_PAYMENT);

    // 2. Confirm
    await bookingStateMachine.confirm(bookingId, BookingStatus.PENDING_PAYMENT);
    currentBooking = await prisma.booking.findUnique({ where: { id: bookingId } });
    expect(currentBooking?.status).toBe(BookingStatus.CONFIRMED);

    // 3. Complete
    await bookingStateMachine.complete(bookingId, BookingStatus.CONFIRMED);
    currentBooking = await prisma.booking.findUnique({ where: { id: bookingId } });
    expect(currentBooking?.status).toBe(BookingStatus.COMPLETED);

    // Verify audit events
    const auditEvents = await prisma.auditEvent.findMany({
      where: { bookingId },
      orderBy: { timestamp: "asc" }
    });
    
    expect(auditEvents.length).toBe(3);
    expect(auditEvents[0].toState).toBe(BookingStatus.PENDING_PAYMENT);
    expect(auditEvents[1].toState).toBe(BookingStatus.CONFIRMED);
    expect(auditEvents[2].toState).toBe(BookingStatus.COMPLETED);
  });
});
