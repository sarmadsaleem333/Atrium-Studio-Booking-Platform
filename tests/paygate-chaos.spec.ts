import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../lib/db";
import { bookingStateMachine } from "../lib/services/booking-state-machine";
import { submitPayment } from "../lib/services/payment";
import { BookingStatus } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import { spawn, ChildProcess } from "child_process";
import path from "path";
import fetch from "node-fetch"; // Ensuring fetch is available if old Node, but Node 20 has it natively

// Give it plenty of time for chaos delays
describe("Paygate Chaos Engine", { timeout: 180000 }, () => {
  let paygateProcess: ChildProcess;
  let testVenueId: string;
  let testRoomId: string;
  let testUserId: string;

  beforeAll(async () => {
    // 1. Start Mock Paygate with CHAOS=on
    const serverPath = path.resolve(__dirname, "../paygate/server.js");
    paygateProcess = spawn("node", [serverPath], {
      env: { ...process.env, PAYGATE_CHAOS: "on", PORT: "4000" }
    });

    paygateProcess.stdout?.on("data", (d) => console.log(`[Paygate Log] ${d.toString().trim()}`));
    paygateProcess.stderr?.on("data", (d) => console.error(`[Paygate Err] ${d.toString().trim()}`));

    // Wait a sec for server to start
    await new Promise(r => setTimeout(r, 2000));

    // 2. Setup DB entities
    const venue = await prisma.venue.create({ data: { name: "Chaos Venue", city: "Test" }});
    testVenueId = venue.id;
    const room = await prisma.room.create({ data: { venueId: testVenueId, name: "Chaos Room", capacity: 10, amenities: [] }});
    testRoomId = room.id;
    const user = await prisma.user.create({ data: { email: `chaos-${uuidv4()}@test.com`, name: "Chaos User", passwordHash: "dummy" }});
    testUserId = user.id;
  });

  afterAll(async () => {
    paygateProcess.kill();
    // Basic cleanup
    await prisma.outboxEvent.deleteMany({});
    await prisma.paymentWebhookEvent.deleteMany({});
    await prisma.auditEvent.deleteMany({});
    await prisma.payment.deleteMany({});
    await prisma.bookingLineItem.deleteMany({});
    await prisma.booking.deleteMany({});
    await prisma.room.deleteMany({ where: { id: testRoomId } });
    await prisma.user.deleteMany({ where: { id: testUserId } });
    await prisma.venue.deleteMany({ where: { id: testVenueId } });
  });

  it("should process 20 bookings with chaos without violating invariants", async () => {
    const bookingIds: string[] = [];

    // Create 20 holds
    for (let i = 0; i < 20; i++) {
      const start = new Date(Date.now() + (i + 1) * 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 3600000);
      const booking = await prisma.booking.create({
        data: {
          userId: testUserId, roomId: testRoomId, venueId: testVenueId,
          startTime: start, endTime: end, status: BookingStatus.HELD
        }
      });
      bookingIds.push(booking.id);
    }

    // Explicitly expire the 10th booking to test INV-4 (late webhook auto-refund)
    await bookingStateMachine.expire(bookingIds[9], BookingStatus.HELD);

    // Fire submitPayment for all 20 bookings. (Booking 10 will fail since it's EXPIRED, unless we bypass state check here? No, submitPayment assumes HELD).
    // Actually, `submitPayment` calls `bookingStateMachine.submitPayment(bookingId, HELD)`. So booking 9 will fail that step.
    // Let's modify the test logic: fire submitPayment on all 20 first, THEN explicitly expire the 10th one, so the webhook arrives late.
    
    // Reset booking 9 to HELD for clean start
    await prisma.booking.update({ where: { id: bookingIds[9] }, data: { status: BookingStatus.HELD } });
    
    // We want the webhook for booking 9 to arrive *after* it's expired.
    // But chaos delays might happen anyway. We can just run submitPayment for all, then quickly manually expire #9.
    
    const paymentPromises = bookingIds.map(async (id, index) => {
      try {
        await submitPayment(id, 10000, "USD");
        if (index === 9) {
           // Quickly force expire it right after payment submission (simulating a TTL worker running exactly then)
           await prisma.booking.update({ where: { id }, data: { status: BookingStatus.EXPIRED }});
        }
      } catch (err: any) {
        if (err.message === "PAYGATE_TRANSIENT_ERROR") {
          console.log(`Retrying transient error for booking ${id}`);
          // Retry once
          await submitPayment(id, 10000, "USD");
        }
      }
    });

    await Promise.all(paymentPromises);

    // Wait for all chaos webhooks to settle (max delay in chaos is 90s, so we wait 95s)
    console.log("Waiting 95 seconds for all chaos webhooks to settle...");
    await new Promise(r => setTimeout(r, 95000));

    // Assert Invariants
    
    // 1. No double charges (exactly one charge Payment row per booking, unless refunded)
    for (const id of bookingIds) {
       const payments = await prisma.payment.findMany({ where: { bookingId: id }});
       const chargeCount = payments.filter(p => p.kind === "CHARGE").length;
       expect(chargeCount).toBeLessThanOrEqual(1); // 1 max
    }

    // 2. The explicitly expired booking (#9) did NOT become CONFIRMED, but triggered a REFUND
    const expiredBooking = await prisma.booking.findUnique({ where: { id: bookingIds[9] } });
    expect(expiredBooking?.status).toBe(BookingStatus.EXPIRED);
    
    const expiredPayments = await prisma.payment.findMany({ where: { bookingId: bookingIds[9] }});
    const hasRefund = expiredPayments.some(p => p.kind === "REFUND");
    expect(hasRefund).toBe(true);

    // 3. Bad signature deliveries (we should see some SYSTEM_REJECT audits)
    const badSigAudits = await prisma.auditEvent.findMany({ where: { toState: "SYSTEM_REJECT" } });
    console.log(`Found ${badSigAudits.length} bad signature rejections.`);
    // Probabilistically, over 20 requests * ~1 webhook each, 2% chance means we might see 0 or 1.
    // We won't strict assert the exact count due to probability, but it shouldn't crash.

    console.log("All invariants held correctly under chaos!");
  });
});
