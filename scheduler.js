
import cron from 'node-cron';
import { generatePoliticalShortScript } from './ai.js';
import { generateHindiVoice } from './voice.js';
import { createShortsVideo } from './video.js';
import { saveDraft, updateDraft } from './storage.js';
import { publishToAllPlatforms } from './meta.js';

export async function runDailyJob(customTopic = '') {
  const draftId = `pol_${Date.now()}`;

  console.log(`[Pipeline] Starting political short: ${draftId}`);

  try {
    // 1. AI script generation
    const content = await generatePoliticalShortScript(customTopic);

    console.log(`[Pipeline] Script: "${content.title}"`);

    // 2. Hindi voiceover
    const audioPath = await generateHindiVoice(
      content.script,
      draftId
    );

    console.log(`[Pipeline] Audio: ${audioPath}`);

    // 3. Video generation - NO THUMBNAIL
    const { videoPath } = await createShortsVideo({
      draftId,
      audioPath,
      scriptText: content.script,
      title: content.title,
      visualPrompt: content.visualPrompt,
      musicMood: content.musicMood,
    });

    console.log(`[Pipeline] Video: ${videoPath}`);

    // 4. Save draft
    let draft = {
      id: draftId,
      title: content.title,
      script: content.script,
      description: content.description,
      tags: content.tags,
      keywords: content.keywords,

      // Thumbnail intentionally disabled
      thumbnailText: null,
      thumbnailUrl: null,
      thumbnailPath: null,

      visualPrompt: content.visualPrompt,
      musicMood: content.musicMood,
      topic: content.topic,

      audioUrl: `/media/audio/${draftId}.mp3`,
      videoUrl: `/media/videos/${draftId}.mp4`,

      audioPath,
      videoPath,

      status: 'pending_approval',

      platforms: {
        youtube: null,
        facebook: null,
        instagram: null,
      },

      error: null,
      createdAt: new Date().toISOString(),
    };

    await saveDraft(draft);

    console.log(
      `[Pipeline] Draft ${draftId} saved (pending_approval).`
    );

    // 5. Optional auto-publish
    const auto =
      String(process.env.AUTO_PUBLISH || 'false').toLowerCase() === 'true';

    if (auto) {
      console.log(
        '[Pipeline] AUTO_PUBLISH=true → publishing to all platforms...'
      );

      try {
        draft = await updateDraft(draftId, {
          status: 'approved',
        });

        const results = await publishToAllPlatforms(draft);

        const successCount = [
          results.youtube,
          results.facebook,
          results.instagram,
        ].filter(Boolean).length;

        if (successCount === 0) {
          const details = (results.errors || [])
            .map(
              (item) => `${item.platform}: ${item.message}`
            )
            .join(' | ');

          throw new Error(
            `किसी भी प्लेटफॉर्म पर publish नहीं हुआ। ${details}`
          );
        }

        draft = await updateDraft(draftId, {
          status: 'published',

          platforms: {
            youtube: results.youtube,
            facebook: results.facebook,
            instagram: results.instagram,
          },

          publishErrors: results.errors || [],
          publishedAt: new Date().toISOString(),
        });

        console.log(
          '[Pipeline] Published:',
          JSON.stringify(results, null, 2)
        );

      } catch (err) {
        await updateDraft(draftId, {
          error: err.message,
          status: 'pending_approval',
        });

        console.error(
          '[Pipeline] Auto-publish failed:',
          err.message
        );
      }
    }

    return draft;

  } catch (err) {
    console.error(
      `[Pipeline] Job failed for ${draftId}:`,
      err.message
    );

    throw err;
  }
}

// Daily scheduler
export function startDailyScheduler() {
  const tz = process.env.TZ || 'Asia/Kolkata';

  const slots = [
    { cron: '0 9 * * *', label: '09:00 AM' },
    { cron: '0 16 * * *', label: '04:00 PM' },
    { cron: '0 20 * * *', label: '08:00 PM' },
  ];

  slots.forEach(({ cron: expr, label }) => {
    cron.schedule(
      expr,
      async () => {
        try {
          console.log(
            `[Scheduler] ${label} trigger — generating political short...`
          );

          await runDailyJob();

        } catch (err) {
          console.error(
            `[Scheduler] ${label} job failed:`,
            err.message
          );
        }
      },
      {
        timezone: tz,
      }
    );
  });

  console.log(
    `[Scheduler] Active: 3 videos/day at 09:00, 16:00, 20:00 (${tz})`
  );
}
