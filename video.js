import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 24;

let lastMusicFile = '';

function buildCaptions(scriptText, totalDurationSec) {
  const sentences = String(scriptText || '')
    .split(/[।.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!sentences.length) sentences.push('...');
  const chunks = [];
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    let chunk = '';
    for (const word of words) {
      const next = chunk ? `${chunk} ${word}` : word;
      if (next.length > 38 && chunk) {
        chunks.push(chunk);
        chunk = word;
      } else {
        chunk = next;
      }
    }
    if (chunk) chunks.push(chunk);
  }

  const totalChars = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
  let currentTime = 0;
  return chunks.map((chunk, idx) => {
    const start = currentTime;
    const end =
      idx === chunks.length - 1
        ? totalDurationSec
        : Math.min(totalDurationSec, currentTime + (chunk.length / totalChars) * totalDurationSec);
    currentTime = end;
    return { start, end, text: wrapText(chunk, 19, 2) };
  });
}

async function getAudioDuration(audioPath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    audioPath,
  ]);
  const duration = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Could not read audio duration: ${audioPath}`);
  }
  return duration;
}

function escapeFfmpegPath(filePath) {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

function writeTextAsset(dir, name, content) {
  fs.mkdirSync(dir, { recursive: true });
  const fp = path.join(dir, name);
  const clean = String(content || '')
    .replace(/["']/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
  fs.writeFileSync(fp, clean || ' ', 'utf8');
  return fp;
}

function wrapText(value, maxChars, maxLines = 2) {
  const clean = String(value || '').replace(/["']/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(0, maxChars - 1)).trim()}…`;
  }
  return lines.join('\n');
}

function pickUserMusic(mood = 'serious') {
  const musicDir = path.resolve('assets', 'music');
  if (!fs.existsSync(musicDir)) return null;
  const files = fs
    .readdirSync(musicDir)
    .filter((file) => /\.(mp3|wav|m4a|aac|ogg)$/i.test(file))
    .map((file) => path.join(musicDir, file));
  if (!files.length) return null;

  const moodWords = {
    serious: ['serious', 'news', 'documentary', 'cinematic', 'tension'],
    hopeful: ['hope', 'inspire', 'uplifting', 'positive', 'bright'],
    dramatic: ['dramatic', 'epic', 'trailer', 'tension', 'intense'],
    calm: ['calm', 'soft', 'ambient', 'peaceful', 'chill'],
    energetic: ['energy', 'upbeat', 'sport', 'action', 'happy'],
    emotional: ['emotional', 'sad', 'story', 'piano', 'heart'],
  };
  const terms = moodWords[mood] || moodWords.serious;
  const matched = files.filter((file) =>
    terms.some((term) => path.basename(file).toLowerCase().includes(term))
  );
  if (!matched.length) return null;

  const nonRepeating = matched.filter((f) => f !== lastMusicFile);
  const candidates = nonRepeating.length ? nonRepeating : matched;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastMusicFile = chosen;
  return chosen;
}

async function tryOpenAiBackground(prompt, outPath) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || key.length < 20) return false;
  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
      prompt,
      size: '1024x1536',
      quality: 'medium',
      n: 1,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `OpenAI HTTP ${res.status}`);
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('No b64_json in OpenAI image response');
  fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
  return true;
}

async function tryPollinationsBackground(prompt, outPath) {
  const seed = Math.floor(Math.random() * 999999999);
  const cleanPrompt = String(prompt || '').slice(0, 380);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}` +
    `?width=768&height=1344&seed=${seed}&nologo=true&model=flux`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(22000),
  });
  if (!res.ok) throw new Error(`Pollinations HTTP ${res.status}`);
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('image')) throw new Error(`Non-image response: ${ct}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4096) throw new Error('Image buffer too small');
  fs.writeFileSync(outPath, buf);
  return true;
}

