import { headers } from 'next/headers';
import { Role } from '@prisma/client';

export type AuthContext = {
  userId: string;
  role: Role;
  venueId: string | null;
};

export async function getAuthContext(): Promise<AuthContext> {
  const headerStore = await headers();
  const userId = headerStore.get('x-user-id');
  const role = headerStore.get('x-user-role') as Role;
  const venueId = headerStore.get('x-user-venue-id');

  if (!userId || !role) {
    throw new Error('Unauthenticated request reached getAuthContext');
  }

  return { userId, role, venueId };
}

/**
 * Returns a Prisma `where` clause fragment that enforces tenant isolation.
 * VENUE_ADMIN and VENUE_STAFF are strictly isolated to their assigned venue.
 * PLATFORM_ADMIN can access any venue (unless explicitly scoped elsewhere).
 * CUSTOMER scoping depends on the resource (they own their bookings, not venues),
 * but for venue queries, they can read any active venue.
 */
export function withTenantIsolation(context: AuthContext) {
  if (context.role === Role.VENUE_ADMIN || context.role === Role.VENUE_STAFF) {
    if (!context.venueId) {
      throw new Error('Venue staff has no assigned venue');
    }
    return { venueId: context.venueId };
  }
  
  if (context.role === Role.CUSTOMER) {
    // Customers isolate by their own userId for personal data
    return { userId: context.userId };
  }

  // PLATFORM_ADMIN gets no implicit venue filter (can see all)
  return {};
}

/**
 * Validates access to a specific target Venue UUID.
 * Useful for singleton checks like `GET /api/venues/[id]`
 */
export function assertTenantAccess(context: AuthContext, targetVenueId: string) {
  if (context.role === Role.VENUE_ADMIN || context.role === Role.VENUE_STAFF) {
    if (context.venueId !== targetVenueId) {
      return false; // Will trigger 403 or 404
    }
  }
  return true;
}
