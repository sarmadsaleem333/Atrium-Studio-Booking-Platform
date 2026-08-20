import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";

const policySchema = z.object({
  tiers: z.array(z.object({
    thresholdHours: z.number().min(0),
    roomRefundPercent: z.number().min(0).max(100),
    equipmentRefundPercent: z.number().min(0).max(100),
  })).min(1)
});

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await getAuthContext();
    if (auth.role !== "VENUE_ADMIN" || auth.venueId !== id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = policySchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: "Invalid payload", details: parseResult.error.format() }, { status: 400 });
    }

    const current = await prisma.cancellationPolicy.findFirst({
      where: { venueId: id },
      orderBy: { version: 'desc' }
    });

    const newVersion = (current?.version || 0) + 1;

    const newPolicy = await prisma.cancellationPolicy.create({
      data: {
        venueId: id,
        name: "Standard Policy",
        version: newVersion,
        rules: parseResult.data
      }
    });

    return NextResponse.json(newPolicy, { status: 200 });
  } catch (error) {
    console.error("Cancellation Policy Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
