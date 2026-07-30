type LinkedInPostInput = {
  accessToken: string;
  linkedInId: string;
  postText: string;
  hashtags: string[];
  suggestedTags: string[];
  videoFile?: {
    name: string;
    mimeType: string;
    bytes: Uint8Array;
  };
};

function buildDraft(input: LinkedInPostInput) {
  const tagLine = input.suggestedTags.length > 0 ? `\n\nSuggested people to tag: ${input.suggestedTags.map((name) => `@${name}`).join(' ')}` : '';
  const hashtagLine = input.hashtags.length > 0 ? `\n\n${input.hashtags.join(' ')}` : '';

  return `${input.postText}${tagLine}${hashtagLine}`.trim();
}

function getLinkedInHeaders(accessToken: string, includeContentType = true) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Linkedin-Version': process.env.LINKEDIN_API_VERSION ?? '202607',
    'X-Restli-Protocol-Version': '2.0.0'
  };

  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}

async function initializeVideoUpload(input: LinkedInPostInput) {
  const response = await fetch('https://api.linkedin.com/rest/videos?action=initializeUpload', {
    method: 'POST',
    headers: getLinkedInHeaders(input.accessToken),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: `urn:li:person:${input.linkedInId}`,
        fileSizeBytes: input.videoFile?.bytes.byteLength ?? 0,
        uploadCaptions: false,
        uploadThumbnail: false
      }
    })
  });

  if (!response.ok) {
    throw new Error(`LinkedIn video initialize failed with ${response.status}.`);
  }

  const payload = (await response.json()) as {
    value?: {
      video?: string;
      uploadToken?: string;
      uploadInstructions?: Array<{
        uploadUrl: string;
        firstByte: number;
        lastByte: number;
      }>;
    };
  };

  if (!payload.value?.video || !payload.value.uploadToken || !payload.value.uploadInstructions?.length) {
    throw new Error('LinkedIn did not return valid upload instructions.');
  }

  return {
    video: payload.value.video,
    uploadToken: payload.value.uploadToken,
    uploadInstructions: payload.value.uploadInstructions
  };
}

async function uploadVideoParts(uploadInstructions: Array<{ uploadUrl: string; firstByte: number; lastByte: number }>, bytes: Uint8Array) {
  const uploadedPartIds: string[] = [];

  for (const instruction of uploadInstructions) {
    const part = bytes.slice(instruction.firstByte, instruction.lastByte + 1);
    const response = await fetch(instruction.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream'
      },
      body: part
    });

    if (!response.ok) {
      throw new Error(`LinkedIn video upload part failed with ${response.status}.`);
    }

    const etag = response.headers.get('etag');
    if (etag) {
      uploadedPartIds.push(etag);
    }
  }

  return uploadedPartIds;
}

async function finalizeVideoUpload(input: LinkedInPostInput, video: string, uploadToken: string, uploadedPartIds: string[]) {
  const response = await fetch('https://api.linkedin.com/rest/videos?action=finalizeUpload', {
    method: 'POST',
    headers: getLinkedInHeaders(input.accessToken),
    body: JSON.stringify({
      finalizeUploadRequest: {
        video,
        uploadToken,
        uploadedPartIds
      }
    })
  });

  if (!response.ok) {
    throw new Error(`LinkedIn video finalize failed with ${response.status}.`);
  }
}

async function waitForVideoAvailable(accessToken: string, videoUrn: string) {
  const encodedVideoUrn = encodeURIComponent(videoUrn);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await fetch(`https://api.linkedin.com/rest/videos/${encodedVideoUrn}`, {
      headers: getLinkedInHeaders(accessToken, false)
    });

    if (!response.ok) {
      throw new Error(`LinkedIn video status check failed with ${response.status}.`);
    }

    const payload = (await response.json()) as { status?: string; value?: { status?: string } };
    const status = payload.status ?? payload.value?.status;

    if (status === 'AVAILABLE') {
      return;
    }

    if (status === 'PROCESSING_FAILED') {
      throw new Error('LinkedIn reported video processing failure.');
    }

    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  throw new Error('Timed out waiting for LinkedIn video processing to complete.');
}

async function createLinkedInVideoPost(input: LinkedInPostInput, draft: string) {
  if (!input.videoFile) {
    throw new Error('A video file is required for a LinkedIn video post.');
  }

  const { video, uploadToken, uploadInstructions } = await initializeVideoUpload(input);
  const uploadedPartIds = await uploadVideoParts(uploadInstructions, input.videoFile.bytes);
  await finalizeVideoUpload(input, video, uploadToken, uploadedPartIds);
  await waitForVideoAvailable(input.accessToken, video);

  const response = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: getLinkedInHeaders(input.accessToken),
    body: JSON.stringify({
      author: `urn:li:person:${input.linkedInId}`,
      commentary: draft,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: []
      },
      content: {
        media: {
          title: input.videoFile.name,
          id: video
        }
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false
    })
  });

  if (!response.ok) {
    return {
      ok: false,
      message: 'LinkedIn video post request failed.',
      error: `LinkedIn API returned ${response.status}.`,
      draft
    };
  }

  return {
    ok: true,
    message: 'LinkedIn video post created successfully.',
    draft,
    postId: response.headers.get('x-restli-id') ?? undefined,
    video
  };
}

export async function createLinkedInPost(input: LinkedInPostInput) {
  const draft = buildDraft(input);
  if (input.videoFile) {
    return createLinkedInVideoPost(input, draft);
  }

  const endpoint = process.env.LINKEDIN_POST_ENDPOINT ?? 'https://api.linkedin.com/rest/posts';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: getLinkedInHeaders(input.accessToken),
    body: JSON.stringify({
      author: `urn:li:person:${input.linkedInId}`,
      commentary: draft,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: []
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false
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
    draft,
    postId: response.headers.get('x-restli-id') ?? undefined
  };
}