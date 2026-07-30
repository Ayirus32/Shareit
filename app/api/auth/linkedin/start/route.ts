import { NextResponse } from 'next/server';
import { buildLinkedInAuthorizationUrl, createLinkedInState, cookieBaseOptions, linkedinStateCookie, isLinkedInConfigured } from '../../../../../lib/linkedin-oauth';

export function GET(request: Request) {
  if (!isLinkedInConfigured()) {
    return NextResponse.json(
      { error: 'LinkedIn OAuth is not configured. Set LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, and APP_URL.' },
      { status: 400 }
    );
  }

  const state = createLinkedInState();
  const response = NextResponse.redirect(buildLinkedInAuthorizationUrl(state));
  response.cookies.set(linkedinStateCookie, state, {
    ...cookieBaseOptions(),
    maxAge: 60 * 10
  });

  return response;
}
