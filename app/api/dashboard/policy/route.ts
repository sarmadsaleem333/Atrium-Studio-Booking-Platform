import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthContext } from "@/lib/auth/context";
import { z } from "zod";

export async function PUT(req: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth || auth.role !== "VENUE_ADMIN" || !auth.venueId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await req.json();
    const current = await prisma.cancellationPolicy.findFirst({
      where: { venueId: auth.venueId },
      orderBy: { version: 'desc' }
    });

    const newVersion = (current?.version || 0) + 1;

    const newPolicy = await prisma.cancellationPolicy.create({
      data: {
        venueId: auth.venueId,
        name: "Standard Policy",
        version: newVersion,
        rules: body // assuming valid from client for demo
      }
    });

    return NextResponse.json(newPolicy, { status: 200 });
  } catch (error) {
    console.error("Dashboard Policy Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
