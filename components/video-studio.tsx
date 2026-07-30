'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useSearchParams } from 'next/navigation';

type AnalysisResult = {
  fileName: string;
  summary: string;
  transcript: string;
  emotions: string[];
  captions: string[];
  hashtags: string[];
  suggestedTags: string[];
  actualLinkedInMentions?: string[];
  detectedNames: string[];
  linkedInDraft: string;
  embeddingFingerprint: string;
  twelveLabs: {
    source: 'adapter' | 'fallback';
    summary: string;
    transcript: string;
    detectedNames: string[];
    emotions: string[];
    visualKeywords: string[];
    raw: unknown;
  };
  twelveLabsEmbedding: {
    source: 'adapter' | 'fallback';
    fingerprint: string;
    vectorPreview: number[];
    raw: unknown;
  };
  pipeline: Array<{
    id: 'twelveLabsAnalysis' | 'twelveLabsEmbedding' | 'openAiGeneration';
    title: string;
    status: 'completed' | 'skipped' | 'failed';
    detail: string;
    data?: unknown;
  }>;
};

function stepStatusClass(status: 'completed' | 'skipped' | 'failed') {
  if (status === 'completed') {
    return 'bg-emerald-100 text-emerald-700';
  }

  if (status === 'failed') {
    return 'bg-red-100 text-red-700';
  }

  return 'bg-amber-100 text-amber-700';
}

type AnalysisPayload = {
  results: AnalysisResult[];
  notes: string[];
};

type SessionLike = {
  accessToken: string;
  linkedInId?: string;
  name?: string;
  email?: string;
} | null;

const tonalOptions = ['confident', 'playful', 'expert', 'cinematic', 'warm', 'energetic'] as const;

function describeOauthError(errorCode: string | null) {
  if (!errorCode) {
    return null;
  }

  const messages: Record<string, string> = {
    invalid_scope_error:
      'LinkedIn rejected the requested permission scope. Verify your LinkedIn app products and scopes, then try signing in again.',
    state_mismatch: 'OAuth state validation failed. Start sign-in again from this page.',
    missing_code: 'LinkedIn did not return an authorization code. Please try signing in again.',
    token_exchange_failed: 'Unable to exchange LinkedIn auth code for an access token.',
    missing_access_token: 'LinkedIn response did not include an access token.'
  };

  return messages[errorCode] ?? `LinkedIn sign-in failed: ${errorCode}`;
}

