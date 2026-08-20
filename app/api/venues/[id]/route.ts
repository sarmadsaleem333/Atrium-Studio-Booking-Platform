import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db';
import { getAuthContext, assertTenantAccess } from '../../../../lib/auth/context';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const context = await getAuthContext();
    const { id } = await params;

    // Enforce Tenant Isolation: Prevent VENUE_ADMIN/STAFF from accessing other venues
    if (!assertTenantAccess(context, id)) {
      return NextResponse.json({ error: 'Not Found' }, { status: 404 }); 
      // 404 rather than 403 prevents leaking the existence of other venues' UUIDs
    }

    const venue = await prisma.venue.findUnique({
      where: { id },
      include: { rooms: true }
    });

    if (!venue) {
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    return NextResponse.json(venue);
  } catch (error) {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
