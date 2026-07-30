import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { analyzeVideoWithTwelveLabs } from '../../../../lib/twelvelabs';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('video');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'A single video file is required.' }, { status: 400 });
    }

    const uploadDir = path.join(process.cwd(), 'tmp', 'twelvelabs');
    await mkdir(uploadDir, { recursive: true });

    const filePath = path.join(uploadDir, `${Date.now()}-${file.name}`.replaceAll(/\s+/g, '-'));
    const bytes = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, bytes);

    const result = await analyzeVideoWithTwelveLabs({
      filePath,
      fileName: file.name,
      tone: String(formData.get('tone') ?? 'confident'),
      intent: String(formData.get('intent') ?? ''),
      connectionNames: String(formData.get('connectionNames') ?? '')
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Twelve Labs analyze route failed', error);
    return NextResponse.json({ error: 'Failed to analyze with Twelve Labs.' }, { status: 500 });
  }
}