async function generateRichEditorialFallbackBackground(outPath, mood = 'serious') {
  const palettes = {
    serious: { tint: '0x061229', accent: '0xef4444', gold: '0xf59e0b', hue: -10 },
    hopeful: { tint: '0x071f36', accent: '0xf59e0b', gold: '0xfbbf24', hue: 26 },
    dramatic: { tint: '0x1d060d', accent: '0xdc2626', gold: '0xf97316', hue: -32 },
    calm: { tint: '0x06192e', accent: '0x38bdf8', gold: '0xfbbf24', hue: 16 },
    energetic: { tint: '0x200c04', accent: '0xf97316', gold: '0xfacc15', hue: 22 },
    emotional: { tint: '0x170922', accent: '0xfb7185', gold: '0xf59e0b', hue: -20 },
  };
  const p = palettes[mood] || palettes.serious;
  const bundled = path.resolve('assets', 'backgrounds', 'newsroom.png');

  if (fs.existsSync(bundled)) {
    const zoomScale = 1.12 + (Math.floor(Math.random() * 14) / 100);
    const scaledW = Math.round(WIDTH * zoomScale);
    const scaledH = Math.round(HEIGHT * zoomScale);
    const maxOffsetX = Math.max(0, scaledW - WIDTH);
    const cropX = Math.floor(Math.random() * (maxOffsetX + 1));
    const cropY = Math.floor(Math.random() * Math.max(1, Math.min(90, scaledH - HEIGHT)));

    await execFileAsync('ffmpeg', [
      '-y', '-i', bundled,
      '-vf',
      `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT}:${cropX}:${cropY},` +
      `hue=h=${p.hue}:s=1.25,eq=contrast=1.16:brightness=0.03,vignette=PI/5,` +
      `drawbox=x=0:y=0:w=${WIDTH}:h=24:color=${p.accent}:t=fill,` +
      `drawbox=x=0:y=24:w=${WIDTH}:h=10:color=${p.gold}:t=fill,` +
      `drawbox=x=54:y=110:w=220:h=52:color=${p.accent}@0.92:t=fill,` +
      `drawbox=x=806:y=110:w=220:h=52:color=${p.gold}@0.90:t=fill`,
      '-frames:v', '1', outPath,
    ]);
    return outPath;
  }

  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', `color=c=${p.tint}:s=${WIDTH}x${HEIGHT}:d=1`,
    '-frames:v', '1', outPath,
  ]);
  return outPath;
}

