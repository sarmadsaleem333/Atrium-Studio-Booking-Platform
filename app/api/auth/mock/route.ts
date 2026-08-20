import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    const { role } = await req.json();

    let user = await prisma.user.findFirst({ where: { role } });
    if (!user) {
      // Create dummy user if missing
      user = await prisma.user.create({
        data: {
          email: `mock-${role.toLowerCase()}@test.com`,
          name: `Mock ${role}`,
          passwordHash: "dummy",
          role,
        },
      });
    }

    let venueId = null;
    if (role === "VENUE_ADMIN") {
      const venue = await prisma.venue.findFirst();
      if (venue) {
        venueId = venue.id;
      } else {
        const newVenue = await prisma.venue.create({
          data: { name: "Mock Venue", city: "Mock City" },
        });
        venueId = newVenue.id;
      }
    }

    await createSession(user.id, user.role, venueId);
    return NextResponse.json({ success: true, role, userId: user.id, venueId });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to mock auth" }, { status: 500 });
  }
}
