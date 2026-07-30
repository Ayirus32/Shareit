import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { analyzeVideoFile } from '../../../lib/analysis';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const tone = String(formData.get('tone') ?? 'confident');
    const intent = String(formData.get('intent') ?? '');
    const connectionNames = String(formData.get('connectionNames') ?? '');
    const files = formData.getAll('videos').filter((entry): entry is File => entry instanceof File);

    if (files.length === 0) {
      return NextResponse.json({ error: 'Upload at least one video.' }, { status: 400 });
    }

    const uploadDir = path.join(process.cwd(), 'tmp', 'uploads');
    await mkdir(uploadDir, { recursive: true });

    const results = [] as Awaited<ReturnType<typeof analyzeVideoFile>>[];

    for (const file of files) {
      const filePath = path.join(uploadDir, `${Date.now()}-${file.name}`.replaceAll(/\s+/g, '-'));
      const bytes = Buffer.from(await file.arrayBuffer());
      await writeFile(filePath, bytes);

      results.push(
        await analyzeVideoFile({
          filePath,
          fileName: file.name,
          mimeType: file.type,
          tone,
          intent,
          connectionNames
        })
      );
    }

    return NextResponse.json({
      results,
      notes: [
        'Twelve Labs integration is routed through a configurable adapter so you can point it at your exact API or proxy.',
        'OpenAI captions are generated from the combined video analysis and your tone preferences.'
      ]
    });
  } catch (error) {
    console.error('Analyze route failed', error);
    return NextResponse.json({ error: 'Failed to analyze videos.' }, { status: 500 });
  }
}