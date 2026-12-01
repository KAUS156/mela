import fs from 'fs';
import path from 'path';

const USED_TOPICS_FILE = path.resolve('data', 'used_topics.json');

const FALLBACK_TOPICS = [
  'केंद्र सरकार के नए फैसले और आम आदमी की जेब पर सीधा असर',
  'आगामी विधानसभा चुनावों से पहले पार्टियों की गुप्त रणनीति',
  'युवा बेरोजगारी और नई भर्ती नीति — आंकड़ों के पीछे की असली कहानी',
  'महंगाई, पेट्रोल-डीज़ल और टैक्स का गणित — आम परिवार पर क्या असर?',
  'किसान आय, MSP और नई कृषि नीति — समाधान कहां अटका है?',
  'आरक्षण और सामाजिक न्याय — सुप्रीम कोर्ट से संसद तक की बहस',
  'सत्ता पक्ष बनाम विपक्ष — सदन के अंदर और बाहर की सियासी चाल',
  'सोशल मीडिया पर वायरल राजनीतिक दावे — सच और झूठ का फर्क',
  'नई शिक्षा नीति और प्रतियोगी परीक्षाएं — छात्रों की सबसे बड़ी चिंता',
  'सीमा सुरक्षा और भारत की विदेश नीति — दुनिया में बढ़ती ताकत',
  'महिला आरक्षण और सुरक्षा कानून — ज़मीनी बदलाव कितना हुआ?',
  'डिजिटल इंडिया, UPI और नया डेटा कानून — आपकी प्राइवेसी कितनी सुरक्षित?',
  'जाति जनगणना की मांग और बदलते चुनावी समीकरण',
  'संविधान, राज्यपाल और राज्य सरकारों के अधिकार — आसान भाषा में समझें',
  'चुनाव सुधार, EVM और मतदाता जागरूकता — लोकतंत्र की असली ताकत',
  'स्मार्ट सिटी, एक्सप्रेसवे और बुनियादी ढांचा — विकास की रफ्तार का सच',
];

function loadUsedTopics() {
  try {
    if (!fs.existsSync(USED_TOPICS_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(USED_TOPICS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveUsedTopic(topic) {
  try {
    const dir = path.dirname(USED_TOPICS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const prev = loadUsedTopics();
    const norm = String(topic || '').trim().toLowerCase();
    if (!norm) return;
    const updated = [norm, ...prev.filter((t) => t !== norm)].slice(0, 120);
    fs.writeFileSync(USED_TOPICS_FILE, JSON.stringify(updated, null, 2), 'utf8');
  } catch {}
}

function isInvalidFeedTitle(title) {
  const t = String(title || '').toLowerCase();
  return (
    t.includes('google news') ||
    t.includes('google समाचार') ||
    t.includes('indian politics news') ||
    t.includes('भारत राजनीति ताजा खबर') ||
    t.startsWith('"') && t.includes('google')
  );
}

async function fetchGoogleNewsTopics() {
  const queries = [
    'भारत राजनीति संसद सरकार',
    'चुनाव राजनीति भारत',
    'प्रधानमंत्री मुख्यमंत्री फैसला',
    'सुप्रीम कोर्ट राजनीति भारत',
  ];

  const topics = [];
  for (const q of queries) {
    try {
      const url =
        'https://news.google.com/rss/search?' +
        new URLSearchParams({ q, hl: 'hi', gl: 'IN', ceid: 'IN:hi' }).toString();

      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PoliticalShortsAI/3.2)' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const xml = await res.text();

      // Only parse titles inside <item>...</item> so channel <title> is NEVER picked!
      const itemRegex = /<item>([\s\S]*?)<\/item>/g;
      let itemMatch;
      let count = 0;
      while ((itemMatch = itemRegex.exec(xml)) !== null && count < 10) {
        const itemXml = itemMatch[1];
        const titleMatch = /<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/.exec(itemXml);
        const title = (titleMatch?.[1] || titleMatch?.[2] || '').trim();
        if (title && title.length > 18 && title.length < 130 && !isInvalidFeedTitle(title)) {
          topics.push(title);
          count++;
        }
      }
    } catch {}
  }
  return [...new Set(topics)];
}

function headlineToAngle(headline) {
  const h = String(headline || '')
    .replace(/\s*-\s*(BBC|NDTV|Aaj Tak|India Today|ABP|Times of India|Reuters|Jagran|DD News|Amar Ujala|Navbharat|Zee News|News18|Google समाचार|Google News).*$/i, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (h.length < 15 || isInvalidFeedTitle(h)) return null;
  return h;
}

export async function getTrendingPoliticalTopic(customTopic = '') {
  if (customTopic && customTopic.trim()) {
    const clean = customTopic.trim();
    saveUsedTopic(clean);
    return clean;
  }

  const used = new Set(loadUsedTopics());

  try {
    const headlines = await fetchGoogleNewsTopics();
    const angles = headlines.map(headlineToAngle).filter(Boolean);
    const fresh = angles.filter((a) => !used.has(a.toLowerCase()));
    const pool = fresh.length > 0 ? fresh : angles;

    if (pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * Math.min(pool.length, 12))];
      saveUsedTopic(pick);
      console.log(`[AI Trends] Fresh live topic selected: ${pick}`);
      return pick;
    }
  } catch (err) {
    console.warn('[AI Trends] Live fetch fallback:', err.message);
  }

  const freshFallback = FALLBACK_TOPICS.filter((t) => !used.has(t.toLowerCase()));
  const fbPool = freshFallback.length > 0 ? freshFallback : FALLBACK_TOPICS;
  const fb = fbPool[Math.floor(Math.random() * fbPool.length)];
  saveUsedTopic(fb);
  console.log(`[AI Trends] Fresh curated topic selected: ${fb}`);
  return fb;
}
