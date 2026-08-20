import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (auth.role !== "VENUE_ADMIN" || !auth.venueId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { name, description, unitCount } = await req.json();
    if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

    const eqType = await prisma.equipmentType.create({
      data: {
        name,
        description: description || null,
        venueId: auth.venueId,
        units: {
          create: Array.from({ length: unitCount || 1 }, (_, i) => ({
            serialNumber: `${name.substring(0, 3).toUpperCase()}-${Date.now()}-${i + 1}`,
          })),
        },
      },
    });

    return NextResponse.json(eqType, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
