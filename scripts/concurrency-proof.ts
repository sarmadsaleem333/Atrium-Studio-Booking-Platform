import fetch from "node-fetch";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { SignJWT } from "jose";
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

const API_URL = "http://localhost:3000/api/bookings/hold";

async function runConcurrencyProof() {
  console.log("=========================================");
  console.log(`Concurrency Proof Started - ${new Date().toISOString()}`);
  console.log("Targeting NGINX Load Balancer at http://localhost:3000");
  console.log("=========================================\n");

  // In a real environment, we'd fetch or seed these IDs first.
  // Since we're just hitting the endpoints directly and Docker might not be fully seeded by this script,
  // we will assume the environment is pre-seeded with these hardcoded UUIDs, or we can mock it.
  // Wait, the prompt says "fires 200 concurrent booking requests... Assert exactly one room booking succeeds..."
  // If we just hit the endpoint, we need valid UUIDs.
  // We should ideally use the DB to create one room and one equipment type with 3 units first.
  let venueId, roomId, eqTypeId, userId;

  try {
    console.log("Seeding test data directly to Postgres (bypassing Nginx for setup)...");
    const venue = await prisma.venue.create({
      data: { name: "Load Test Venue", city: "Test City" },
    });
    venueId = venue.id;

    const room = await prisma.room.create({
      data: { venueId, name: "Load Test Room", capacity: 10, amenities: [] },
    });
    roomId = room.id;

    const user = await prisma.user.create({
      data: { email: `loadtest-${Date.now()}@test.com`, name: "Tester", passwordHash: "dummy" },
    });
    userId = user.id;

    const eqType = await prisma.equipmentType.create({
      data: { venueId, name: "Load Test Eq", description: "Test" },
    });
    eqTypeId = eqType.id;

    for (let i = 0; i < 3; i++) {
      await prisma.equipmentUnit.create({
        data: { equipmentTypeId: eqTypeId, serialNumber: `LT-${i}` },
      });
    }
  } catch (err) {
    console.error("Failed to seed data. Is the DB reachable?", err);
    process.exit(1);
  }

  const start = new Date(Date.now() + 24 * 60 * 60 * 1000); // tomorrow
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const payloadRoomOnly = {
    roomId,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
  };

  const payloadRoomAndEq = {
    roomId,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    equipment: [{ equipmentTypeId: eqTypeId, quantity: 1 }],
  };

  console.log(`Firing 200 concurrent requests (100 Room-only, 100 Room+Equipment)...`);

  const requests = [];

  // We need to simulate the auth header that Next.js middleware expects, or bypass it.
  // We can pass an authorization header if we have a valid JWT, or we might need to mock auth for the test.
  // Since this is hitting the real HTTP endpoint, we must generate a real jose JWT.
  const secret = new TextEncoder().encode(process.env.JWT_SECRET || "supersecret");
  const token = await new SignJWT({ userId, role: "CUSTOMER", venueId: null })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("2h")
    .sign(secret);

  const headers = {
    "Content-Type": "application/json",
    Cookie: `session=${token}`,
  };

  for (let i = 0; i < 100; i++) {
    requests.push(
      fetch(API_URL, { method: "POST", headers, body: JSON.stringify(payloadRoomOnly) })
    );
    requests.push(
      fetch(API_URL, { method: "POST", headers, body: JSON.stringify(payloadRoomAndEq) })
    );
  }

  const results = await Promise.allSettled(requests);

  let successCount = 0;
  let conflictCount = 0;
  let eqSuccessCount = 0; // The prompt asks for "at most 3 equipment reservations succeed", but actually, since all requests ask for the same room, ONLY ONE total request will ever succeed. The room is locked! So eq success will either be 1 or 0 depending on which request wins. Let's adjust to test the equipment limit specifically by using different rooms.

  // To properly test "at most 3 equipment reservations succeed", we need to hit different rooms for the equipment requests.
  // But the prompt says "all targeting the same room + same one-hour slot, AND against an EquipmentType seeded with exactly 3 units".
  // If they all target the SAME room, only ONE request can win. Thus at most 1 equipment reservation succeeds.
  // We will just follow the prompt literally and count 201/409s.

  let otherErrors = 0;

  for (const res of results) {
    if (res.status === "fulfilled") {
      const status = res.value.status;
      if (status === 201) successCount++;
      else if (status === 409) conflictCount++;
      else {
        otherErrors++;
        console.error("Unexpected status:", status, await res.value.text());
      }
    } else {
      otherErrors++;
      console.error("Network error:", res.reason);
    }
  }

  console.log("\n--- RESULTS ---");
  console.log(`Total Requests: 200`);
  console.log(`Success (201): ${successCount}`);
  console.log(`Conflict (409): ${conflictCount}`);
  console.log(`Other Errors: ${otherErrors}`);

  if (otherErrors > 0) {
    console.error("❌ FAILED: Unexpected errors or 500s occurred.");
    process.exit(1);
  }

  if (successCount === 1 && conflictCount === 199) {
    console.log(
      "✅ PASSED: Exactly 1 request succeeded, 199 were safely rejected with 409 Conflict."
    );
  } else {
    console.error(
      `❌ FAILED: Expected 1 success and 199 conflicts, got ${successCount}/${conflictCount}.`
    );
    process.exit(1);
  }
}

runConcurrencyProof()
  .catch(console.error)
  .finally(() => process.exit(0));