export function VideoStudio({
  session: initialSession,
  linkedinConfigured
}: {
  session: SessionLike;
  linkedinConfigured: boolean;
}) {
  const searchParams = useSearchParams();
  const oauthError = searchParams.get('oauthError');
  const oauthErrorMessage = describeOauthError(oauthError);
  const [session, setSession] = useState<SessionLike>(initialSession);
  const [files, setFiles] = useState<File[]>([]);
  const [tone, setTone] = useState<(typeof tonalOptions)[number]>('confident');
  const [intent, setIntent] = useState('Create a LinkedIn post that feels polished and shareable.');
  const [connectionNames, setConnectionNames] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isPosting, startPosting] = useTransition();
  const [postStatus, setPostStatus] = useState<string | null>(null);

  const canSubmit = useMemo(() => files.length > 0 && Boolean(session), [files.length, session]);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const response = await fetch('/api/session', { cache: 'no-store' });
        const payload = (await response.json()) as { session?: SessionLike };

        if (!cancelled) {
          setSession(payload.session ?? null);
        }
      } catch {
        if (!cancelled) {
          setSession(initialSession);
        }
      }
    }

    loadSession();

    return () => {
      cancelled = true;
    };
  }, [initialSession]);

  async function handleAnalyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setAnalysis(null);
    setPostStatus(null);

    if (!session) {
      setError('Please sign in with LinkedIn before uploading videos.');
      return;
    }

    startTransition(async () => {
      try {
        const formData = new FormData();
        files.forEach((file) => formData.append('videos', file));
        formData.append('tone', tone);
        formData.append('intent', intent);
        formData.append('connectionNames', connectionNames);

        const response = await fetch('/api/analyze', {
          method: 'POST',
          body: formData
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const payload = (await response.json()) as AnalysisPayload;
        setAnalysis(payload);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to analyze the videos.');
      }
    });
  }

  async function publishDraft(draft: AnalysisResult) {
    setError(null);
    setPostStatus(null);

    startPosting(async () => {
      try {
        const matchingFile = files.find((file) => file.name === draft.fileName);
        const formData = new FormData();
        formData.append('postText', draft.linkedInDraft);
        formData.append('hashtags', JSON.stringify(draft.hashtags));
        formData.append('suggestedTags', JSON.stringify(draft.suggestedTags));

        if (matchingFile) {
          formData.append('video', matchingFile);
        }

        const response = await fetch('/api/linkedin/post', {
          method: 'POST',
          body: formData
        });

        const payload = (await response.json()) as { message?: string; error?: string };

        if (!response.ok) {
          throw new Error(payload.error ?? 'Unable to publish the post.');
        }

        setPostStatus(payload.message ?? 'LinkedIn post published.');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to publish the post.');
      }
    });
  }

  return (
    <section className="grid gap-8 px-6 py-6 sm:px-10 lg:grid-cols-[420px_1fr]">
      <form onSubmit={handleAnalyze} className="space-y-5 rounded-3xl border border-cyan-300/20 bg-black/30 p-5 shadow-neon backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Workflow</h2>
            <p className="text-sm text-cyan-100/70">Upload media, shape the tone, and generate a post draft.</p>
          </div>
          {linkedinConfigured ? (
            <button
              type="button"
              onClick={async () => {
                if (session) {
                  await fetch('/api/auth/logout', { method: 'POST' });
                  setSession(null);
                  return;
                }

                window.location.href = '/api/auth/linkedin/start';
              }}
              className="rounded-full border border-cyan-300/30 bg-black/30 px-4 py-2 text-sm font-medium text-cyan-100 transition hover:border-cyan-300 hover:text-white"
            >
              {session ? 'Sign out' : 'Sign in with LinkedIn'}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="rounded-full border border-cyan-300/20 bg-black/20 px-4 py-2 text-sm font-medium text-cyan-100/50"
            >
              LinkedIn setup required
            </button>
          )}
        </div>

        <label className="block space-y-2 text-sm font-medium text-cyan-100">
          <span>Videos</span>
          <input
            type="file"
            accept="video/*"
            multiple
            onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            className="block w-full rounded-2xl border border-cyan-300/20 bg-black/30 px-4 py-3 text-sm text-cyan-100 file:mr-4 file:rounded-full file:border-0 file:bg-gradient-to-r file:from-cyan-400 file:to-fuchsia-500 file:px-4 file:py-2 file:text-white"
          />
        </label>

        <label className="block space-y-2 text-sm font-medium text-cyan-100">
          <span>Desired tone</span>
          <select
            value={tone}
            onChange={(event) => setTone(event.target.value as (typeof tonalOptions)[number])}
            className="w-full rounded-2xl border border-cyan-300/20 bg-black/30 px-4 py-3 text-sm text-cyan-100"
          >
            {tonalOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-2 text-sm font-medium text-cyan-100">
          <span>Creative direction</span>
          <textarea
            value={intent}
            onChange={(event) => setIntent(event.target.value)}
            rows={4}
            className="w-full rounded-2xl border border-cyan-300/20 bg-black/30 px-4 py-3 text-sm text-cyan-100 outline-none ring-0 transition focus:border-cyan-300"
          />
        </label>

        <label className="block space-y-2 text-sm font-medium text-cyan-100">
          <span>LinkedIn connection names to match</span>
          <textarea
            value={connectionNames}
            onChange={(event) => setConnectionNames(event.target.value)}
            rows={3}
            placeholder="Comma-separated names from your connection list"
            className="w-full rounded-2xl border border-cyan-300/20 bg-black/30 px-4 py-3 text-sm text-cyan-100 outline-none ring-0 transition focus:border-cyan-300"
          />
        </label>

        <button
          type="submit"
          disabled={!canSubmit || isPending}
          className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-500 to-fuchsia-500 px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? 'Analyzing videos...' : 'Generate captions and hashtags'}
        </button>

        {!linkedinConfigured ? (
          <p className="rounded-2xl border border-amber-300/40 bg-amber-400/15 px-4 py-3 text-sm text-amber-100">
            LinkedIn sign-in is disabled until `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, and `APP_URL` are set in `.env.local`.
          </p>
        ) : !session ? (
          <p className="text-sm text-fuchsia-300">You must sign in with LinkedIn before uploading videos.</p>
        ) : null}
        {oauthErrorMessage ? <p className="rounded-2xl border border-amber-300/40 bg-amber-400/15 px-4 py-3 text-sm text-amber-100">{oauthErrorMessage}</p> : null}
        {error ? <p className="rounded-2xl border border-red-300/40 bg-red-500/15 px-4 py-3 text-sm text-red-100">{error}</p> : null}
        {postStatus ? <p className="rounded-2xl border border-emerald-300/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-100">{postStatus}</p> : null}
      </form>

      <div className="space-y-5 rounded-3xl border border-cyan-300/20 bg-black/30 p-5 shadow-neon backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Generated output</h2>
            <p className="text-sm text-cyan-100/70">Results from Twelve Labs analysis plus OpenAI copy generation.</p>
          </div>
        </div>

        {analysis ? (
          <div className="space-y-4">
            {analysis.notes.length > 0 ? (
              <div className="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 px-4 py-3 text-sm text-cyan-100">
                {analysis.notes.map((note) => (
                  <div key={note}>{note}</div>
                ))}
              </div>
            ) : null}

            {analysis.results.map((result) => (
              <article key={result.fileName} className="space-y-4 rounded-3xl border border-cyan-300/20 bg-black/35 p-5 shadow-panel">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{result.fileName}</h3>
                    <p className="text-sm text-cyan-100/70">Embedding fingerprint: {result.embeddingFingerprint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => publishDraft(result)}
                    disabled={isPosting}
                    className="rounded-full bg-gradient-to-r from-cyan-500 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isPosting ? 'Publishing...' : 'Publish to LinkedIn'}
                  </button>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Generation pipeline</h4>
                  <ol className="mt-3 space-y-3">
                    {result.pipeline.map((step, index) => (
                      <li key={`${step.id}-${index}`} className="rounded-xl border border-cyan-300/20 bg-black/30 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-semibold text-cyan-50">
                            Step {index + 1}: {step.title}
                          </p>
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold uppercase ${stepStatusClass(step.status)}`}>
                            {step.status}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-cyan-100/80">{step.detail}</p>
                        {step.data ? (
                          <details className="mt-2 rounded-lg border border-cyan-300/20 bg-black/30 p-2">
                            <summary className="cursor-pointer text-xs font-medium uppercase tracking-[0.2em] text-cyan-200/70">Step data</summary>
                            <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-cyan-100/85">
                              {JSON.stringify(step.data, null, 2)}
                            </pre>
                          </details>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Summary</h4>
                    <p className="mt-2 text-sm leading-6 text-cyan-100/85">{result.summary}</p>
                  </div>
                  <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Names Detected In Video</h4>
                    <p className="mt-2 text-sm leading-6 text-cyan-100/85">{result.detectedNames.join(', ') || 'None detected'}</p>
                    <p className="mt-2 text-xs text-cyan-100/60">These names come from Twelve Labs analysis and transcript understanding. They are not automatically matched to LinkedIn profiles.</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Twelve Labs source output</h4>
                  <p className="mt-2 text-xs uppercase tracking-[0.2em] text-cyan-200/70">Source: {result.twelveLabs.source}</p>
                  <p className="mt-2 text-sm leading-6 text-cyan-100/85">{result.twelveLabs.summary}</p>
                  <p className="mt-2 text-sm text-cyan-100/70">
                    Visual keywords: {result.twelveLabs.visualKeywords.join(', ') || 'None'}
                  </p>
                  <p className="mt-2 text-sm text-cyan-100/70">
                    Twelve Labs embedding source: {result.twelveLabsEmbedding.source}
                  </p>
                  <p className="mt-2 text-sm text-cyan-100/70">
                    Twelve Labs embedding preview: {result.twelveLabsEmbedding.vectorPreview.length > 0 ? result.twelveLabsEmbedding.vectorPreview.map((value) => value.toFixed(3)).join(', ') : 'No vector preview available'}
                  </p>
                  <details className="mt-3 rounded-xl border border-cyan-300/20 bg-black/30 p-3">
                    <summary className="cursor-pointer text-sm font-medium text-cyan-100">Show raw Twelve Labs JSON</summary>
                    <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-cyan-100/85">
                      {JSON.stringify(result.twelveLabs.raw, null, 2)}
                    </pre>
                  </details>
                  <details className="mt-3 rounded-xl border border-cyan-300/20 bg-black/30 p-3">
                    <summary className="cursor-pointer text-sm font-medium text-cyan-100">Show raw Twelve Labs embedding JSON</summary>
                    <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-cyan-100/85">
                      {JSON.stringify(result.twelveLabsEmbedding.raw, null, 2)}
                    </pre>
                  </details>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Suggested captions</h4>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-cyan-100/85">
                    {result.captions.map((caption) => (
                      <li key={caption} className="rounded-xl border border-cyan-300/20 bg-black/25 px-3 py-2">
                        {caption}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Hashtags</h4>
                    <p className="mt-2 text-sm text-cyan-100/85">{result.hashtags.join(' ')}</p>
                  </div>
                  <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Suggested People To Tag</h4>
                    <p className="mt-2 text-sm text-cyan-100/85">{result.suggestedTags.join(', ') || 'No suggested names available'}</p>
                    <p className="mt-2 text-xs text-cyan-100/60">These are draft suggestions only. Real LinkedIn mentions require valid member URNs, which standard self-serve app permissions do not expose.</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Actual LinkedIn Mentions</h4>
                  <p className="mt-2 text-sm text-cyan-100/85">{result.actualLinkedInMentions?.join(', ') || 'No resolvable LinkedIn member URNs available'}</p>
                  <p className="mt-2 text-xs text-cyan-100/60">This section will populate only when a valid LinkedIn member URN is available for a detected person.</p>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">LinkedIn draft</h4>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-cyan-100/85">{result.linkedInDraft}</p>
                  <p className="mt-2 text-xs text-cyan-100/60">When published, the post includes this draft plus hashtags. Suggested people remain plain-text suggestions unless you later provide real LinkedIn member URNs.</p>
                </div>

                <div className="rounded-2xl border border-cyan-300/20 bg-black/30 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">Transcript excerpt</h4>
                  <p className="mt-2 text-sm leading-6 text-cyan-100/85">{result.transcript}</p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-cyan-300/30 bg-black/20 px-6 py-10 text-sm leading-6 text-cyan-100/75">
            Upload one or more videos to generate a full post draft, captions, hashtags, and connection-aware tag suggestions.
          </div>
        )}
      </div>
    </section>
  );
}