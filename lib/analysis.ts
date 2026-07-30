import { readFile } from 'node:fs/promises';
import OpenAI from 'openai';
import { analyzeVideoWithTwelveLabs, createTwelveLabsEmbedding } from './twelvelabs';

type AnalysisInput = {
  filePath: string;
  fileName: string;
  mimeType?: string;
  tone: string;
  intent: string;
  connectionNames: string;
};

type TwelveLabsContext = {
  source: 'adapter' | 'fallback';
  summary: string;
  transcript: string;
  detectedNames: string[];
  emotions: string[];
  visualKeywords: string[];
  raw: unknown;
};

type TwelveLabsEmbedding = {
  source: 'adapter' | 'fallback';
  fingerprint: string;
  vectorPreview: number[];
  raw: unknown;
};

type PipelineStep = {
  id: 'twelveLabsAnalysis' | 'twelveLabsEmbedding' | 'openAiGeneration';
  title: string;
  status: 'completed' | 'skipped' | 'failed';
  detail: string;
  data?: unknown;
};

export type AnalysisResult = {
  fileName: string;
  summary: string;
  transcript: string;
  emotions: string[];
  captions: string[];
  hashtags: string[];
  suggestedTags: string[];
  detectedNames: string[];
  linkedInDraft: string;
  embeddingFingerprint: string;
  twelveLabs: TwelveLabsContext;
  twelveLabsEmbedding: TwelveLabsEmbedding;
  pipeline: PipelineStep[];
};

function parseNameList(raw: string) {
  return raw
    .split(/[\n,]/)
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function fallbackHashtags(fileName: string, tone: string, intent: string, summary: string, visualKeywords: string[], emotions: string[]) {
  const tokens = [fileName, tone, intent, summary, visualKeywords.join(' '), emotions.join(' ')]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2);

  const skip = new Set([
    'with',
    'from',
    'this',
    'that',
    'video',
    'looks',
    'like',
    'your',
    'post',
    'create',
    'shareable',
    'aligned'
  ]);

  const core = Array.from(new Set(tokens.filter((word) => !skip.has(word)))).slice(0, 8);

  return core.map((word) => `#${word}`);
}

function buildFallbackStory(summary: string, transcript: string, intent: string, tone: string, visualKeywords: string[]) {
  const keywordLine = visualKeywords.length > 0 ? `Key themes: ${visualKeywords.slice(0, 4).join(', ')}.` : '';
  const transcriptLine = transcript && transcript.length > 18 ? `Notable moment: ${transcript.slice(0, 180).trim()}` : '';
  const intentLine = intent ? `Goal: ${intent}` : '';
  const toneLine = `Tone: ${tone}.`;

  return [summary, keywordLine, intentLine, toneLine, transcriptLine].filter(Boolean).join(' ');
}

function fallbackCaptions(summary: string, tone: string, visualKeywords: string[], intent: string) {
  const hookKeywords = visualKeywords.slice(0, 2).join(' and ');
  const hook = hookKeywords ? `What happens when ${hookKeywords} meet a ${tone} narrative?` : `A ${tone} story with practical takeaways.`;
  const insight = `${summary}`;
  const cta = intent ? `Built for: ${intent}` : 'Would you share this approach with your team?';

  return [
    hook,
    insight,
    cta
  ];
}

function extractJson(text: string) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);

  if (fenced?.[1]) {
    return JSON.parse(fenced[1]);
  }

  return JSON.parse(trimmed);
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function toStringList(value: unknown) {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  if (typeof value === 'string') {
    return value
      .split(/\r?\n|[,;•]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [] as string[];
}

function toNumberArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as number[];
  }

  return value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
}

async function getTwelveLabsEmbedding(input: AnalysisInput, context: TwelveLabsContext): Promise<TwelveLabsEmbedding> {
  const endpoint = process.env.TWELVE_LABS_EMBEDDING_ENDPOINT;

  if (!endpoint) {
    if (process.env.TWELVE_LABS_API_KEY) {
      return createTwelveLabsEmbedding({
        summary: context.summary,
        transcript: context.transcript,
        visualKeywords: context.visualKeywords,
        tone: input.tone,
        intent: input.intent
      });
    }

    return {
      source: 'fallback',
      fingerprint: 'twelvelabs-embedding-unavailable',
      vectorPreview: [],
      raw: {
        reason: 'TWELVE_LABS_EMBEDDING_ENDPOINT is not configured.'
      }
    };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.TWELVE_LABS_API_KEY ?? ''}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      fileName: input.fileName,
      tone: input.tone,
      intent: input.intent,
      summary: context.summary,
      transcript: context.transcript,
      visualKeywords: context.visualKeywords
    })
  });

  if (!response.ok) {
    throw new Error(`Twelve Labs embedding request failed with status ${response.status}.`);
  }

  const rawPayload = (await response.json()) as Record<string, unknown>;
  const directVector = toNumberArray(rawPayload.embedding);
  const nestedVector = toNumberArray((rawPayload.data as Record<string, unknown> | undefined)?.embedding);
  const vector = directVector.length > 0 ? directVector : nestedVector;
  const vectorPreview = vector.slice(0, 12);
  const fingerprint = vectorPreview.length > 0 ? vectorPreview.map((value) => value.toFixed(3)).join(', ') : 'twelvelabs-empty-vector';

  return {
    source: 'adapter',
    fingerprint,
    vectorPreview,
    raw: rawPayload
  };
}

