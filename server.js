import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getAllDrafts, getDraftById, updateDraft } from './storage.js';
import { runDailyJob, startDailyScheduler } from './scheduler.js';
import { getYouTubeAuthUrl, exchangeCodeForTokens } from './youtube.js';
import { publishToAllPlatforms } from './meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

let automaticJobRunning = false;
app.use(express.static(path.join(__dirname, 'dashboard')));

// Media serving
app.use('/media/audio', express.static(path.resolve('output', 'audio')));
app.use('/media/videos', express.static(path.resolve('output', 'videos')));
app.use('/media/thumbnails', express.static(path.resolve('output', 'thumbnails')));

function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized — valid ADMIN_TOKEN required' });
  }
  next();
}

// Health
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    autoPublish: process.env.AUTO_PUBLISH === 'true',
    platforms: {
      youtube: Boolean(process.env.YOUTUBE_REFRESH_TOKEN),
      facebook: Boolean(process.env.META_ACCESS_TOKEN && process.env.FACEBOOK_PAGE_ID),
      instagram: Boolean(
        process.env.META_ACCESS_TOKEN &&
          process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID &&
          process.env.CLOUDINARY_CLOUD_NAME &&
          process.env.CLOUDINARY_API_KEY &&
          process.env.CLOUDINARY_API_SECRET
      ),
    },
  });
});


// GitHub Actions calls this endpoint at 09:00, 16:00 and 20:00 IST.
// The job runs in the background so the HTTP request returns immediately.
app.post('/api/cron/run', requireAdmin, (req, res) => {
  if (automaticJobRunning) {
    return res.status(200).json({ ok: true, alreadyRunning: true, message: 'एक automatic job पहले से चल रहा है।' });
  }

  automaticJobRunning = true;
  const requestedAt = new Date().toISOString();
  console.log(`[GitHub Actions] Trigger accepted at ${requestedAt}`);

  res.status(202).json({ ok: true, accepted: true, requestedAt, message: 'Video generation and publishing started.' });

  runDailyJob()
    .catch((err) => console.error('[GitHub Actions] Automatic job failed:', err.stack || err.message))
    .finally(() => {
      automaticJobRunning = false;
      console.log('[GitHub Actions] Automatic job finished.');
    });
});

app.get('/api/cron/status', requireAdmin, (req, res) => {
  res.json({ ok: true, running: automaticJobRunning, externalScheduler: process.env.EXTERNAL_SCHEDULER === 'true' });
});

// List drafts
app.get('/api/drafts', requireAdmin, async (req, res) => {
  try {
    const drafts = await getAllDrafts();
    res.json({ drafts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Manual generate now
app.post('/api/generate', requireAdmin, async (req, res) => {
  try {
    const topic = req.body?.topic || '';
    const draft = await runDailyJob(topic);
    res.json({ draft });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Approve → publish to all configured platforms
app.post('/api/drafts/:id/approve', requireAdmin, async (req, res) => {
  try {
    const draft = await getDraftById(req.params.id);
    if (!draft) return res.status(404).json({ error: 'Draft नहीं मिला' });
    if (draft.status === 'published') {
      return res.status(400).json({ error: 'पहले ही प्रकाशित हो चुका है।' });
    }

    await updateDraft(draft.id, { status: 'approved', error: null });
    const results = await publishToAllPlatforms(draft);
    const successCount = [results.youtube, results.facebook, results.instagram].filter(Boolean).length;
    if (successCount === 0) {
      const details = results.errors.map((item) => `${item.platform}: ${item.message}`).join(' | ');
      await updateDraft(draft.id, { status: 'pending_approval', publishErrors: results.errors, error: details });
      return res.status(502).json({ error: 'किसी भी प्लेटफॉर्म पर publish नहीं हुआ।', results });
    }

    const publishedDraft = await updateDraft(draft.id, {
      status: 'published',
      platforms: {
        youtube: results.youtube,
        facebook: results.facebook,
        instagram: results.instagram,
      },
      publishErrors: results.errors,
      publishedAt: new Date().toISOString(),
    });

    res.json({ draft: publishedDraft, results });
  } catch (err) {
    await updateDraft(req.params.id, { error: err.message }).catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

// Reject
app.post('/api/drafts/:id/reject', requireAdmin, async (req, res) => {
  try {
    const updated = await updateDraft(req.params.id, {
      status: 'rejected',
      rejectedAt: new Date().toISOString(),
    });
    res.json({ draft: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// YouTube OAuth
app.get('/auth/youtube', requireAdmin, (req, res) => {
  try {
    const url = getYouTubeAuthUrl();
    res.redirect(url);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/oauth2callback', async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return res.status(400).send('Missing OAuth code');
    const tokens = await exchangeCodeForTokens(String(code));
    res.send(`
      <html><body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:40px">
      <h2>✅ YouTube OAuth सफल</h2>
      <p>नीचे Refresh Token को कॉपी करके <code>.env</code> में <b>YOUTUBE_REFRESH_TOKEN=</b> के सामने पेस्ट करें और सर्वर रीस्टार्ट करें:</p>
      <textarea rows="4" cols="90" readonly style="width:100%;padding:12px;border-radius:8px">${tokens.refresh_token || 'Refresh token नहीं मिला — Google account से app access हटाकर दोबारा try करें'}</textarea>
      </body></html>
    `);
  } catch (err) {
    res.status(500).send(`OAuth Error: ${err.message}`);
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Political Shorts server → http://localhost:${PORT}`);
  console.log(`   Dashboard login with ADMIN_TOKEN from .env`);
  if (process.env.EXTERNAL_SCHEDULER !== 'true') {
    startDailyScheduler();
  } else {
    console.log('[Scheduler] Internal cron disabled; GitHub Actions will trigger /api/cron/run.');
  }
});
