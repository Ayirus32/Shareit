import { readFile } from 'node:fs/promises';
import OpenAI from 'openai';

type AnalysisInput = {
  filePath: string;
  fileName: string;
  mimeType?: string;
  tone: string;
  intent: string;
  connectionNames: string;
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
};

function parseNameList(raw: string) {
  return raw
    .split(/[\n,]/)
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function fallbackHashtags(fileName: string, tone: string, intent: string) {
  const tokens = [fileName, tone, intent]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 3);

  return Array.from(new Set(tokens)).slice(0, 6).map((word) => `#${word}`);
}

function fallbackCaptions(summary: string, tone: string) {
  return [
    `${summary} ${tone}`,
    `A ${tone} take on what this video captures.`,
    `The story here is simple: ${summary.toLowerCase()}`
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

async function getTwelveLabsContext(input: AnalysisInput) {
  const endpoint = process.env.TWELVE_LABS_ANALYSIS_ENDPOINT;

  if (!endpoint) {
    return {
      summary: `${input.fileName} looks like a ${input.tone} video aligned with ${input.intent || 'your publishing goal'}.`,
      transcript: `${input.fileName} was uploaded successfully and is ready for Twelve Labs integration.`,
      detectedNames: parseNameList(input.connectionNames).slice(0, 2),
      emotions: [input.tone],
      visualKeywords: [input.fileName.replace(/\.[^.]+$/, '')]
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

  return (await response.json()) as {
    summary?: string;
    transcript?: string;
    detectedNames?: string[];
    emotions?: string[];
    visualKeywords?: string[];
  };
}

export async function analyzeVideoFile(input: AnalysisInput): Promise<AnalysisResult> {
  const openaiKey = process.env.OPENAI_API_KEY;
  const openai = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null;
  const twelveLabs = await getTwelveLabsContext(input);
  const matchingConnections = parseNameList(input.connectionNames);
  const detectedNames = Array.from(new Set([...(twelveLabs.detectedNames ?? []), ...matchingConnections.slice(0, 2)]));
  const embeddingSeed = `${input.fileName}\n${input.tone}\n${input.intent}\n${twelveLabs.summary ?? ''}\n${twelveLabs.transcript ?? ''}`;

  let generated = {
    summary: twelveLabs.summary ?? input.intent,
    transcript: twelveLabs.transcript ?? `Transcript unavailable for ${input.fileName}.`,
    emotions: twelveLabs.emotions ?? [input.tone],
    captions: fallbackCaptions(twelveLabs.summary ?? input.intent, input.tone),
    hashtags: fallbackHashtags(input.fileName, input.tone, input.intent),
    linkedInDraft: `${twelveLabs.summary ?? input.intent}\n\n${fallbackHashtags(input.fileName, input.tone, input.intent).join(' ')}`
  };

  if (openai) {
    const embeddingResponse = await openai.embeddings.create({
      model: process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small',
      input: embeddingSeed
    });

    const fingerprint = embeddingResponse.data[0].embedding.slice(0, 6).map((value) => value.toFixed(3)).join(', ');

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
        generated = {
          summary: parsed.summary ?? generated.summary,
          transcript: parsed.transcript ?? generated.transcript,
          emotions: parsed.emotions ?? generated.emotions,
          captions: parsed.captions?.slice(0, 4) ?? generated.captions,
          hashtags: parsed.hashtags?.slice(0, 8) ?? generated.hashtags,
          linkedInDraft: parsed.linkedInDraft ?? generated.linkedInDraft
        };

        return {
          fileName: input.fileName,
          ...generated,
          suggestedTags: (parsed.suggestedTags ?? detectedNames).slice(0, 8),
          detectedNames,
          embeddingFingerprint: fingerprint
        };
      }
    } catch {
      // Fall back to the deterministic output below.
    }

    return {
      fileName: input.fileName,
      ...generated,
      suggestedTags: detectedNames,
      detectedNames,
      embeddingFingerprint: fingerprint
    };
  }

  return {
    fileName: input.fileName,
    ...generated,
    suggestedTags: detectedNames,
    detectedNames,
    embeddingFingerprint: 'openai-disabled'
  };
}