async function getTwelveLabsContext(input: AnalysisInput): Promise<TwelveLabsContext> {
  const endpoint = process.env.TWELVE_LABS_ANALYSIS_ENDPOINT;

  if (!endpoint) {
    if (process.env.TWELVE_LABS_API_KEY) {
      return analyzeVideoWithTwelveLabs(input);
    }

    const fallbackSummary = `${input.fileName} visual narrative ready for a ${input.tone} LinkedIn story.`;

    return {
      source: 'fallback',
      summary: fallbackSummary,
      transcript: `${input.fileName} was uploaded successfully and is ready for Twelve Labs integration.`,
      detectedNames: parseNameList(input.connectionNames).slice(0, 2),
      emotions: [input.tone],
      visualKeywords: [input.fileName.replace(/\.[^.]+$/, ''), 'story', 'insight'],
      raw: {
        reason: 'TWELVE_LABS_ANALYSIS_ENDPOINT is not configured.'
      }
    };
  }

  const fileBytes = await readFile(input.filePath);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.TWELVE_LABS_API_KEY ?? ''}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      fileName: input.fileName,
      mimeType: input.mimeType,
      tone: input.tone,
      intent: input.intent,
      connectionNames: input.connectionNames,
      payloadSize: fileBytes.byteLength
    })
  });

  if (!response.ok) {
    throw new Error(`Twelve Labs request failed with status ${response.status}.`);
  }

  const rawPayload = (await response.json()) as Record<string, unknown>;
  const summary = typeof rawPayload.summary === 'string' ? rawPayload.summary : '';
  const transcript = typeof rawPayload.transcript === 'string' ? rawPayload.transcript : '';

  return {
    source: 'adapter',
    summary: summary || `${input.fileName} analysis received from Twelve Labs adapter.`,
    transcript: transcript || `No transcript text returned for ${input.fileName}.`,
    detectedNames: toStringArray(rawPayload.detectedNames),
    emotions: toStringArray(rawPayload.emotions),
    visualKeywords: toStringArray(rawPayload.visualKeywords),
    raw: rawPayload
  };
}

