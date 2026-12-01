import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';

const DATA_DIR = path.resolve('data');
const DRAFTS_FILE = path.join(DATA_DIR, 'drafts.json');

let db = null;

if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_DATABASE_URL) {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
    const serviceAccount = raw.startsWith('{')
      ? JSON.parse(raw)
      : JSON.parse(fs.readFileSync(path.resolve(raw), 'utf8'));

    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        databaseURL: process.env.FIREBASE_DATABASE_URL,
      });
    }
    db = admin.database();
    console.log('[Storage] Connected to Firebase Realtime Database');
  } catch (err) {
    console.error('[Storage] Firebase init failed, falling back to local JSON:', err.message);
  }
}

function ensureLocalFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DRAFTS_FILE)) fs.writeFileSync(DRAFTS_FILE, '[]', 'utf8');
}

export async function getAllDrafts() {
  if (db) {
    const snap = await db.ref('political_shorts_drafts').once('value');
    const val = snap.val() || {};
    return Object.values(val).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  ensureLocalFile();
  const list = JSON.parse(fs.readFileSync(DRAFTS_FILE, 'utf8'));
  return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getDraftById(id) {
  const drafts = await getAllDrafts();
  return drafts.find((d) => d.id === id) || null;
}

export async function saveDraft(draft) {
  if (db) {
    await db.ref(`political_shorts_drafts/${draft.id}`).set(draft);
    return draft;
  }
  ensureLocalFile();
  const list = JSON.parse(fs.readFileSync(DRAFTS_FILE, 'utf8'));
  const idx = list.findIndex((d) => d.id === draft.id);
  if (idx >= 0) list[idx] = draft;
  else list.unshift(draft);
  fs.writeFileSync(DRAFTS_FILE, JSON.stringify(list, null, 2), 'utf8');
  return draft;
}

export async function updateDraft(id, patch) {
  const existing = await getDraftById(id);
  if (!existing) throw new Error('Draft not found');
  const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  return saveDraft(updated);
}
