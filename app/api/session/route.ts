import { NextResponse } from 'next/server';
import { readLinkedInSessionFromCookiesAsync } from '../../../lib/linkedin-oauth';

export async function GET() {
  const session = await readLinkedInSessionFromCookiesAsync();
  return NextResponse.json({ session });
}
