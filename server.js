
import 'dotenv/config';

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  getAllDrafts,
  getDraftById,
  updateDraft
} from './storage.js';

import {
  runDailyJob,
  startDailyScheduler
} from './scheduler.js';

import {
  getYouTubeAuthUrl,
  exchangeCodeForTokens
} from './youtube.js';

import { publishToAllPlatforms } from './meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

let automaticJobRunning = false;

// Dashboard
app.use(express.static(path.join(__dirname, 'dashboard')));

// Media
app.use(
  '/media/audio',
  express.static(path.resolve('output', 'audio'))
);

app.use(
  '/media/videos',
  express.static(path.resolve('output', 'videos'))
);

app.use(
  '/media/thumbnails',
  express.static(path.resolve('output', 'thumbnails'))
);

// Escape HTML output
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

// Admin authentication
function requireAdmin(req, res, next) {
  const token =
    req.headers['x-admin-token'] || req.query.token;

  if (
    !process.env.ADMIN_TOKEN ||
    token !== process.env.ADMIN_TOKEN
  ) {
    return res.status(401).json({
      error: 'Unauthorized — valid ADMIN_TOKEN required'
    });
  }

  next();
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),

    autoPublish:
      process.env.AUTO_PUBLISH === 'true',

    platforms: {
      youtube: Boolean(
        process.env.YOUTUBE_REFRESH_TOKEN
      ),

      facebook: Boolean(
        process.env.META_ACCESS_TOKEN &&
        process.env.FACEBOOK_PAGE_ID
      ),

      instagram: Boolean(
        process.env.META_ACCESS_TOKEN &&
        process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID &&
        process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
      )
    }
  });
});

// GitHub Actions Cron
app.post('/api/cron/run', requireAdmin, (req, res) => {
  if (automaticJobRunning) {
    return res.status(200).json({
      ok: true,
      alreadyRunning: true,
      message: 'एक automatic job पहले से चल रहा है।'
    });
  }

  automaticJobRunning = true;

  const requestedAt = new Date().toISOString();

  console.log(
    '[GitHub Actions] Job started:',
    requestedAt
  );

  res.status(202).json({
    ok: true,
    accepted: true,
    requestedAt,
    message: 'Video generation and publishing started.'
  });

  runDailyJob()
    .catch(err => {
      console.error(
        '[GitHub Actions] Job failed:',
        err.stack || err.message
      );
    })
    .finally(() => {
      automaticJobRunning = false;
      console.log('[GitHub Actions] Job finished.');
    });
});

// Cron status
app.get('/api/cron/status', requireAdmin, (req, res) => {
  res.json({
    ok: true,
    running: automaticJobRunning,
    externalScheduler:
      process.env.EXTERNAL_SCHEDULER === 'true'
  });
});

// List drafts
app.get('/api/drafts', requireAdmin, async (req, res) => {
  try {
    const drafts = await getAllDrafts();
    res.json({ drafts });
  } catch (err) {
    res.status(500).json({
      error: err.message
    });
  }
});

// Generate video
app.post('/api/generate', requireAdmin, async (req, res) => {
  try {
    const topic = req.body?.topic || '';
    const draft = await runDailyJob(topic);

    res.json({ draft });
  } catch (err) {
    res.status(500).json({
      error: err.message
    });
  }
});

// Approve and publish
app.post(
  '/api/drafts/:id/approve',
  requireAdmin,
  async (req, res) => {
    try {
      const draft = await getDraftById(req.params.id);

      if (!draft) {
        return res.status(404).json({
          error: 'Draft नहीं मिला'
        });
      }

      if (draft.status === 'published') {
        return res.status(400).json({
          error: 'पहले ही प्रकाशित हो चुका है।'
        });
      }

      await updateDraft(draft.id, {
        status: 'approved',
        error: null
      });

      const results = await publishToAllPlatforms(draft);

      const errors = results.errors || [];

      const successCount = [
        results.youtube,
        results.facebook,
        results.instagram
      ].filter(Boolean).length;

      if (successCount === 0) {
        const details = errors
          .map(item =>
            `${item.platform}: ${item.message}`
          )
          .join(' | ');

        await updateDraft(draft.id, {
          status: 'pending_approval',
          publishErrors: errors,
          error: details
        });

        return res.status(502).json({
          error: 'किसी भी प्लेटफॉर्म पर publish नहीं हुआ।',
          results
        });
      }

      const publishedDraft = await updateDraft(draft.id, {
        status: 'published',

        platforms: {
          youtube: results.youtube,
          facebook: results.facebook,
          instagram: results.instagram
        },

        publishErrors: errors,
        publishedAt: new Date().toISOString()
      });

      res.json({
        draft: publishedDraft,
        results
      });

    } catch (err) {
      await updateDraft(req.params.id, {
        error: err.message
      }).catch(() => {});

      res.status(500).json({
        error: err.message
      });
    }
  }
);

