'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';

type AnalysisResult = {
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

export function VideoStudio({
  session: initialSession,
  linkedinConfigured
}: {
  session: SessionLike;
  linkedinConfigured: boolean;
}) {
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
        const response = await fetch('/api/linkedin/post', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            postText: draft.linkedInDraft,
            hashtags: draft.hashtags,
            suggestedTags: draft.suggestedTags
          })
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
      <form onSubmit={handleAnalyze} className="space-y-5 rounded-3xl border border-black/5 bg-sand p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Workflow</h2>
            <p className="text-sm text-slate-600">Upload media, shape the tone, and generate a post draft.</p>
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
              className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-medium transition hover:border-teal hover:text-teal"
            >
              {session ? 'Sign out' : 'Sign in with LinkedIn'}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-medium text-slate-400"
            >
              LinkedIn setup required
            </button>
          )}
        </div>

        <label className="block space-y-2 text-sm font-medium text-slate-700">
          <span>Videos</span>
          <input
            type="file"
            accept="video/*"
            multiple
            onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            className="block w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm file:mr-4 file:rounded-full file:border-0 file:bg-teal file:px-4 file:py-2 file:text-white"
          />
        </label>

        <label className="block space-y-2 text-sm font-medium text-slate-700">
          <span>Desired tone</span>
          <select
            value={tone}
            onChange={(event) => setTone(event.target.value as (typeof tonalOptions)[number])}
            className="w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm"
          >
            {tonalOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-2 text-sm font-medium text-slate-700">
          <span>Creative direction</span>
          <textarea
            value={intent}
            onChange={(event) => setIntent(event.target.value)}
            rows={4}
            className="w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm outline-none ring-0 transition focus:border-teal"
          />
        </label>

        <label className="block space-y-2 text-sm font-medium text-slate-700">
          <span>LinkedIn connection names to match</span>
          <textarea
            value={connectionNames}
            onChange={(event) => setConnectionNames(event.target.value)}
            rows={3}
            placeholder="Comma-separated names from your connection list"
            className="w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm outline-none ring-0 transition focus:border-teal"
          />
        </label>

        <button
          type="submit"
          disabled={!canSubmit || isPending}
          className="w-full rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isPending ? 'Analyzing videos...' : 'Generate captions and hashtags'}
        </button>

        {!linkedinConfigured ? (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            LinkedIn sign-in is disabled until `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, and `APP_URL` are set in `.env.local`.
          </p>
        ) : !session ? (
          <p className="text-sm text-coral">You must sign in with LinkedIn before uploading videos.</p>
        ) : null}
        {error ? <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}
        {postStatus ? <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{postStatus}</p> : null}
      </form>

      <div className="space-y-5 rounded-3xl border border-black/5 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Generated output</h2>
            <p className="text-sm text-slate-600">Results from Twelve Labs analysis plus OpenAI copy generation.</p>
          </div>
        </div>

        {analysis ? (
          <div className="space-y-4">
            {analysis.notes.length > 0 ? (
              <div className="rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink">
                {analysis.notes.map((note) => (
                  <div key={note}>{note}</div>
                ))}
              </div>
            ) : null}

            {analysis.results.map((result) => (
              <article key={result.fileName} className="space-y-4 rounded-3xl border border-black/5 bg-sand p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{result.fileName}</h3>
                    <p className="text-sm text-slate-600">Embedding fingerprint: {result.embeddingFingerprint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => publishDraft(result)}
                    disabled={isPosting}
                    className="rounded-full bg-teal px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    {isPosting ? 'Publishing...' : 'Publish to LinkedIn'}
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-white p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Summary</h4>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{result.summary}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Detected names</h4>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{result.detectedNames.join(', ') || 'None detected'}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Suggested captions</h4>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
                    {result.captions.map((caption) => (
                      <li key={caption} className="rounded-xl border border-black/5 bg-sand px-3 py-2">
                        {caption}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-white p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Hashtags</h4>
                    <p className="mt-2 text-sm text-slate-700">{result.hashtags.join(' ')}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Suggested tags</h4>
                    <p className="mt-2 text-sm text-slate-700">{result.suggestedTags.join(', ') || 'No matching connections found'}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">LinkedIn draft</h4>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{result.linkedInDraft}</p>
                </div>

                <div className="rounded-2xl bg-white p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.25em] text-teal">Transcript excerpt</h4>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{result.transcript}</p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-black/10 bg-sand px-6 py-10 text-sm leading-6 text-slate-600">
            Upload one or more videos to generate a full post draft, captions, hashtags, and connection-aware tag suggestions.
          </div>
        )}
      </div>
    </section>
  );
}