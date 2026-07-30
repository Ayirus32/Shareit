import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';

export type LinkedInSession = {
  accessToken: string;
  linkedInId?: string;
  name?: string;
  email?: string;
};

export const linkedinAccessTokenCookie = 'shareio_linkedin_access_token';
export const linkedinProfileCookie = 'shareio_linkedin_profile';
export const linkedinStateCookie = 'shareio_linkedin_state';

export function isLinkedInConfigured() {
  return Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET && process.env.APP_URL);
}

export function getAppUrl() {
  return process.env.APP_URL ?? 'http://localhost:3000';
}

export function getLinkedInRedirectUri() {
  return `${getAppUrl()}/api/auth/linkedin/callback`;
}

export function createLinkedInState() {
  return randomBytes(24).toString('hex');
}

export function buildLinkedInAuthorizationUrl(state: string) {
  const url = new URL('https://www.linkedin.com/oauth/v2/authorization');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', process.env.LINKEDIN_CLIENT_ID ?? '');
  url.searchParams.set('redirect_uri', getLinkedInRedirectUri());
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'r_liteprofile r_emailaddress w_member_social');
  return url;
}

export function readLinkedInSessionFromCookies() {
  return readLinkedInSessionFromCookiesAsync();
}

export async function readLinkedInSessionFromCookiesAsync() {
  const store = await cookies();
  const accessToken = store.get(linkedinAccessTokenCookie)?.value;
  const profileRaw = store.get(linkedinProfileCookie)?.value;

  if (!accessToken) {
    return null;
  }

  let profile: Partial<LinkedInSession> = {};
  if (profileRaw) {
    try {
      profile = JSON.parse(profileRaw) as Partial<LinkedInSession>;
    } catch {
      profile = {};
    }
  }

  return {
    accessToken,
    linkedInId: profile.linkedInId,
    name: profile.name,
    email: profile.email
  } satisfies LinkedInSession;
}

export function cookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/'
  };
}
