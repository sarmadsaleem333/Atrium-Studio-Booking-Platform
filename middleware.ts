import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { decrypt } from './lib/auth/session';

export async function middleware(request: NextRequest) {
  // Only protect API routes for now, exclude auth
  if (request.nextUrl.pathname.startsWith('/api/auth/')) {
    return NextResponse.next();
  }

  // Define venue-scoped resources based on the prompt instructions
  const isVenueScopedApi = request.nextUrl.pathname.startsWith('/api/venues/') || 
                           request.nextUrl.pathname.startsWith('/api/bookings') ||
                           request.nextUrl.pathname.startsWith('/api/rooms');

  if (request.nextUrl.pathname.startsWith('/api/')) {
    const sessionCookie = request.cookies.get('session')?.value;
    const session = await decrypt(sessionCookie);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-user-id', session.userId);
    requestHeaders.set('x-user-role', session.role);
    if (session.venueId) {
      requestHeaders.set('x-user-venue-id', session.venueId);
    }

    // Tenancy isolation pre-flight in middleware if possible:
    // If the URL contains a venue ID or requests venue-scoped data, 
    // the actual data filtering happens in the query layer (enforced by the handler).
    // Middleware attaches the verified context headers securely.

    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
