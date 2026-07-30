import { createReadStream } from 'node:fs';
import { TwelveLabs } from 'twelvelabs-js';

type AnalyzeVideoInput = {
  filePath: string;
  fileName: string;
  tone: string;
  intent: string;
  connectionNames: string;
};

type BuildEmbeddingInput = {
  summary: string;
  transcript: string;
  visualKeywords: string[];
  tone?: string;
  intent?: string;
};

export type TwelveLabsAnalysisPayload = {
  source: 'adapter';
  summary: string;
  transcript: string;
  detectedNames: string[];
  emotions: string[];
  visualKeywords: string[];
  raw: unknown;
};

export type TwelveLabsEmbeddingPayload = {
  source: 'adapter';
  fingerprint: string;
  vectorPreview: number[];
  raw: unknown;
};

function getClient() {
  const apiKey = process.env.TWELVE_LABS_API_KEY;

  if (!apiKey) {
    throw new Error('TWELVE_LABS_API_KEY is not configured.');
  }

  return new TwelveLabs({ apiKey });
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForAssetReady(client: TwelveLabs, assetId: string) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const asset = await client.assets.retrieve(assetId);

    if (asset.status === 'ready') {
      return asset;
    }

    if (asset.status === 'failed') {
      throw new Error(`Twelve Labs asset processing failed for ${assetId}.`);
    }

    await delay(5000);
  }

  throw new Error(`Timed out waiting for Twelve Labs asset ${assetId} to become ready.`);
}

async function uploadAssetFromFile(client: TwelveLabs, input: AnalyzeVideoInput) {
  const asset = await client.assets.create({
    method: 'direct',
    file: createReadStream(input.filePath),
    filename: input.fileName
  });

  if (!asset.id) {
    throw new Error('Twelve Labs did not return an asset ID.');
  }

  if (asset.status === 'ready') {
    return asset.id;
  }

  await waitForAssetReady(client, asset.id);
  return asset.id;
}

function buildAnalysisPrompt(input: AnalyzeVideoInput) {
  return [
    'Analyze this video for a LinkedIn publishing workflow.',
    `Desired tone: ${input.tone}.`,
    `Creative direction: ${input.intent || 'Create a polished LinkedIn post.'}`,
    input.connectionNames ? `Connection names to look for: ${input.connectionNames}.` : 'No connection names were provided.',
    'Return a concise but concrete structured analysis describing what happens in the video.',
    'Prefer exact observed moments, visible themes, spoken content, and audience-relevant insights over generic wording.'
  ].join(' ');
}

function buildResponseSchema() {
  return {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      transcript: { type: 'string' },
      detectedNames: {
        type: 'array',
        items: { type: 'string' }
      },
      emotions: {
        type: 'array',
        items: { type: 'string' }
      },
      visualKeywords: {
        type: 'array',
        items: { type: 'string' }
      }
    }
  };
}

export async function analyzeVideoWithTwelveLabs(input: AnalyzeVideoInput): Promise<TwelveLabsAnalysisPayload> {
  const client = getClient();
  const assetId = await uploadAssetFromFile(client, input);

  const result = await client.analyze({
    modelName: 'pegasus1.2',
    video: {
      type: 'asset_id',
      assetId
    },
    prompt: buildAnalysisPrompt(input),
    responseFormat: {
      type: 'json_schema',
      jsonSchema: buildResponseSchema()
    },
    maxTokens: 1200
  });

  const rawText = result.data ?? '{}';
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const summary = typeof parsed.summary === 'string' ? parsed.summary : '';
  const transcript = typeof parsed.transcript === 'string' ? parsed.transcript : '';

  return {
    source: 'adapter',
    summary: summary || `${input.fileName} analyzed with Twelve Labs.`,
    transcript: transcript || `No transcript text returned for ${input.fileName}.`,
    detectedNames: toStringArray(parsed.detectedNames).slice(0, 8),
    emotions: toStringArray(parsed.emotions).slice(0, 8),
    visualKeywords: toStringArray(parsed.visualKeywords).slice(0, 12),
    raw: {
      assetId,
      response: result,
      parsed
    }
  };
}

function buildEmbeddingInputText(input: BuildEmbeddingInput) {
  return [
    input.summary,
    input.transcript,
    input.visualKeywords.length > 0 ? `Visual keywords: ${input.visualKeywords.join(', ')}` : '',
    input.tone ? `Tone: ${input.tone}` : '',
    input.intent ? `Creative direction: ${input.intent}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

export async function createTwelveLabsEmbedding(input: BuildEmbeddingInput): Promise<TwelveLabsEmbeddingPayload> {
  const client = getClient();
  const inputText = buildEmbeddingInputText(input);

  const response = await client.embed.v2.create({
    inputType: 'text',
    modelName: 'marengo3.0',
    text: {
      inputText
    }
  });

  const vector = response.data.find((entry) => Array.isArray(entry.embedding) && entry.embedding.length > 0)?.embedding ?? [];
  const vectorPreview = vector.slice(0, 12);

  return {
    source: 'adapter',
    fingerprint: vectorPreview.length > 0 ? vectorPreview.map((value) => value.toFixed(3)).join(', ') : 'twelvelabs-empty-vector',
    vectorPreview,
    raw: {
      inputText,
      response
    }
  };
}