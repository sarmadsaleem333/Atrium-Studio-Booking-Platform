import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";
import { BookingStatus } from "@prisma/client";

const holdRequestSchema = z.object({
  roomId: z.string().uuid(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  equipment: z.array(z.object({
    equipmentTypeId: z.string().uuid(),
    quantity: z.number().int().positive()
  })).optional()
});

export async function POST(req: NextRequest) {
  try {
    const auth = getAuthContext(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parseResult = holdRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: "Invalid request payload", details: parseResult.error.format() }, { status: 400 });
    }

    const { roomId, startTime, endTime, equipment = [] } = parseResult.data;
    const start = new Date(startTime);
    const end = new Date(endTime);

    // Validate 30-min increments
    if (start.getMinutes() % 30 !== 0 || end.getMinutes() % 30 !== 0) {
      return NextResponse.json({ error: "Bookings must be in 30-minute increments" }, { status: 400 });
    }

    // Validate 1-8 hour duration
    const durationMs = end.getTime() - start.getTime();
    const durationHours = durationMs / (1000 * 60 * 60);
    if (durationHours < 1 || durationHours > 8) {
      return NextResponse.json({ error: "Booking duration must be between 1 and 8 hours" }, { status: 400 });
    }

    // Validate advance window (1 hour to 90 days ahead)
    const now = new Date();
    const minStart = new Date(now.getTime() + 60 * 60 * 1000); // 1 hour ahead
    const maxStart = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000); // 90 days ahead
    if (start < minStart || start > maxStart) {
      return NextResponse.json({ error: "Booking must be made between 1 hour and 90 days in advance" }, { status: 400 });
    }

    // Validate venue operating hours (08:00 to 22:00 local)
    const startHour = start.getUTCHours();
    const endHour = end.getUTCHours();
    if (startHour < 8 || endHour > 22 || (endHour === 22 && end.getUTCMinutes() > 0)) {
      return NextResponse.json({ error: "Booking must be within operating hours (08:00 - 22:00)" }, { status: 400 });
    }

    // Verify room exists and get its venue
    const room = await prisma.room.findUnique({ where: { id: roomId } });
    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }

    // Tenant isolation: if user is venue staff, ensure they have access
    if (auth.venueId && auth.venueId !== room.venueId) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 }); 
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // 1. Create the room booking hold
        const booking = await tx.booking.create({
          data: {
            userId: auth.userId,
            roomId,
            venueId: room.venueId,
            startTime: start,
            endTime: end,
            status: BookingStatus.HELD,
          },
        });

        // 2. Allocate equipment using SKIP LOCKED
        for (const eq of equipment) {
          const availableUnits = await tx.$queryRaw<{id: string}>[]`
            SELECT id FROM equipment_units 
            WHERE equipment_type_id = ${eq.equipmentTypeId}::uuid 
            AND NOT EXISTS (
              SELECT 1 FROM booking_line_items bli
              WHERE bli.equipment_unit_id = equipment_units.id 
              AND bli.status IN ('HELD', 'PENDING_PAYMENT', 'CONFIRMED')
              AND tstzrange(bli.start_time - interval '15 minutes', bli.end_time + interval '15 minutes', '[)') && tstzrange(${start}::timestamptz, ${end}::timestamptz, '[)')
            )
            FOR UPDATE SKIP LOCKED 
            LIMIT ${eq.quantity}
          `;

          if (availableUnits.length < eq.quantity) {
            throw new Error("INSUFFICIENT_EQUIPMENT");
          }

          // Insert BookingLineItem rows
          for (const unit of availableUnits) {
            await tx.bookingLineItem.create({
              data: {
                bookingId: booking.id,
                equipmentUnitId: unit.id,
                startTime: start,
                endTime: end,
                status: BookingStatus.HELD,
              }
            });
          }
        }

        // 3. Write AuditEvent
        await tx.auditEvent.create({
          data: {
            bookingId: booking.id,
            venueId: room.venueId,
            actorId: auth.userId,
            toState: BookingStatus.HELD,
            reason: "Hold created",
          },
        });

        return booking;
      });

      return NextResponse.json(result, { status: 201 });
    } catch (error: any) {
      if (error.code === "P2010" || error.code === "23P01" || error.message.includes("23P01") || error.message === "INSUFFICIENT_EQUIPMENT") {
        return NextResponse.json({ error: "Conflict: The requested room or equipment is unavailable." }, { status: 409 });
      }
      throw error; 
    }

  } catch (error) {
    console.error("Hold API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
