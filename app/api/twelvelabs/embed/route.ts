import { NextResponse } from 'next/server';
import { createTwelveLabsEmbedding } from '../../../../lib/twelvelabs';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      summary?: string;
      transcript?: string;
      visualKeywords?: string[];
      tone?: string;
      intent?: string;
    };

    const result = await createTwelveLabsEmbedding({
      summary: body.summary ?? '',
      transcript: body.transcript ?? '',
      visualKeywords: Array.isArray(body.visualKeywords) ? body.visualKeywords : [],
      tone: body.tone,
      intent: body.intent
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Twelve Labs embed route failed', error);
    return NextResponse.json({ error: 'Failed to create Twelve Labs embedding.' }, { status: 500 });
  }
}