import { NextResponse } from 'next/server';
import { getAppUrl } from '../../../../../lib/linkedin-oauth';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const target = new URL('/api/auth/linkedin/callback', getAppUrl());

  for (const [key, value] of incoming.searchParams.entries()) {
    target.searchParams.append(key, value);
  }

  return NextResponse.redirect(target);
}
