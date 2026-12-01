/**
 * Facebook Page Reels + Instagram Reels uploader via Meta Graph API
 *
 * Required in .env:
 *   META_ACCESS_TOKEN          (long-lived Page access token)
 *   FACEBOOK_PAGE_ID
 *   INSTAGRAM_BUSINESS_ACCOUNT_ID
 *
 * Permissions (App Review may be required for production):
 *   pages_manage_posts, pages_read_engagement, pages_show_list,
 *   instagram_basic, instagram_content_publish
 *
 * Note: Instagram Reels via API expects a publicly reachable video URL
 * or a resumable upload session. For local files we use the container
 * approach with a publicly hosted URL when possible; otherwise we
 * document the limitation and support Facebook Page video upload which
 * accepts direct file in some flows.
 *
 * Practical approach used here:
 * 1. Facebook: upload video to Page (videos endpoint supports multipart)
 * 2. Instagram: create media container with video_url (you must host the
 *    mp4 to Cloudinary (free plan has storage/transfer limits).
 */

import fs from 'fs';
import path from 'path';
import { uploadVideoToCloudinary } from './cloudinary.js';

const GRAPH = `https://graph.facebook.com/${(process.env.META_GRAPH_VERSION || 'v27.0').trim()}`;

function getToken() {
  const t = process.env.META_ACCESS_TOKEN;
  if (!t) throw new Error('META_ACCESS_TOKEN .env में सेट नहीं है।');
  return t;
}

/**
 * Upload video to Facebook Page as a Reel / video post
 */
export async function uploadToFacebook(draft) {
  const pageId = process.env.FACEBOOK_PAGE_ID;
  if (!pageId) throw new Error('FACEBOOK_PAGE_ID .env में सेट नहीं है।');
  if (!draft.videoPath || !fs.existsSync(draft.videoPath)) {
    throw new Error('वीडियो फ़ाइल नहीं मिली।');
  }

  const token = getToken();
  const title = (draft.title || 'राजनीतिक विश्लेषण').slice(0, 100);
  const description =
    draft.description ||
    `${title}\n\n#राजनीति #भारत #shorts`;

  // Facebook supports resumable upload; simple path uses /videos with file
  const form = new FormData();
  form.append('access_token', token);
  form.append('description', description);
  form.append('title', title);
  form.append('published', 'true');
  form.append('source', new Blob([fs.readFileSync(draft.videoPath)], { type: 'video/mp4' }), path.basename(draft.videoPath));

  const res = await fetch(`${GRAPH}/${pageId}/videos`, {
    method: 'POST',
    body: form,
  });

  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(
      `Facebook upload failed: ${data.error?.message || JSON.stringify(data)}`
    );
  }

  return {
    platform: 'facebook',
    videoId: data.id,
    url: `https://www.facebook.com/${pageId}/videos/${data.id}`,
  };
}

/**
 * Instagram Reels video is first uploaded to Cloudinary, then Meta fetches
 * the returned public HTTPS URL.
 *
 * Flow:
 *  1. Create media container (video_url + media_type=REELS)
 *  2. Poll status until FINISHED
 *  3. Publish container
 */
export async function uploadToInstagram(draft) {
  const igUserId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim();
  if (!igUserId) throw new Error('INSTAGRAM_BUSINESS_ACCOUNT_ID Render Environment में सेट नहीं है।');
  if (!draft.videoPath || !fs.existsSync(draft.videoPath)) {
    throw new Error('Instagram upload के लिए वीडियो फ़ाइल नहीं मिली।');
  }

  const token = getToken();
  console.log('[Instagram] Uploading video to Cloudinary...');
  const videoUrl = await uploadVideoToCloudinary(draft.videoPath);
  const caption = `${draft.title || ''}\n\n${draft.description || ''}`.slice(0, 2200);

  const createRes = await fetch(`${GRAPH}/${igUserId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
      share_to_feed: 'true',
      access_token: token,
    }),
  });
  const createData = await createRes.json();
  if (!createRes.ok || createData.error || !createData.id) {
    throw new Error(`Instagram container failed: ${createData.error?.message || JSON.stringify(createData)}`);
  }

  const creationId = createData.id;
  let status = '';
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const statusRes = await fetch(
      `${GRAPH}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`
    );
    const statusData = await statusRes.json();
    if (!statusRes.ok || statusData.error) {
      throw new Error(`Instagram status failed: ${statusData.error?.message || JSON.stringify(statusData)}`);
    }
    status = statusData.status_code;
    console.log(`[Instagram] Processing ${i + 1}/60: ${status}`);
    if (status === 'FINISHED') break;
    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new Error(`Instagram processing failed: ${JSON.stringify(statusData)}`);
    }
  }
  if (status !== 'FINISHED') throw new Error(`Instagram processing timeout: ${status}`);

  const publishRes = await fetch(`${GRAPH}/${igUserId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ creation_id: creationId, access_token: token }),
  });
  const publishData = await publishRes.json();
  if (!publishRes.ok || publishData.error || !publishData.id) {
    throw new Error(`Instagram publish failed: ${publishData.error?.message || JSON.stringify(publishData)}`);
  }

  console.log('[Instagram] Reel published:', publishData.id);
  return {
    platform: 'instagram',
    videoId: publishData.id,
    url: `https://www.instagram.com/reel/${publishData.id}/`,
  };
}

/**
 * Publish to all configured platforms. Continues on partial failure.
 */
export async function publishToAllPlatforms(draft) {
  const results = { youtube: null, facebook: null, instagram: null, errors: [] };

  // YouTube
  if (process.env.YOUTUBE_REFRESH_TOKEN) {
    try {
      const { uploadToYouTube } = await import('./youtube.js');
      results.youtube = await uploadToYouTube(draft);
    } catch (err) {
      results.errors.push({ platform: 'youtube', message: err.message });
    }
  } else {
    results.errors.push({ platform: 'youtube', message: 'YOUTUBE_REFRESH_TOKEN Render Environment में सेट नहीं है।' });
  }

  // Facebook
  if (process.env.META_ACCESS_TOKEN && process.env.FACEBOOK_PAGE_ID) {
    try {
      results.facebook = await uploadToFacebook(draft);
    } catch (err) {
      results.errors.push({ platform: 'facebook', message: err.message });
    }
  } else {
    results.errors.push({ platform: 'facebook', message: 'META_ACCESS_TOKEN या FACEBOOK_PAGE_ID missing है।' });
  }

  // Instagram
  if (process.env.META_ACCESS_TOKEN && process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
    try {
      results.instagram = await uploadToInstagram(draft);
    } catch (err) {
      results.errors.push({ platform: 'instagram', message: err.message });
    }
  } else {
    results.errors.push({ platform: 'instagram', message: 'META_ACCESS_TOKEN या INSTAGRAM_BUSINESS_ACCOUNT_ID missing है।' });
  }

  return results;
}
