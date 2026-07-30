# Share.io

LinkedIn OAuth video workflow starter for generating captions, hashtags, tone-aware copy, and post drafts from uploaded videos.

## What it does

- Lets users sign in with LinkedIn using a direct OAuth 2.0 flow.
- Accepts one or many uploaded video files.
- Sends each video through a Twelve Labs analysis adapter.
- Uses OpenAI to generate captions, hashtags, and a LinkedIn draft.
- Suggests tags by matching detected names to user-provided connection names.
- Can publish a draft to LinkedIn using the authenticated session.

## Setup

1. Copy `.env.example` to `.env.local` and fill in the values.
2. Install dependencies with `npm install`.
3. Run the app with `npm run dev`.

## Environment variables

- `APP_URL`
- `LINKEDIN_CLIENT_ID`
- `LINKEDIN_CLIENT_SECRET`
- `OPENAI_API_KEY`
- `OPENAI_TEXT_MODEL`
- `OPENAI_EMBEDDING_MODEL`
- `TWELVE_LABS_API_KEY`
- `TWELVE_LABS_ANALYSIS_ENDPOINT`
- `LINKEDIN_POST_ENDPOINT`

## Notes

- The Twelve Labs integration is intentionally adapter-based because the exact request shape depends on the SDK or proxy you are using.
- LinkedIn tag auto-completion is constrained by LinkedIn API permissions, so the app treats it as a suggestion and draft-building step.
- If you want true media persistence, replace the local `tmp/uploads` storage with S3, Azure Blob, or similar.