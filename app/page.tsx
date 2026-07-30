import { readLinkedInSessionFromCookies, isLinkedInConfigured } from '../lib/linkedin-oauth';
import { VideoStudio } from '../components/video-studio';

export default async function HomePage() {
  const session = await readLinkedInSessionFromCookies();

  return (
    <main className="min-h-screen bg-hero-grid px-4 py-6 text-ink sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-7xl flex-col justify-between rounded-[2rem] border border-black/5 bg-white/70 shadow-glow backdrop-blur">
        <header className="flex flex-col gap-4 border-b border-black/5 px-6 py-6 sm:px-10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.35em] text-teal">Share.io</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Turn uploaded videos into LinkedIn-ready posts.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Sign in with LinkedIn, upload one or more videos, and generate captions, hashtags, tone-aware copy, and post drafts from the analysis pipeline.
            </p>
          </div>
          <div className="rounded-2xl border border-black/5 bg-sand px-4 py-3 text-sm text-slate-700">
            <div className="font-medium text-ink">Connection status</div>
            <div>{session ? `Signed in as ${session.name ?? session.email ?? 'LinkedIn user'}` : 'Not signed in'}</div>
          </div>
        </header>

        <VideoStudio session={session} linkedinConfigured={isLinkedInConfigured()} />
      </div>
    </main>
  );
}