async function generateAiBackground({ prompt, draftId, mood = 'serious' }) {
  const outDir = path.resolve('output', 'backgrounds');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${draftId}.png`);

  if (String(process.env.AI_BACKGROUND_GENERATION || 'true').toLowerCase() === 'false') {
    return generateRichEditorialFallbackBackground(outPath, mood);
  }

  const provider = String(process.env.AI_IMAGE_PROVIDER || 'auto').toLowerCase();
  const finalPrompt = [
    'Create a striking 9:16 vertical editorial background visual for a Hindi political explainer video.',
    'Scene:',
    String(prompt || 'Indian parliament and civic governance symbolic editorial art').slice(0, 850),
    `Mood: ${mood}.`,
    'Cinematic lighting, clean center area for captions. Strictly NO text, NO words, NO letters, NO numbers, NO logos, NO watermarks.',
  ].join(' ');

  if (provider === 'openai' || provider === 'auto') {
    try {
      const ok = await tryOpenAiBackground(finalPrompt, outPath);
      if (ok) {
        console.log(`[AI Background] Fresh OpenAI background created: ${outPath}`);
        return outPath;
      }
    } catch (err) {
      if (provider === 'openai') {
        console.warn(`[AI Background] OpenAI failed (${err.message}), using newsroom studio visual.`);
        return generateRichEditorialFallbackBackground(outPath, mood);
      }
    }
  }

  if (provider === 'pollinations' || provider === 'auto') {
    try {
      await tryPollinationsBackground(finalPrompt, outPath);
      console.log(`[AI Background] Fresh AI background created: ${outPath}`);
      return outPath;
    } catch (err) {
      console.warn(`[AI Background] Online AI image unavailable (${err.message}), using graded newsroom studio visual.`);
    }
  }

  return generateRichEditorialFallbackBackground(outPath, mood);
}

/**
 * Gemini AI Premium Thumbnail Generator
 * Uses GEMINI_API_KEY to generate a complete premium 9:16 political thumbnail
 * directly matching the AI-selected headline, thumbnailText, and visual prompt.
 */
async function generateGeminiPremiumThumbnail({
  outPath,
  title = '',
  thumbnailText = '',
  thumbnailPrompt = '',
  mood = 'serious',
  referenceImagePath = '',
}) {
  const enabled = String(process.env.GEMINI_THUMBNAIL_ENABLED || 'true').toLowerCase() !== 'false';
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!enabled || !apiKey || apiKey.length < 15 || /replace|your-|example/i.test(apiKey)) {
    return false;
  }

  const cleanTitle = String(title || '').replace(/#shorts/gi, '').replace(/["']/g, '').trim();
  const cleanBadge = String(thumbnailText || 'बड़ा विश्लेषण').replace(/["']/g, '').trim();

  const promptText = [
    'Create a high-CTR premium vertical 9:16 thumbnail design for an Indian political YouTube Short.',
    `Headline / Title context: "${cleanTitle}".`,
    `Badge text to render clearly in bold Hindi: "${cleanBadge}".`,
    `Main high-CTR Hindi headline text to render clearly: "${cleanTitle.slice(0, 48)}".`,
    'Visual scene:',
    String(thumbnailPrompt || 'An Indian political leader speaking at a press podium with broadcast microphones in front of Parliament architecture, dramatic navy blue, gold, and crimson studio rim lighting').slice(0, 750),
    `Mood: ${mood}.`,
    'Style: flat front-facing full-bleed high-contrast broadcast thumbnail graphic, deep navy blue, gold, and crimson editorial framing, bold readable Devanagari typography over a dark bottom plate, no watermarks or clutter.',
  ].join(' ');

  const candidateModels = [
    process.env.GEMINI_IMAGE_MODEL?.trim(),
    'gemini-2.5-flash-image',
    'gemini-2.0-flash-exp-image-generation',
  ].filter(Boolean);

  const uniqueModels = [...new Set(candidateModels)];
  const parts = [{ text: promptText }];

  if (referenceImagePath && fs.existsSync(referenceImagePath)) {
    try {
      const imgBuf = fs.readFileSync(referenceImagePath);
      if (imgBuf.length > 0 && imgBuf.length < 8 * 1024 * 1024) {
        const ext = path.extname(referenceImagePath).toLowerCase();
        const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
        parts.push({
          inlineData: {
            mimeType,
            data: imgBuf.toString('base64'),
          },
        });
      }
    } catch {}
  }

  for (const model of uniqueModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
          },
        }),
        signal: AbortSignal.timeout(35000),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || `HTTP ${res.status}`);
      }

      const respParts = data.candidates?.[0]?.content?.parts || [];
      for (const p of respParts) {
        const inline = p.inlineData || p.inline_data;
        if (inline?.data) {
          const rawImg = Buffer.from(inline.data, 'base64');
          const tempRawPath = `${outPath}.gemini_raw.png`;
          fs.writeFileSync(tempRawPath, rawImg);
          try {
            await execFileAsync('ffmpeg', [
              '-y',
              '-i',
              tempRawPath,
              '-vf',
              `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},eq=contrast=1.08:saturation=1.12`,
              '-frames:v',
              '1',
              '-q:v',
              '2',
              outPath,
            ]);
          } finally {
            try { fs.unlinkSync(tempRawPath); } catch {}
          }
          console.log(`[Gemini Thumbnail] Premium thumbnail created via ${model}: ${outPath}`);
          return true;
        }
      }
    } catch (err) {
      console.warn(`[Gemini Thumbnail] Model ${model} skipped/failed: ${err.message}`);
    }
  }

  return false;
}

function getMoodVisualStyle(mood = 'serious') {
  const styles = {
    serious: { accent: '#ef4444', tint: '#06101d@0.20', sat: 1.02, label: 'POLITICS / ANALYSIS' },
    hopeful: { accent: '#f59e0b', tint: '#081a2b@0.16', sat: 1.14, label: 'FUTURE / POLICY' },
    dramatic: { accent: '#dc2626', tint: '#12060c@0.24', sat: 1.18, label: 'BREAKING / DEBATE' },
    calm: { accent: '#38bdf8', tint: '#071526@0.18', sat: 0.96, label: 'EXPLAINED / FACTS' },
    energetic: { accent: '#f97316', tint: '#140c05@0.18', sat: 1.20, label: 'TRENDING / INDIA' },
    emotional: { accent: '#fb7185', tint: '#140b14@0.20', sat: 1.04, label: 'GROUND REALITY' },
  };
  return styles[mood] || styles.serious;
}

function getMoodMusicRecipe(mood = 'serious') {
  const recipes = {
    serious: { f1: 110.0, f2: 164.81, f3: 220.0, noiseAmp: 0.010, lpFreq: 540, pulseHz: 1.2 },
    hopeful: { f1: 130.81, f2: 196.0, f3: 261.63, noiseAmp: 0.007, lpFreq: 980, pulseHz: 1.8 },
    dramatic: { f1: 98.0, f2: 138.59, f3: 196.0, noiseAmp: 0.016, lpFreq: 460, pulseHz: 2.3 },
    calm: { f1: 146.83, f2: 220.0, f3: 293.66, noiseAmp: 0.008, lpFreq: 680, pulseHz: 0.9 },
    energetic: { f1: 123.47, f2: 185.0, f3: 246.94, noiseAmp: 0.012, lpFreq: 1150, pulseHz: 2.7 },
    emotional: { f1: 110.0, f2: 174.61, f3: 220.0, noiseAmp: 0.009, lpFreq: 740, pulseHz: 1.1 },
  };
  return recipes[mood] || recipes.serious;
}

async function generateAutoBgm(durationSec, outPath, mood = 'serious') {
  const duration = Math.max(5, Math.ceil(durationSec) + 1);
  const r = getMoodMusicRecipe(mood);
  const fadeOutStart = Math.max(0, duration - 1.5);

  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', `sine=frequency=${r.f1}:sample_rate=44100:duration=${duration}`,
    '-f', 'lavfi', '-i', `sine=frequency=${r.f2}:sample_rate=44100:duration=${duration}`,
    '-f', 'lavfi', '-i', `sine=frequency=${r.f3}:sample_rate=44100:duration=${duration}`,
    '-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=${r.noiseAmp}:sample_rate=44100:duration=${duration}`,
    '-filter_complex',
    [
      `[0:a]volume=0.14,lowpass=f=${r.lpFreq}[p1]`,
      `[1:a]volume=0.09,lowpass=f=${r.lpFreq}[p2]`,
      `[2:a]volume=0.06,lowpass=f=${r.lpFreq}[p3]`,
      `[3:a]volume=0.07,highpass=f=120,lowpass=f=${r.lpFreq}[n1]`,
      `[p1][p2][p3][n1]amix=inputs=4:duration=first,tremolo=f=${r.pulseHz}:d=0.25,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=1.4[aout]`,
    ].join(';'),
    '-map', '[aout]',
    '-c:a', 'aac',
    '-b:a', '128k',
    outPath,
  ]);
  return outPath;
}

