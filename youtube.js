import fs from 'fs';
import { google } from 'googleapis';

export function getOAuth2Client() {
  const { YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REDIRECT_URI, YOUTUBE_REFRESH_TOKEN } =
    process.env;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET) {
    throw new Error('YOUTUBE_CLIENT_ID या YOUTUBE_CLIENT_SECRET .env में सेट नहीं है।');
  }

  const oauth2Client = new google.auth.OAuth2(
    YOUTUBE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET,
    YOUTUBE_REDIRECT_URI || 'http://localhost:3000/oauth2callback'
  );

  if (YOUTUBE_REFRESH_TOKEN) {
    oauth2Client.setCredentials({ refresh_token: YOUTUBE_REFRESH_TOKEN });
  }

  return oauth2Client;
}

export function getYouTubeAuthUrl() {
  const oauth2Client = getOAuth2Client();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/youtube.upload'],
  });
}

export async function exchangeCodeForTokens(code) {
  const oauth2Client = getOAuth2Client();
  const { tokens } = await oauth2Client.getToken(code);
  return tokens;
}

export async function uploadToYouTube(draft) {
  if (!process.env.YOUTUBE_REFRESH_TOKEN) {
    throw new Error('YOUTUBE_REFRESH_TOKEN खाली है। पहले /auth/youtube पर जाकर ऑथराइज़ करें।');
  }
  if (!draft.videoPath || !fs.existsSync(draft.videoPath)) {
    throw new Error('वीडियो फ़ाइल नहीं मिली।');
  }

  const auth = getOAuth2Client();
  const youtube = google.youtube({ version: 'v3', auth });

  const title = draft.title.includes('#shorts') ? draft.title : `${draft.title} #shorts`;

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: title.slice(0, 100),
        description:
          draft.description ||
          `${title}\n\n#shorts #राजनीति #भारतीयराजनीति #hindishorts`,
        tags: draft.tags || ['shorts', 'राजनीति', 'hindi', 'politics'],
        categoryId: '25', // News & Politics
        defaultLanguage: 'hi',
        defaultAudioLanguage: 'hi',
      },
      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: fs.createReadStream(draft.videoPath),
    },
  });

  const videoId = res.data.id;
  return {
    platform: 'youtube',
    videoId,
    url: `https://youtube.com/shorts/${videoId}`,
  };
}
