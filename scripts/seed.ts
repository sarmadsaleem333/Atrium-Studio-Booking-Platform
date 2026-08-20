import { PrismaClient, BookingStatus, Role, PaymentKind } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { faker } from "@faker-js/faker";
import bcrypt from "bcryptjs";
import { config } from "dotenv";

config();
config({ path: ".env.local", override: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Configure it in .env or .env.local.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  const args = process.argv.slice(2);
  const profileArg = args.find((a) => a.startsWith("--profile="));
  const profile = profileArg ? profileArg.split("=")[1] : "demo";

  console.log(`Starting DB seed with profile: ${profile}`);

  let VENUES_COUNT = 8;
  let ROOMS_COUNT = 60;
  let EQUIPMENT_UNITS_COUNT = 200;
  let BOOKINGS_COUNT = 25000;
  let USERS_COUNT = 400;

  if (profile === "full") {
    VENUES_COUNT = 40;
    ROOMS_COUNT = 800;
    EQUIPMENT_UNITS_COUNT = 2500;
    BOOKINGS_COUNT = 250000;
    USERS_COUNT = 5000;
  }

  // Clear existing data (idempotency)
  console.log("Cleaning up existing data...");
  // TRUNCATE does not fire row-level UPDATE/DELETE triggers, so this remains
  // compatible with append-only audit_event immutability constraints.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      audit_events,
      payment_webhook_events,
      payments,
      booking_line_items,
      bookings,
      cancellation_policies,
      equipment_units,
      equipment_types,
      rooms,
      users,
      venues,
      outbox_events
    RESTART IDENTITY CASCADE
  `);
  console.log("Cleanup done.");

  // Create Venues
  console.log(`Creating ${VENUES_COUNT} venues...`);
  const venuesData = Array.from({ length: VENUES_COUNT }).map(() => ({
    id: faker.string.uuid(),
    name: faker.company.name() + " Studio",
    city: faker.location.city(),
  }));
  await prisma.venue.createMany({ data: venuesData });
  const venues = await prisma.venue.findMany();

  // Create Users
  console.log(`Creating test users and ${USERS_COUNT} random users...`);
  const testPassword = await bcrypt.hash("password123", 10);

  const testUsers = [
    {
      id: faker.string.uuid(),
      email: "customer@test.com",
      name: "Test Customer",
      passwordHash: testPassword,
      role: Role.CUSTOMER,
      venueId: null,
    },
    {
      id: faker.string.uuid(),
      email: "staff@venue-a.com",
      name: "Test Venue Staff",
      passwordHash: testPassword,
      role: Role.VENUE_STAFF,
      venueId: venues[0].id,
    },
    {
      id: faker.string.uuid(),
      email: "admin@venue-a.com",
      name: "Test Venue Admin A",
      passwordHash: testPassword,
      role: Role.VENUE_ADMIN,
      venueId: venues[0].id,
    },
    {
      id: faker.string.uuid(),
      email: "admin@venue-b.com",
      name: "Test Venue Admin B",
      passwordHash: testPassword,
      role: Role.VENUE_ADMIN,
      venueId: venues[1].id,
    },
    {
      id: faker.string.uuid(),
      email: "platform@admin.com",
      name: "Test Platform Admin",
      passwordHash: testPassword,
      role: Role.PLATFORM_ADMIN,
      venueId: null,
    },
    {
      id: faker.string.uuid(),
      email: "customer2@test.com",
      name: "Test Customer Two",
      passwordHash: testPassword,
      role: Role.CUSTOMER,
      venueId: null,
    },
    {
      id: faker.string.uuid(),
      email: "customer3@test.com",
      name: "Test Customer Three",
      passwordHash: testPassword,
      role: Role.CUSTOMER,
      venueId: null,
    },
    {
      id: faker.string.uuid(),
      email: "customer4@test.com",
      name: "Test Customer Four",
      passwordHash: testPassword,
      role: Role.CUSTOMER,
      venueId: null,
    },
    {
      id: faker.string.uuid(),
      email: "staff@venue-b.com",
      name: "Test Venue Staff B",
      passwordHash: testPassword,
      role: Role.VENUE_STAFF,
      venueId: venues[1].id,
    },
    {
      id: faker.string.uuid(),
      email: "admin@venue-c.com",
      name: "Test Venue Admin C",
      passwordHash: testPassword,
      role: Role.VENUE_ADMIN,
      venueId: venues[2].id,
    },
  ];

  const randomUsersData = Array.from({ length: USERS_COUNT }).map(() => ({
    id: faker.string.uuid(),
    email: faker.internet.email() + faker.string.uuid(), // ensuring unique
    name: faker.person.fullName(),
    passwordHash: testPassword,
    role: faker.helpers.arrayElement([Role.CUSTOMER, Role.VENUE_STAFF]),
    venueId: faker.helpers.arrayElement(venues).id,
  }));

  await prisma.user.createMany({ data: [...testUsers, ...randomUsersData], skipDuplicates: true });
  const users = await prisma.user.findMany();

  // Create Cancellation Policies
  console.log(`Creating cancellation policies...`);
  const policiesData = venues.map((v) => ({
    id: faker.string.uuid(),
    venueId: v.id,
    name: "Standard Policy",
    rules: { noticeHours: 24, refundPercentage: 100 },
  }));
  await prisma.cancellationPolicy.createMany({ data: policiesData });

  // Create Rooms (distribute across venues)
  console.log(`Creating ${ROOMS_COUNT} rooms...`);
  const roomsData = Array.from({ length: ROOMS_COUNT }).map(() => ({
    id: faker.string.uuid(),
    venueId: faker.helpers.arrayElement(venues).id,
    name: "Room " + faker.person.firstName(),
    capacity: faker.number.int({ min: 2, max: 20 }),
    amenities: [faker.commerce.productName(), faker.commerce.productName()],
  }));
  await prisma.room.createMany({ data: roomsData });
  const rooms = await prisma.room.findMany();

  // Create Equipment Types & Units
  console.log(`Creating ${EQUIPMENT_UNITS_COUNT} equipment units...`);
  const equipmentTypesData = venues.map((v, i) => ({
    id: faker.string.uuid(),
    venueId: v.id,
    name: "Camera " + i,
  }));
  await prisma.equipmentType.createMany({ data: equipmentTypesData });
  const equipmentTypes = await prisma.equipmentType.findMany();

  const equipmentUnitsData = Array.from({ length: EQUIPMENT_UNITS_COUNT }).map(() => ({
    id: faker.string.uuid(),
    equipmentTypeId: faker.helpers.arrayElement(equipmentTypes).id,
    serialNumber: faker.string.alphanumeric(10),
  }));
  await prisma.equipmentUnit.createMany({ data: equipmentUnitsData });

  const equipmentUnits = await prisma.equipmentUnit.findMany({
    include: { equipmentType: true },
  });

  // Group units by venue for quick access
  const unitsByVenue = new Map<string, typeof equipmentUnits>();
  for (const unit of equipmentUnits) {
    const vId = unit.equipmentType.venueId;
    if (!unitsByVenue.has(vId)) unitsByVenue.set(vId, []);
    unitsByVenue.get(vId)!.push(unit);
  }

  // Create Bookings & Line Items
  console.log(`Creating ${BOOKINGS_COUNT} bookings in batches...`);

  const bookingsPerRoom = Math.ceil(BOOKINGS_COUNT / rooms.length);
  const BATCH_SIZE = 5000;

  let bookingsBatch = [];
  let lineItemsBatch = [];
  let paymentsBatch = [];
  let auditEventsBatch = [];

  const startDate = new Date();
  startDate.setFullYear(startDate.getFullYear() - 1); // start 1 year ago

  let totalBookingsCreated = 0;

  // Track next available time per equipment unit to avoid exclusion constraint violations
  const unitAvailableFrom = new Map<string, number>();

  for (const room of rooms) {
    let currentTime = startDate.getTime();

    for (let i = 0; i < bookingsPerRoom; i++) {
      if (totalBookingsCreated >= BOOKINGS_COUNT) break;

      const durationHours = faker.number.int({ min: 1, max: 8 });
      // The gap ensures we don't violate the 15-minute buffer constraint.
      // Gap must be strictly > 30 mins to avoid the interval '[)' overlap of buffers.
      const gapHours = faker.number.int({ min: 1, max: 24 });

      const st = currentTime + gapHours * 3600000;
      const et = st + durationHours * 3600000;
      currentTime = et; // Move current time forward for this room

      const bookingId = faker.string.uuid();
      const status = faker.helpers.arrayElement(Object.values(BookingStatus));

      bookingsBatch.push({
        id: bookingId,
        userId: faker.helpers.arrayElement(users).id,
        roomId: room.id,
        venueId: room.venueId,
        startTime: new Date(st),
        endTime: new Date(et),
        status: status,
      });

      auditEventsBatch.push({
        id: faker.string.uuid(),
        bookingId: bookingId,
        venueId: room.venueId,
        timestamp: new Date(st),
        toState: status,
        reason: "Seeded booking",
      });

      if (status === BookingStatus.CONFIRMED || status === BookingStatus.COMPLETED) {
        paymentsBatch.push({
          id: faker.string.uuid(),
          bookingId: bookingId,
          kind: PaymentKind.CHARGE,
          amount: faker.number.int({ min: 1000, max: 10000 }), // In cents
          currency: "USD",
          idempotencyKey: faker.string.uuid(),
        });
      }

      // Randomly assign some equipment units, ensuring no time overlaps for the unit
      const venueUnits = unitsByVenue.get(room.venueId) || [];
      if (venueUnits.length > 0 && faker.datatype.boolean()) {
        const numUnits = faker.number.int({ min: 1, max: Math.min(3, venueUnits.length) });
        let assigned = 0;
        for (const unit of venueUnits) {
          const unitNextAvail = unitAvailableFrom.get(unit.id) || 0;
          // Ensure gap > 30 mins for unit as well
          if (st > unitNextAvail + 1800000) {
            lineItemsBatch.push({
              id: faker.string.uuid(),
              bookingId: bookingId,
              equipmentUnitId: unit.id,
              startTime: new Date(st),
              endTime: new Date(et),
              status: status,
            });
            unitAvailableFrom.set(unit.id, et);
            assigned++;
            if (assigned >= numUnits) break;
          }
        }
      }

      totalBookingsCreated++;

      if (bookingsBatch.length >= BATCH_SIZE) {
        await prisma.booking.createMany({ data: bookingsBatch });
        if (lineItemsBatch.length)
          await prisma.bookingLineItem.createMany({ data: lineItemsBatch });
        if (paymentsBatch.length) await prisma.payment.createMany({ data: paymentsBatch });
        if (auditEventsBatch.length) await prisma.auditEvent.createMany({ data: auditEventsBatch });

        bookingsBatch = [];
        lineItemsBatch = [];
        paymentsBatch = [];
        auditEventsBatch = [];
        console.log(`Seeded ${totalBookingsCreated} bookings...`);
      }
    }
  }

  // Final batch
  if (bookingsBatch.length > 0) {
    await prisma.booking.createMany({ data: bookingsBatch });
    if (lineItemsBatch.length) await prisma.bookingLineItem.createMany({ data: lineItemsBatch });
    if (paymentsBatch.length) await prisma.payment.createMany({ data: paymentsBatch });
    if (auditEventsBatch.length) await prisma.auditEvent.createMany({ data: auditEventsBatch });
  }

  console.log(`Successfully seeded ${totalBookingsCreated} bookings.`);

  console.log("\n--- TEST CREDENTIALS ---");
  console.log("Password for all: password123");
  testUsers.forEach((u) => {
    console.log(`- Role: ${u.role}, Email: ${u.email}, Venue ID: ${u.venueId || "N/A"}`);
  });
  console.log("------------------------\n");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
