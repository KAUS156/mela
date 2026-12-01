import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} Render Environment में सेट नहीं है।`);
  return value;
}

export async function uploadVideoToCloudinary(videoPath) {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('Cloudinary: Video file नहीं मिली।');
  }

  const cloudName = required('CLOUDINARY_CLOUD_NAME');
  const apiKey = required('CLOUDINARY_API_KEY');
  const apiSecret = required('CLOUDINARY_API_SECRET');
  const timestamp = Math.floor(Date.now() / 1000);

  const params = {
    folder: 'political-shorts',
    timestamp: String(timestamp),
    unique_filename: 'true',
    use_filename: 'true',
    overwrite: 'false',
  };

  const signatureBase = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  const signature = crypto
    .createHash('sha1')
    .update(`${signatureBase}${apiSecret}`)
    .digest('hex');

  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(videoPath)], { type: 'video/mp4' }), path.basename(videoPath));
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', params.folder);
  form.append('unique_filename', params.unique_filename);
  form.append('use_filename', params.use_filename);
  form.append('overwrite', params.overwrite);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(180000),
  });
  const data = await response.json();
  if (!response.ok || !data.secure_url) {
    throw new Error(`Cloudinary upload failed: ${data.error?.message || `HTTP ${response.status}`}`);
  }
  console.log('[Cloudinary] Video uploaded:', data.secure_url);
  return data.secure_url;
}
