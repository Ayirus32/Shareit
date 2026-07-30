import { readLinkedInSessionFromCookies, isLinkedInConfigured } from '../lib/linkedin-oauth';
import { VideoStudio } from '../components/video-studio';

export default async function HomePage() {
  const session = await readLinkedInSessionFromCookies();

  return (
    <main className="min-h-screen bg-hero-grid px-4 py-6 text-ink sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-7xl flex-col justify-between overflow-hidden rounded-[2rem] border border-cyan-300/30 bg-panel-glass shadow-panel backdrop-blur-2xl">
        <header className="flex flex-col gap-4 border-b border-cyan-300/20 bg-black/20 px-6 py-6 sm:px-10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.4em] text-cyan-300">Share.io</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Turn uploaded videos into LinkedIn-ready posts.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-cyan-100/80 sm:text-base">
              Sign in with LinkedIn, upload one or more videos, and generate captions, hashtags, tone-aware copy, and post drafts from the analysis pipeline.
            </p>
          </div>
          <div className="animate-pulseglow rounded-2xl border border-cyan-300/30 bg-black/30 px-4 py-3 text-sm text-cyan-50">
            <div className="font-medium text-cyan-200">Connection status</div>
            <div>{session ? `Signed in as ${session.name ?? session.email ?? 'LinkedIn user'}` : 'Not signed in'}</div>
          </div>
        </header>

        <VideoStudio session={session} linkedinConfigured={isLinkedInConfigured()} />
      </div>
    </main>
  );
}