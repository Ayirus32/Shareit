import { NextResponse } from 'next/server';

export function GET(request: Request) {
	return NextResponse.redirect(new URL('/api/auth/linkedin/start', request.url));
}

export const POST = GET;