import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export async function generateHindiVoice(scriptText, draftId) {
  const audioDir = path.resolve('output', 'audio');
  if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });

  const outMp3 = path.join(audioDir, `${draftId}.mp3`);
  const txtFile = path.join(audioDir, `${draftId}.txt`);
  const provider = (process.env.TTS_PROVIDER || 'edge').toLowerCase();

  if (provider === 'openai' && process.env.OPENAI_API_KEY) {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_TTS_MODEL || 'tts-1',
        voice: process.env.OPENAI_TTS_VOICE || 'alloy',
        input: scriptText,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI TTS error: ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(outMp3, buffer);
    return outMp3;
  }

  // Free Microsoft Edge TTS
  const voice = process.env.EDGE_TTS_VOICE || 'hi-IN-MadhurNeural';
  fs.writeFileSync(txtFile, scriptText, 'utf8');

  try {
    await execFileAsync('edge-tts', [
      '--voice',
      voice,
      '--file',
      txtFile,
      '--write-media',
      outMp3,
    ]);
  } catch {
    await execFileAsync('python', [
      '-m',
      'edge_tts',
      '--voice',
      voice,
      '--file',
      txtFile,
      '--write-media',
      outMp3,
    ]);
  } finally {
    if (fs.existsSync(txtFile)) fs.unlinkSync(txtFile);
  }

  if (!fs.existsSync(outMp3)) {
    throw new Error(
      'ऑडियो नहीं बनी। चलाएँ: pip install edge-tts  और सुनिश्चित करें कि इंटरनेट उपलब्ध है।'
    );
  }

  return outMp3;
}