function resolveDevanagariFont() {
  const candidates = [
    process.env.DEVANAGARI_FONT,
    'C:\\Windows\\Fonts\\Nirmala.ttc',
    '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf',
    '/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf',
    '/System/Library/Fonts/Kohinoor.ttc',
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function ffmpegFontOption() {
  const font = resolveDevanagariFont();
  if (!font) return '';
  return `fontfile='${escapeFfmpegPath(font)}':`;
}

function getBgVolume() {
  const parsed = Number.parseFloat(process.env.BGM_VOLUME || '0.22');
  return Number.isFinite(parsed) ? Math.min(0.35, Math.max(0.08, parsed)) : 0.22;
}

export async function createShortsVideo({
  draftId,
  audioPath,
  scriptText,
  title = '',
  thumbnailText = '',
  visualPrompt = '',
  thumbnailPrompt = '',
  musicMood = 'serious',
}) {
  const videoDir = path.resolve('output', 'videos');
  const thumbDir = path.resolve('output', 'thumbnails');
  const audioDir = path.resolve('output', 'audio');
  const tmpTxtDir = path.resolve('output', 'tmp_text', draftId);
  for (const dir of [videoDir, thumbDir, audioDir, tmpTxtDir]) fs.mkdirSync(dir, { recursive: true });

  const outMp4 = path.join(videoDir, `${draftId}.mp4`);
  const thumbPath = path.join(thumbDir, `${draftId}.jpg`);
  const autoBgmPath = path.join(audioDir, `${draftId}_bgm.aac`);

  const backgroundPath = await generateAiBackground({
    prompt: visualPrompt || `${title}. ${scriptText}`,
    draftId,
    mood: musicMood,
  });

  const thumbBgPath = await generateAiBackground({
    prompt: thumbnailPrompt || visualPrompt || `High-CTR Indian political broadcast podium visual for ${title}`,
    draftId: `${draftId}_thumb_hero`,
    mood: musicMood,
  });

  const hasBackground = fs.existsSync(backgroundPath);
  const duration = await getAudioDuration(audioPath);
  const targetDuration = Math.min(59, Math.ceil(duration) + 0.4);
  const safeTitle = wrapText(title || 'राजनीति आज', 25, 2);
  const safeThumb = wrapText(thumbnailText || title || 'राजनीति विश्लेषण', 16, 2);
  const fontOption = ffmpegFontOption();
  const captions = buildCaptions(scriptText, duration);
  const style = getMoodVisualStyle(musicMood);

  const musicEnabled = String(process.env.AI_MUSIC_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
  let bgmPath = null;
  if (musicEnabled) {
    bgmPath = pickUserMusic(musicMood);
    if (!bgmPath) {
      console.log(`[AI Music] Synthesizing fresh ${musicMood} mood background track...`);
      await generateAutoBgm(targetDuration, autoBgmPath, musicMood);
      bgmPath = autoBgmPath;
    }
  } else {
    console.log('[AI Music] Disabled by AI_MUSIC_ENABLED=false; using voice only.');
  }

  const bgInput = hasBackground
    ? ['-loop', '1', '-framerate', String(FPS), '-i', backgroundPath]
    : ['-f', 'lavfi', '-i', `color=c=#091120:s=${WIDTH}x${HEIGHT}:r=${FPS}:d=${targetDuration}`];

  const titleTxtFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, 'title.txt', safeTitle));
  const labelTxtFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, 'label.txt', style.label));
  const bgmVolume = getBgVolume();

  const filterParts = [
    `[0:v]scale=1200:2134:force_original_aspect_ratio=increase,crop=1200:2134,zoompan=z='min(zoom+0.0006,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${WIDTH}x${HEIGHT}:fps=${FPS},setsar=1,eq=saturation=${style.sat},drawbox=x=0:y=0:w=${WIDTH}:h=${HEIGHT}:color=${style.tint}:t=fill,drawbox=x=0:y=0:w=${WIDTH}:h=14:color=${style.accent}:t=fill,drawbox=x=42:y=74:w=996:h=250:color=#08111f@0.86:t=fill[base]`,
    `[base]drawtext=${fontOption}textfile='${labelTxtFile}':fontcolor=#fca5a5:fontsize=25:x=75:y=104[head]`,
    `[head]drawtext=${fontOption}textfile='${titleTxtFile}':fontcolor=white:fontsize=38:line_spacing=10:x=75:y=157[vhead]`,
    `[1:a]showwaves=s=1000x100:mode=cline:rate=${FPS}:colors=${style.accent}|#fb923c[waves]`,
    `[vhead][waves]overlay=40:1730[vbase]`,
  ];

  let captionInput = 'vbase';
  captions.forEach((caption, index) => {
    const captionOutput = `caption${index}`;
    const capTxtFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, `cap_${index}.txt`, caption.text));
    filterParts.push(
      `[${captionInput}]drawtext=${fontOption}textfile='${capTxtFile}':fontcolor=white:fontsize=48:line_spacing=12:x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxcolor=black@0.72:boxborderw=28:enable='between(t,${caption.start.toFixed(3)},${caption.end.toFixed(3)})'[${captionOutput}]`
    );
    captionInput = captionOutput;
  });

  filterParts.push(`[${captionInput}]null[v]`, `[1:a]volume=1.0[voice]`);
  if (bgmPath) {
    filterParts.push(
      `[2:a]volume=${bgmVolume},afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, targetDuration - 1.3)}:d=1.1[bgm]`,
      `[voice][bgm]amix=inputs=2:duration=first:dropout_transition=2,aformat=sample_rates=48000:channel_layouts=stereo,alimiter=limit=0.95[aout]`
    );
  } else {
    filterParts.push(`[voice]aformat=sample_rates=48000:channel_layouts=stereo,alimiter=limit=0.95[aout]`);
  }

  const filterComplex = filterParts.join(';');

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        ...bgInput,
        '-i',
        audioPath,
        ...(bgmPath ? ['-stream_loop', '-1', '-i', bgmPath] : []),
        '-filter_complex',
        filterComplex,
        '-map',
        '[v]',
        '-map',
        '[aout]',
        '-t',
        String(targetDuration),
        '-r',
        String(FPS),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-threads',
        '1',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        outMp4,
      ],
      { maxBuffer: 25 * 1024 * 1024 }
    );

    const titleHeadline = wrapText(
      String(title || safeThumb || 'राजनीति विश्लेषण').replace(/#shorts/gi, '').trim(),
      14,
      3
    );

    const geminiDone = await generateGeminiPremiumThumbnail({
      outPath: thumbPath,
      title,
      thumbnailText: safeThumb,
      thumbnailPrompt: thumbnailPrompt || visualPrompt,
      mood: musicMood,
      referenceImagePath: thumbBgPath || backgroundPath,
    });

    if (!geminiDone) {
      await createPremiumThumbnail({
        outPath: thumbPath,
        mainText: titleHeadline,
        subText: safeThumb,
        backgroundPath: thumbBgPath || backgroundPath,
        accentColor: style.accent,
        tmpTxtDir,
      });
    }
  } finally {
    if (fs.existsSync(autoBgmPath)) {
      try { fs.unlinkSync(autoBgmPath); } catch {}
    }
    if (fs.existsSync(tmpTxtDir)) {
      try { fs.rmSync(tmpTxtDir, { recursive: true, force: true }); } catch {}
    }
  }

  return { videoPath: outMp4, thumbnailPath: thumbPath };
}

