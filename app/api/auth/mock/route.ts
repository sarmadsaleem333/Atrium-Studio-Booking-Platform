import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";
import { prisma } from "@/lib/db";

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "supersecret");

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
          role
        }
      });
    }

    let venueId = null;
    if (role === "VENUE_ADMIN") {
      const venue = await prisma.venue.findFirst();
      if (venue) {
        venueId = venue.id;
      } else {
        const newVenue = await prisma.venue.create({ data: { name: "Mock Venue", city: "Mock City" } });
        venueId = newVenue.id;
      }
    }

    const token = await new SignJWT({
      userId: user.id,
      role: user.role,
      venueId: venueId
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("24h")
      .sign(JWT_SECRET);

    const response = NextResponse.json({ success: true, role, userId: user.id, venueId });
    response.cookies.set("auth_token", token, { httpOnly: true, path: "/" });

    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to mock auth" }, { status: 500 });
  }
}
