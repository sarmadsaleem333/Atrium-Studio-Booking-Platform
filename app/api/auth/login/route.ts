import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db';
import { createSession } from '../../../../lib/auth/session';
import bcrypt from 'bcryptjs';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);

    if (!isValid) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Set HttpOnly cookie session
    await createSession(user.id, user.role, user.venueId);

    return NextResponse.json({
      id: user.id,
      email: user.email,
      role: user.role,
      venueId: user.venueId
    });
  } catch (error) {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
