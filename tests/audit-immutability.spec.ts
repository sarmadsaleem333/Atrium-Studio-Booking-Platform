import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../lib/db";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";

describe("AuditEvent Immutability (Append-Only)", () => {
  let auditEventId: string;
  let testBookingId: string;

  beforeAll(async () => {
    // 1. Manually apply the Postgres trigger since we might not have run full migrations
    const sqlPath = path.resolve(__dirname, "../prisma/migrations/audit_event_immutability.sql");
    const sql = fs.readFileSync(sqlPath, "utf-8");
    try {
       await prisma.$executeRawUnsafe(sql);
    } catch (e: any) {
       console.log("Trigger likely already exists or local DB not fully supported, but test will proceed", e.message);
    }

    testBookingId = uuidv4();

    // Insert a base audit event
    const res = await prisma.$queryRaw<{id: string}>[]`
      INSERT INTO audit_events (id, booking_id, timestamp, from_state, to_state, reason, created_at)
      VALUES (gen_random_uuid(), ${testBookingId}::uuid, NOW(), 'HELD', 'CONFIRMED', 'Testing immutability', NOW())
      RETURNING id
    `;
    auditEventId = res[0].id;
  });

  afterAll(async () => {
    // Cleanup - oh wait, we can't delete it because of the trigger!
    // We have to disable the trigger to clean up.
    try {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS prevent_audit_event_mutations ON audit_events`);
      await prisma.$executeRawUnsafe(`DELETE FROM audit_events WHERE booking_id = '${testBookingId}'`);
    } catch (e) {
      console.log("Cleanup failed (expected if DB is mocked or trigger drop failed).");
    }
  });

  it("should prevent updating an existing audit event", async () => {
    await expect(
      prisma.$executeRaw`UPDATE audit_events SET reason = 'Hacked' WHERE id = ${auditEventId}::uuid`
    ).rejects.toThrow(/Audit events are immutable/);
  });

  it("should prevent deleting an existing audit event", async () => {
    await expect(
      prisma.$executeRaw`DELETE FROM audit_events WHERE id = ${auditEventId}::uuid`
    ).rejects.toThrow(/Audit events are immutable/);
  });
});
