import { prisma } from "../lib/db";
import { v4 as uuidv4 } from "uuid";

// Mock the getAuthContext module
jest.mock("../lib/auth/context", () => ({
  getAuthContext: () => ({
    userId: testUserId,
    role: "CUSTOMER",
    venueId: null
  })
}));

let testUserId: string;

async function runTest() {
  console.log("Setting up equipment concurrency test data...");
  const venue = await prisma.venue.create({
    data: { name: "Eq Concurrent Test Venue", city: "Test City" }
  });
  
  const room = await prisma.room.create({
    data: { venueId: venue.id, name: "Eq Concurrent Test Room", capacity: 10, amenities: [] }
  });
  
  const user = await prisma.user.create({
    data: { email: `test-eq-${Date.now()}@example.com`, name: "Eq User", passwordHash: "dummy" }
  });
  testUserId = user.id;

  const eqType = await prisma.equipmentType.create({
    data: { venueId: venue.id, name: "Camera", description: "Sony A7" }
  });

  // Create EXACTLY 3 units
  for (let i = 0; i < 3; i++) {
    await prisma.equipmentUnit.create({
      data: { equipmentTypeId: eqType.id, serialNumber: `SN-${i}` }
    });
  }

  const start = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours from now
  const end = new Date(start.getTime() + 60 * 60 * 1000); // 1 hour duration
  start.setMinutes(0, 0, 0);
  end.setMinutes(0, 0, 0);

  console.log(`Firing 10 concurrent requests for Room ${room.id} and 1 unit of Equipment ${eqType.id}...`);

  // We are simulating the API's transaction logic directly
  const requests = Array.from({ length: 10 }).map(async (_, index) => {
    try {
      return await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.create({
          data: {
            userId: testUserId, roomId: room.id, venueId: venue.id,
            startTime: start, endTime: end, status: "HELD"
          }
        });

        const availableUnits = await tx.$queryRaw<{id: string}>[]`
          SELECT id FROM equipment_units 
          WHERE equipment_type_id = ${eqType.id}::uuid 
          AND NOT EXISTS (
            SELECT 1 FROM booking_line_items bli
            WHERE bli.equipment_unit_id = equipment_units.id 
            AND bli.status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED')
            AND tstzrange(bli.start_time - interval '15 minutes', bli.end_time + interval '15 minutes', '[)') && tstzrange(${start}::timestamptz, ${end}::timestamptz, '[)')
          )
          FOR UPDATE SKIP LOCKED 
          LIMIT 1
        `;

        if (availableUnits.length < 1) {
          throw new Error("INSUFFICIENT_EQUIPMENT");
        }

        await tx.bookingLineItem.create({
          data: {
            bookingId: booking.id, equipmentUnitId: availableUnits[0].id,
            startTime: start, endTime: end, status: "HELD"
          }
        });

        return booking;
      });
    } catch (err: any) {
      if (err.code === "P2010" || err.code === "23P01" || err.message.includes("23P01") || err.message === "INSUFFICIENT_EQUIPMENT") {
        throw new Error("CONFLICT");
      }
      throw err;
    }
  });

  const results = await Promise.allSettled(requests);

  let successCount = 0;
  let conflictCount = 0;

  for (const result of results) {
    if (result.status === "fulfilled") successCount++;
    else if (result.reason.message === "CONFLICT") conflictCount++;
    else console.error("Unexpected error:", result.reason);
  }

  console.log(`\nResults:`);
  console.log(`Successful holds (simulated 201): ${successCount}`);
  console.log(`Rejected with conflict (simulated 409): ${conflictCount}`);

  if (successCount === 3 && conflictCount === 7) {
    console.log("\n✅ Test Passed: Exactly 3 succeeded, exactly 7 got conflict (409).");
  } else {
    console.error("\n❌ Test Failed: Expected 3 success and 7 conflict.");
  }

  // Cleanup
  await prisma.bookingLineItem.deleteMany({ where: { equipmentUnit: { equipmentTypeId: eqType.id } } });
  await prisma.equipmentUnit.deleteMany({ where: { equipmentTypeId: eqType.id } });
  await prisma.equipmentType.deleteMany({ where: { id: eqType.id } });
  await prisma.booking.deleteMany({ where: { roomId: room.id } });
  await prisma.room.deleteMany({ where: { id: room.id } });
  await prisma.user.deleteMany({ where: { id: user.id } });
  await prisma.venue.deleteMany({ where: { id: venue.id } });
}

runTest().catch(console.error).finally(() => prisma.$disconnect());
