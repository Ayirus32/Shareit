import { NextResponse } from 'next/server';
import { cookieBaseOptions, getAppUrl, getLinkedInRedirectUri, isLinkedInConfigured, linkedinAccessTokenCookie, linkedinProfileCookie, linkedinStateCookie } from '../../../../../lib/linkedin-oauth';

export const runtime = 'nodejs';

async function loadLinkedInProfile(accessToken: string) {
  const [userInfoResponse, profileResponse, emailResponse] = await Promise.all([
    fetch('https://api.linkedin.com/v2/userinfo', {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }),
    fetch('https://api.linkedin.com/v2/me', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0'
      }
    }),
    fetch('https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0'
      }
    })
  ]);

  const userInfo = userInfoResponse.ok
    ? ((await userInfoResponse.json()) as {
        sub?: string;
        name?: string;
        given_name?: string;
        family_name?: string;
        email?: string;
      })
    : {};
  const profile = profileResponse.ok ? ((await profileResponse.json()) as { id?: string; localizedFirstName?: string; localizedLastName?: string }) : {};
  const emailPayload = emailResponse.ok ? ((await emailResponse.json()) as { elements?: Array<{ 'handle~'?: { emailAddress?: string } }> }) : {};
  const email = userInfo.email ?? emailPayload.elements?.[0]?.['handle~']?.emailAddress;
  const userInfoName = userInfo.name ?? [userInfo.given_name, userInfo.family_name].filter(Boolean).join(' ').trim();
  const profileName = [profile.localizedFirstName, profile.localizedLastName].filter(Boolean).join(' ').trim();
  const name = userInfoName || profileName || 'LinkedIn user';

  return {
    linkedInId: userInfo.sub ?? profile.id,
    name,
    email
  };
}

export async function GET(request: Request) {
  const appUrl = getAppUrl();

  if (!isLinkedInConfigured()) {
    return NextResponse.redirect(new URL('/', appUrl));
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    return NextResponse.redirect(new URL(`/?oauthError=${encodeURIComponent(error)}`, appUrl));
  }

  if (!code || !state) {
    return NextResponse.redirect(new URL('/?oauthError=missing_code', appUrl));
  }

  const expectedState = request.headers.get('cookie')?.match(new RegExp(`${linkedinStateCookie}=([^;]+)`))?.[1];
  if (!expectedState || expectedState !== state) {
    return NextResponse.redirect(new URL('/?oauthError=state_mismatch', appUrl));
  }

  const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: getLinkedInRedirectUri(),
      client_id: process.env.LINKEDIN_CLIENT_ID ?? '',
      client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? ''
    })
  });

  if (!tokenResponse.ok) {
    return NextResponse.redirect(new URL('/?oauthError=token_exchange_failed', appUrl));
  }

  const tokenPayload = (await tokenResponse.json()) as { access_token?: string };
  if (!tokenPayload.access_token) {
    return NextResponse.redirect(new URL('/?oauthError=missing_access_token', appUrl));
  }

  const profile = await loadLinkedInProfile(tokenPayload.access_token);
  const response = NextResponse.redirect(new URL('/', appUrl));

  response.cookies.set(linkedinAccessTokenCookie, tokenPayload.access_token, {
    ...cookieBaseOptions(),
    maxAge: 60 * 60 * 24 * 30
  });
  response.cookies.set(
    linkedinProfileCookie,
    JSON.stringify({
      linkedInId: profile.linkedInId,
      name: profile.name,
      email: profile.email
    }),
    {
      ...cookieBaseOptions(),
      maxAge: 60 * 60 * 24 * 30
    }
  );
  response.cookies.delete(linkedinStateCookie);

  return response;
}
