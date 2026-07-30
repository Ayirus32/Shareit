import { NextResponse } from 'next/server';
import { createLinkedInPost } from '../../../../lib/linkedin';
import { readLinkedInSessionFromCookiesAsync } from '../../../../lib/linkedin-oauth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const session = await readLinkedInSessionFromCookiesAsync();

  if (!session?.accessToken || !session.linkedInId) {
    return NextResponse.json({ error: 'Sign in with LinkedIn before publishing.' }, { status: 401 });
  }

  const formData = await request.formData();
  const postText = String(formData.get('postText') ?? '');
  const hashtags = JSON.parse(String(formData.get('hashtags') ?? '[]')) as string[];
  const suggestedTags = JSON.parse(String(formData.get('suggestedTags') ?? '[]')) as string[];
  const video = formData.get('video');

  if (!postText) {
    return NextResponse.json({ error: 'A post draft is required.' }, { status: 400 });
  }

  const videoFile = video instanceof File
    ? {
        name: video.name,
        mimeType: video.type,
        bytes: new Uint8Array(await video.arrayBuffer())
      }
    : undefined;

  const result = await createLinkedInPost({
    accessToken: session.accessToken,
    linkedInId: session.linkedInId,
    postText,
    hashtags,
    suggestedTags,
    videoFile
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}