export async function createPremiumThumbnail({
  outPath,
  mainText,
  subText,
  backgroundPath = path.resolve('assets', 'backgrounds', 'newsroom.png'),
  accentColor = '#ef4444',
  tmpTxtDir = path.resolve('output', 'tmp_text', 'thumb_default'),
}) {
  const hasBackground = fs.existsSync(backgroundPath);
  const fontOption = ffmpegFontOption();
  const mainWrapped = wrapText(mainText || 'राजनीति विश्लेषण', 14, 3);
  const badgeWrapped = wrapText(subText || 'बड़ा विश्लेषण', 22, 1);

  const badgeFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, 'thumb_badge.txt', badgeWrapped));
  const mainFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, 'thumb_main.txt', mainWrapped));
  const footerFile = escapeFfmpegPath(writeTextAsset(tmpTxtDir, 'thumb_footer.txt', 'HIGH CTR ANALYSIS • SHORTS'));

  const input = hasBackground
    ? ['-loop', '1', '-i', backgroundPath]
    : ['-f', 'lavfi', '-i', `color=c=#091120:s=${WIDTH}x${HEIGHT}:d=1`];

  const filters = [
    `[0:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},eq=contrast=1.14:saturation=1.18,vignette=PI/6,` +
    `drawbox=x=0:y=0:w=${WIDTH}:h=24:color=${accentColor}:t=fill,` +
    `drawbox=x=0:y=24:w=${WIDTH}:h=10:color=#f59e0b:t=fill,` +
    `drawbox=x=44:y=1080:w=${WIDTH - 88}:h=760:color=#040914@0.90:t=fill,` +
    `drawbox=x=44:y=1072:w=${WIDTH - 88}:h=10:color=#f59e0b:t=fill,` +
    `drawbox=x=44:y=1080:w=14:h=760:color=${accentColor}:t=fill,` +
    `drawbox=x=${WIDTH - 58}:y=1080:w=14:h=760:color=${accentColor}:t=fill[bg]`,
    `[bg]drawtext=${fontOption}textfile='${badgeFile}':fontcolor=#fef08a:fontsize=40:x=(w-text_w)/2:y=1132:box=1:boxcolor=#991b1b@0.95:boxborderw=16[badge]`,
    `[badge]drawtext=${fontOption}textfile='${mainFile}':fontcolor=white:borderw=5:bordercolor=#020617:fontsize=74:line_spacing=20:x=(w-text_w)/2:y=1245[main]`,
    `[main]drawtext=${fontOption}textfile='${footerFile}':fontcolor=#fbbf24:fontsize=34:x=(w-text_w)/2:y=1765[vout]`,
  ].join(';');

  await execFileAsync(
    'ffmpeg',
    ['-y', ...input, '-filter_complex', filters, '-map', '[vout]', '-frames:v', '1', '-q:v', '2', outPath],
    { maxBuffer: 10 * 1024 * 1024 }
  );
  return outPath;
}
