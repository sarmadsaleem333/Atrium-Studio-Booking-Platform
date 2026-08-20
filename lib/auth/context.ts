import { headers } from 'next/headers';
import { Role } from '@prisma/client';

export type AuthContext = {
  userId: string;
  role: Role;
  venueId: string | null;
};

/**
 * Reads the auth context injected by middleware (x-user-* headers).
 * Throws if unauthenticated — API routes that call this are protected by middleware.
 */
export async function getAuthContext(): Promise<AuthContext> {
  const headerStore = await headers();
  const userId = headerStore.get('x-user-id');
  const role = headerStore.get('x-user-role') as Role;
  const venueId = headerStore.get('x-user-venue-id') ?? null;

  if (!userId || !role) {
    throw new Error('Unauthenticated request reached getAuthContext');
  }

  return { userId, role, venueId };
}

/**
 * Returns a Prisma `where` clause fragment that enforces tenant isolation.
 */
export function withTenantIsolation(context: AuthContext) {
  if (context.role === Role.VENUE_ADMIN || context.role === Role.VENUE_STAFF) {
    if (!context.venueId) throw new Error('Venue staff has no assigned venue');
    return { venueId: context.venueId };
  }
  if (context.role === Role.CUSTOMER) {
    return { userId: context.userId };
  }
  return {};
}

export function assertTenantAccess(context: AuthContext, targetVenueId: string): boolean {
  if (context.role === Role.VENUE_ADMIN || context.role === Role.VENUE_STAFF) {
    return context.venueId === targetVenueId;
  }
  return true;
}
