import { NextResponse } from 'next/server';
import { createLinkedInPost } from '../../../../lib/linkedin';
import { readLinkedInSessionFromCookiesAsync } from '../../../../lib/linkedin-oauth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const session = await readLinkedInSessionFromCookiesAsync();

  if (!session?.accessToken || !session.linkedInId) {
    return NextResponse.json({ error: 'Sign in with LinkedIn before publishing.' }, { status: 401 });
  }

  const body = (await request.json()) as {
    postText?: string;
    hashtags?: string[];
    suggestedTags?: string[];
  };

  if (!body.postText) {
    return NextResponse.json({ error: 'A post draft is required.' }, { status: 400 });
  }

  const result = await createLinkedInPost({
    accessToken: session.accessToken,
    linkedInId: session.linkedInId,
    postText: body.postText,
    hashtags: body.hashtags ?? [],
    suggestedTags: body.suggestedTags ?? []
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}