// Reject draft
app.post(
  '/api/drafts/:id/reject',
  requireAdmin,
  async (req, res) => {
    try {
      const updated = await updateDraft(req.params.id, {
        status: 'rejected',
        rejectedAt: new Date().toISOString()
      });

      res.json({ draft: updated });

    } catch (err) {
      res.status(400).json({
        error: err.message
      });
    }
  }
);

// YouTube OAuth Login
app.get('/auth/youtube', requireAdmin, (req, res) => {
  try {
    const authUrl = getYouTubeAuthUrl();
    res.redirect(authUrl);

  } catch (err) {
    res.status(500).send(
      escapeHtml(err.message)
    );
  }
});

// YouTube OAuth Callback
app.get('/oauth2callback', async (req, res) => {
  try {
    const code = req.query.code;
    const error = req.query.error;

    if (error) {
      return res.status(400).send(
        `Google OAuth Error: ${escapeHtml(error)}`
      );
    }

    if (!code) {
      return res.status(400).send(
        'Missing OAuth authorization code.'
      );
    }

    const tokens = await exchangeCodeForTokens(
      String(code)
    );

    // Google may omit refresh_token if an existing
    // authorization is reused. Preserve the old one.
    const refreshToken =
      tokens.refresh_token ||
      process.env.YOUTUBE_REFRESH_TOKEN;

    if (!refreshToken) {
      return res.status(400).send(`
        <h2>Refresh Token नहीं मिला</h2>
        <p>
          Google Account से App access हटाकर
          फिर से consent दें।
        </p>
      `);
    }

    console.log('[YouTube OAuth] Authorization successful.');
    console.log(
      '[YouTube OAuth] New refresh token received:',
      Boolean(tokens.refresh_token)
    );

    // Do not print token in server logs.
    res.send(`
      <!DOCTYPE html>
      <html lang="hi">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport"
          content="width=device-width, initial-scale=1">

        <title>YouTube OAuth Success</title>
      </head>

      <body style="
        font-family:Arial,sans-serif;
        background:#0f172a;
        color:#e2e8f0;
        padding:30px;
      ">

        <h2>✅ YouTube OAuth सफल!</h2>

        <p>
          आपका Google Account सफलतापूर्वक Connect हो गया।
        </p>

        <h3>Render Environment Variable</h3>

        <p>Variable Name:</p>

        <code>YOUTUBE_REFRESH_TOKEN</code>

        <p>Variable Value:</p>

        <textarea
          id="refreshToken"
          rows="5"
          readonly
          style="
            width:100%;
            box-sizing:border-box;
            padding:12px;
          "
        >${escapeHtml(refreshToken)}</textarea>

        <br><br>

        <button id="copyButton">
          Copy Refresh Token
        </button>

        <p>
          अब Render Dashboard → Environment में जाएँ।
        </p>

        <p>
          YOUTUBE_REFRESH_TOKEN में ऊपर वाला Token रखें।
        </p>

        <p>
          फिर Render Service को Restart करें।
        </p>

        <p style="color:#fbbf24">
          अपना Refresh Token किसी दूसरे व्यक्ति को न दें।
        </p>

        <script>
          document.getElementById('copyButton')
            .addEventListener('click', async () => {
              const value =
                document.getElementById('refreshToken').value;

              try {
                await navigator.clipboard.writeText(value);
                alert('Refresh Token copied');
              } catch (error) {
                alert('Textarea से Token manually copy करें।');
              }
            });
        </script>

      </body>
      </html>
    `);

  } catch (err) {
    console.error(
      '[YouTube OAuth] Error:',
      err.message
    );

    res.status(500).send(
      `OAuth Error: ${escapeHtml(err.message)}`
    );
  }
});

// Start server
app.listen(PORT, () => {
  console.log(
    `🚀 Automation Server running on port ${PORT}`
  );

  console.log(
    'YouTube configured:',
    Boolean(process.env.YOUTUBE_REFRESH_TOKEN)
  );

  if (process.env.EXTERNAL_SCHEDULER !== 'true') {
    startDailyScheduler();
  } else {
    console.log(
      '[Scheduler] Internal cron disabled; GitHub Actions active.'
    );
  }
});