export async function analyzeVideoFile(input: AnalysisInput): Promise<AnalysisResult> {
  const openaiKey = process.env.OPENAI_API_KEY;
  const openai = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null;
  const twelveLabs = await getTwelveLabsContext(input);
  const pipeline: PipelineStep[] = [
    {
      id: 'twelveLabsAnalysis',
      title: 'Analyze video with Twelve Labs',
      status: 'completed',
      detail: `Received ${twelveLabs.source} analysis with ${twelveLabs.visualKeywords.length} visual keywords.`,
      data: {
        source: twelveLabs.source,
        summary: twelveLabs.summary,
        emotions: twelveLabs.emotions,
        visualKeywords: twelveLabs.visualKeywords
      }
    }
  ];

  let twelveLabsEmbedding: TwelveLabsEmbedding = {
    source: 'fallback',
    fingerprint: 'twelvelabs-embedding-unavailable',
    vectorPreview: [],
    raw: { reason: 'Embedding generation not started.' }
  };

  try {
    twelveLabsEmbedding = await getTwelveLabsEmbedding(input, twelveLabs);
    pipeline.push({
      id: 'twelveLabsEmbedding',
      title: 'Generate Twelve Labs embedding',
      status: twelveLabsEmbedding.source === 'adapter' ? 'completed' : 'skipped',
      detail:
        twelveLabsEmbedding.source === 'adapter'
          ? `Embedding vector generated with ${twelveLabsEmbedding.vectorPreview.length} preview values.`
          : 'Embedding endpoint not configured; continuing without Twelve Labs vector.',
      data: {
        source: twelveLabsEmbedding.source,
        fingerprint: twelveLabsEmbedding.fingerprint,
        vectorPreview: twelveLabsEmbedding.vectorPreview
      }
    });
  } catch (error) {
    pipeline.push({
      id: 'twelveLabsEmbedding',
      title: 'Generate Twelve Labs embedding',
      status: 'failed',
      detail: error instanceof Error ? error.message : 'Embedding generation failed.',
      data: { source: 'adapter' }
    });
  }

  const matchingConnections = parseNameList(input.connectionNames);
  const detectedNames = Array.from(new Set([...(twelveLabs.detectedNames ?? []), ...matchingConnections.slice(0, 2)]));
  const embeddingSeed = `${input.fileName}\n${input.tone}\n${input.intent}\n${twelveLabs.summary ?? ''}\n${twelveLabs.transcript ?? ''}\n${twelveLabsEmbedding.fingerprint}`;

  let generated = {
    summary: twelveLabs.summary || input.intent || `${input.fileName} story ready for LinkedIn.`,
    transcript: twelveLabs.transcript || `Transcript unavailable for ${input.fileName}.`,
    emotions: twelveLabs.emotions.length > 0 ? twelveLabs.emotions : [input.tone],
    captions: fallbackCaptions(twelveLabs.summary || input.intent, input.tone, twelveLabs.visualKeywords, input.intent),
    hashtags: fallbackHashtags(input.fileName, input.tone, input.intent, twelveLabs.summary, twelveLabs.visualKeywords, twelveLabs.emotions),
    linkedInDraft: buildFallbackStory(
      twelveLabs.summary || `${input.fileName} story ready for LinkedIn.`,
      twelveLabs.transcript,
      input.intent,
      input.tone,
      twelveLabs.visualKeywords
    )
  };

  const fallbackResult = (embeddingFingerprint: string) => ({
    fileName: input.fileName,
    ...generated,
    suggestedTags: detectedNames,
    detectedNames,
    embeddingFingerprint,
    twelveLabs,
    twelveLabsEmbedding,
    pipeline
  });

  if (openai) {
    const fingerprint = twelveLabsEmbedding.fingerprint;

    try {
      const completion = await openai.chat.completions.create({
        model: process.env.OPENAI_TEXT_MODEL ?? 'gpt-4o-mini',
        temperature: 0.7,
        messages: [
          {
            role: 'system',
            content:
              'You create LinkedIn captions from video analysis. Return strict JSON with keys summary, transcript, emotions, captions, hashtags, linkedInDraft, and suggestedTags. Keep captions concise and practical. Hashtags should be popular but relevant. Limit suggestedTags to names from the provided connection list or detected names.'
          },
          {
            role: 'user',
            content: JSON.stringify(
              {
                tone: input.tone,
                intent: input.intent,
                detectedNames,
                connectionNames: matchingConnections,
                twelveLabs,
                twelveLabsEmbedding,
                embeddingFingerprint: fingerprint
              },
              null,
              2
            )
          }
        ]
      });

      const text = completion.choices[0]?.message?.content;
      if (text) {
        const parsed = extractJson(text) as Partial<typeof generated> & { suggestedTags?: string[] };
        const parsedEmotions = toStringList(parsed.emotions);
        const parsedCaptions = toStringList(parsed.captions);
        const parsedHashtags = toStringList(parsed.hashtags);
        const parsedSuggestedTags = toStringList(parsed.suggestedTags);

        generated = {
          summary: parsed.summary ?? generated.summary,
          transcript: parsed.transcript ?? generated.transcript,
          emotions: parsedEmotions.length > 0 ? parsedEmotions.slice(0, 8) : generated.emotions,
          captions: parsedCaptions.length > 0 ? parsedCaptions.slice(0, 4) : generated.captions,
          hashtags: parsedHashtags.length > 0 ? parsedHashtags.slice(0, 8) : generated.hashtags,
          linkedInDraft: parsed.linkedInDraft ?? generated.linkedInDraft
        };

        return {
          fileName: input.fileName,
          ...generated,
          suggestedTags: (parsedSuggestedTags.length > 0 ? parsedSuggestedTags : detectedNames).slice(0, 8),
          detectedNames,
          embeddingFingerprint: fingerprint,
          twelveLabs,
          twelveLabsEmbedding,
          pipeline: [
            ...pipeline,
            {
              id: 'openAiGeneration',
              title: 'Generate story, captions, and hashtags with OpenAI',
              status: 'completed',
              detail: 'OpenAI returned structured JSON for the final draft.',
              data: {
                model: process.env.OPENAI_TEXT_MODEL ?? 'gpt-4o-mini',
                embeddingFingerprint: fingerprint
              }
            }
          ]
        };
      }
    } catch {
      pipeline.push({
        id: 'openAiGeneration',
        title: 'Generate story, captions, and hashtags with OpenAI',
        status: 'failed',
        detail: 'OpenAI generation failed; using deterministic fallback output.',
        data: {
          model: process.env.OPENAI_TEXT_MODEL ?? 'gpt-4o-mini'
        }
      });
    }

    return fallbackResult(fingerprint);
  }

  pipeline.push({
    id: 'openAiGeneration',
    title: 'Generate story, captions, and hashtags with OpenAI',
    status: 'skipped',
    detail: 'OPENAI_API_KEY is missing or invalid; used deterministic fallback output.',
    data: {
      model: process.env.OPENAI_TEXT_MODEL ?? 'gpt-4o-mini'
    }
  });

  return fallbackResult(twelveLabsEmbedding.fingerprint || 'openai-disabled');
}