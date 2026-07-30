import { NextResponse } from 'next/server';
import { cookieBaseOptions, linkedinAccessTokenCookie, linkedinProfileCookie, linkedinStateCookie } from '../../../../lib/linkedin-oauth';

export function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(linkedinAccessTokenCookie, '', { ...cookieBaseOptions(), maxAge: 0 });
  response.cookies.set(linkedinProfileCookie, '', { ...cookieBaseOptions(), maxAge: 0 });
  response.cookies.set(linkedinStateCookie, '', { ...cookieBaseOptions(), maxAge: 0 });
  return response;
}
