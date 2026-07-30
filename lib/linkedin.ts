type LinkedInPostInput = {
  accessToken: string;
  linkedInId: string;
  postText: string;
  hashtags: string[];
  suggestedTags: string[];
};

function buildDraft(input: LinkedInPostInput) {
  const tagLine = input.suggestedTags.length > 0 ? `\n\nSuggested tags: ${input.suggestedTags.map((name) => `@${name}`).join(' ')}` : '';
  const hashtagLine = input.hashtags.length > 0 ? `\n\n${input.hashtags.join(' ')}` : '';

  return `${input.postText}${tagLine}${hashtagLine}`.trim();
}

export async function createLinkedInPost(input: LinkedInPostInput) {
  const draft = buildDraft(input);
  const endpoint = process.env.LINKEDIN_POST_ENDPOINT ?? 'https://api.linkedin.com/v2/ugcPosts';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0'
    },
    body: JSON.stringify({
      author: `urn:li:person:${input.linkedInId}`,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: {
            text: draft
          },
          shareMediaCategory: 'NONE'
        }
      },
      visibility: {
        'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC'
      }
    })
  });

  if (!response.ok) {
    return {
      ok: false,
      message: 'LinkedIn publish request failed.',
      error: `LinkedIn API returned ${response.status}.`,
      draft
    };
  }

  return {
    ok: true,
    message: 'LinkedIn post created successfully.',
    draft
  };
}