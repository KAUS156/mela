
import fs from 'fs';
import { google } from 'googleapis';

export function getOAuth2Client() {
  const {
    YOUTUBE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET,
    YOUTUBE_REDIRECT_URI,
    YOUTUBE_REFRESH_TOKEN
  } = process.env;

  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET) {
    throw new Error(
      'YOUTUBE_CLIENT_ID या YOUTUBE_CLIENT_SECRET .env में सेट नहीं है।'
    );
  }

  const auth = new google.auth.OAuth2(
    YOUTUBE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET,
    YOUTUBE_REDIRECT_URI ||
      'https://mela-r36m.onrender.com/oauth2callback'
  );

  if (YOUTUBE_REFRESH_TOKEN) {
    auth.setCredentials({
      refresh_token: YOUTUBE_REFRESH_TOKEN
    });
  }

  return auth;
}

// Generate Google OAuth Login URL
export function getYouTubeAuthUrl() {
  const auth = getOAuth2Client();

  return auth.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload'
    ]
  });
}

// Exchange Google authorization code for tokens
export async function exchangeCodeForTokens(code) {
  const auth = getOAuth2Client();

  const { tokens } = await auth.getToken(code);

  return tokens;
}

// Get valid Access Token.
// Google OAuth client automatically refreshes expired tokens.
export async function refreshYouTubeAccessToken() {
  const auth = getOAuth2Client();

  if (!process.env.YOUTUBE_REFRESH_TOKEN) {
    throw new Error('YOUTUBE_REFRESH_TOKEN सेट नहीं है।');
  }

  const { token } = await auth.getAccessToken();

  if (!token) {
    throw new Error('Google से Access Token नहीं मिला।');
  }

  return token;
}

// Upload video to YouTube
export async function uploadToYouTube(draft) {
  if (!process.env.YOUTUBE_REFRESH_TOKEN) {
    throw new Error(
      'YOUTUBE_REFRESH_TOKEN खाली है। पहले /auth/youtube से authorize करें।'
    );
  }

  if (!draft?.videoPath || !fs.existsSync(draft.videoPath)) {
    throw new Error('वीडियो फ़ाइल नहीं मिली।');
  }

  const auth = getOAuth2Client();

  // Automatically refresh Access Token if expired.
  await auth.getAccessToken();

  const youtube = google.youtube({
    version: 'v3',
    auth
  });

  const title =
    `${(draft.title || 'New YouTube Short')
      .replace(/#shorts/gi, '')
      .trim()} #shorts`;

  const response = await youtube.videos.insert({
    part: ['snippet', 'status'],

    requestBody: {
      snippet: {
        title: title.slice(0, 100),

        description:
          draft.description ||
          `${title}\n\n#shorts #hindi #trending`,

        tags: draft.tags || [
          'shorts',
          'hindi',
          'trending'
        ],

        categoryId: '25',
        defaultLanguage: 'hi',
        defaultAudioLanguage: 'hi'
      },

      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false
      }
    },

    media: {
      body: fs.createReadStream(draft.videoPath)
    }
  });

  const videoId = response.data.id;

  return {
    platform: 'youtube',
    videoId,
    url: `https://youtube.com/shorts/${videoId}`
  };
}
