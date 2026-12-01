
import { getTrendingPoliticalTopic } from './trends.js';

function cleanTitleForDisplay(rawTitle, topic) {
  const t = String(rawTitle || topic || 'राजनीति विश्लेषण')
    .replace(/#shorts/gi, '')
    .replace(/#[\u0900-\u097FA-Za-z0-9_]+/g, '')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t || String(topic || 'राजनीति विश्लेषण').trim();
}

const VISUAL_ARCHETYPES = [
  'an Indian political leader speaking at a press podium with broadcast microphones in front of Parliament architecture',
  'a composed Indian statesman addressing a high-stakes evening press conference with dramatic studio rim lighting',
  'an Indian political strategist standing before illuminated Parliament pillars and press cameras at twilight',
  'a dramatic Indian newsroom and Parliament dome backdrop with a leader silhouette at a podium and glowing spotlight beams',
  'an intense political debate stage in New Delhi with broadcast microphones, Parliament silhouette, and golden-crimson lighting',
];

function pickVisualArchetype(seed = 0) {
  return VISUAL_ARCHETYPES[Math.abs(seed) % VISUAL_ARCHETYPES.length];
}

function buildTitleDrivenVisualPrompt(titleText, topic, mood, seed = 0) {
  const lightingByMood = {
    serious: 'deep navy blue, warm gold, and crimson rim lighting, high-contrast editorial look',
    hopeful: 'golden sunrise light rays over New Delhi skyline, deep royal blue and saffron highlights',
    dramatic: 'intense crimson and dark charcoal studio spotlight, sharp dramatic contrast',
    calm: 'twilight indigo sky, crisp gold architectural highlights, clean editorial composition',
    energetic: 'vibrant saffron, gold, and electric navy broadcast studio glow',
    emotional: 'warm documentary golden-hour lighting with deep slate blue shadows',
  }[mood] || 'deep navy blue, gold, and crimson rim lighting, high-contrast editorial look';

  return `Premium 9:16 vertical Indian political YouTube Shorts visual for headline "${titleText}" (context: "${topic}"). Features ${pickVisualArchetype(seed)}, ${lightingByMood}. Clean composition with clear framing. Strictly NO text, NO letters, NO words, NO numbers, NO watermarks, NO channel logos.`;
}

function buildTitleDrivenThumbText(titleText, topic) {
  const base = cleanTitleForDisplay(titleText, topic)
    .replace(/[A-Za-z|—–-]+/g, ' ')
    .replace(/[?।!.,:;'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const stopWords = new Set([
    'और', 'का', 'की', 'के', 'में', 'पर', 'से', 'को',
    'है', 'हैं', 'क्या', 'क्यों', 'लिए', 'वाला', 'वाले',
    'वाली', 'एक', 'यह', 'असली', 'सच'
  ]);

  const words = base.split(' ').filter(
    (w) => w.length >= 2 && !stopWords.has(w)
  );

  if (words.length >= 2) {
    return words.slice(0, 3).join(' ') + '?';
  }

  return (words[0] || 'बड़ा फैसला') + '?';
}

function detectMoodFromText(text) {
  const lower = String(text || '').toLowerCase();

  if (/बेरोजगारी|युवा|विकास|डिजिटल|भविष्य|योजना|hope|growth/i.test(lower)) return 'hopeful';
  if (/संकट|विवाद|टकराव|आंदोलन|सुप्रीम कोर्ट|हमला|खतरा|खेल|crisis|clash|protest/i.test(lower)) return 'dramatic';
  if (/स्मृति|श्रद्धांजलि|परिवार|किसान|भावना|tribute|memorial/i.test(lower)) return 'emotional';
  if (/चुनाव|अभियान|रणनीति|रैली|election|campaign/i.test(lower)) return 'energetic';
  if (/संविधान|कानून|नीति|बजट|विदेश/i.test(lower)) return 'calm';

  return 'serious';
}

function buildBuiltInFallbackScript(topic) {
  const seed = Math.floor(Math.random() * 10000);
  const cleanTopic = cleanTitleForDisplay(topic, 'भारतीय राजनीति');

  const titleStyles = [
    `${cleanTopic.slice(0, 44)} — बड़ा खेल शुरू? #shorts`,
    `क्या बदलने वाला है? ${cleanTopic.slice(0, 40)} #shorts`,
    `${cleanTopic.slice(0, 44)} — चौंकाने वाला सच! #shorts`,
    `अब आगे क्या होगा? ${cleanTopic.slice(0, 42)} #shorts`,
  ];

  const title = titleStyles[seed % titleStyles.length]
    .replace(/\s+/g, ' ')
    .replace(/\s+—/g, ' —')
    .trim()
    .slice(0, 95);

  const cleanT = cleanTitleForDisplay(title, cleanTopic);
  const mood = detectMoodFromText(`${cleanT} ${cleanTopic}`);

  return {
    title,
    script: `क्या आपने ध्यान दिया कि "${cleanTopic}" पर इस समय सबसे बड़ी बहस क्यों छिड़ी हुई है? ऊपर से यह खबर जितनी सीधी दिखती है, इसके पीछे की राजनीति उतनी ही गहरी है। पहला बड़ा कारण यह है कि आने वाले चुनावी और नीतिगत समीकरणों पर इसका सीधा असर पड़ने वाला है। दूसरा पहलू यह है कि आम जनता और युवाओं के सामने अब असली सवाल सिर्फ बयानों का नहीं, बल्कि ज़मीनी नतीजों का है। तीसरा और सबसे निर्णायक मोड़ यह है कि विपक्ष और सत्ता पक्ष दोनों इसे अपने पक्ष में मोड़ने की तैयारी में हैं। आपकी इस पूरे मामले पर क्या राय है? कमेंट में जरूर लिखें।`,
    description: `${cleanT}\n\n#राजनीति #भारतीयराजनीति #shorts #hindishorts #news`,
    tags: ['राजनीति', 'भारतीय राजनीति', 'हिंदी शॉर्ट्स', 'shorts', 'news'],
    keywords: ['राजनीति', 'भारत', 'विश्लेषण', 'नीति', 'shorts'],
    thumbnailText: buildTitleDrivenThumbText(cleanT, cleanTopic),
    visualPrompt: buildTitleDrivenVisualPrompt(cleanT, cleanTopic, mood, seed),
    musicMood: mood,
    topic: cleanTopic,
  };
}

function isUsableKey(key) {
  const k = String(key || '').trim();
  return k.length > 15 && !/replace|your-|example|dummy/i.test(k);
}

async function callGroqFree(systemPrompt, userPrompt) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!isUsableKey(key)) return null;

  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.85,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);

  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

async function callGeminiFree(systemPrompt, userPrompt) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!isUsableKey(key)) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }]
      }],
      generationConfig: {
        temperature: 0.85,
        responseMimeType: 'application/json'
      },
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);

  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callOllamaLocal(systemPrompt, userPrompt) {
  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const model = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b';

  const res = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: `${systemPrompt}\n\n${userPrompt}`,
      format: 'json',
      stream: false,
      options: { temperature: 0.85 },
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) throw new Error(`Ollama (${res.status}) उपलब्ध नहीं है`);

  const data = await res.json();
  return data.response || '';
}

async function callOpenAIOptional(systemPrompt, userPrompt) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!isUsableKey(key)) return null;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.85,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);

  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

function cleanThumbFromTitle(thumbText, selectedTitle, fallbackTopic) {
  const t = String(thumbText || '')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const banned = /^(आप जानते हैं\??|क्या आप जानते हैं\??|कोई शब्द नहीं|राजनीति|थंबनेल|ब्रेकिंग न्यूज़)$/i;

  if (
    !t ||
    t.length > 26 ||
    banned.test(t) ||
    /थंबनेल|instruction|उदाहरण|शब्द/i.test(t)
  ) {
    return buildTitleDrivenThumbText(selectedTitle, fallbackTopic);
  }

  return t;
}

function cleanMusicMood(value, selectedTitle, fallbackTopic) {
  const allowed = [
    'serious',
    'hopeful',
    'dramatic',
    'calm',
    'energetic',
    'emotional'
  ];

  const mood = String(value || '').toLowerCase().trim();

  return allowed.includes(mood)
    ? mood
    : detectMoodFromText(`${selectedTitle} ${fallbackTopic}`);
}

function parseScriptResponse(rawText, fallbackTopic, seed = 0) {
  try {
    const cleaned = rawText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);

    const title = String(
      parsed.title || `${fallbackTopic} #shorts`
    ).slice(0, 95);

    const displayTitle = cleanTitleForDisplay(title, fallbackTopic);
    const mood = cleanMusicMood(parsed.musicMood, displayTitle, fallbackTopic);

    const rawVisual = String(parsed.visualPrompt || '').trim();

    const visualPrompt = rawVisual.length >= 25
      ? `${rawVisual.slice(0, 720)} Aligned with headline: "${displayTitle}".`
      : buildTitleDrivenVisualPrompt(displayTitle, fallbackTopic, mood, seed);

    return {
      title,
      script: String(parsed.script || '').trim() ||
        buildBuiltInFallbackScript(fallbackTopic).script,
      description: String(
        parsed.description ||
        `${displayTitle}\n\n#राजनीति #भारतीयराजनीति #shorts #hindishorts #viral`
      ),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map(String)
        : ['राजनीति', 'भारतीय राजनीति', 'shorts', 'hindi', 'politics'],
      keywords: Array.isArray(parsed.keywords)
        ? parsed.keywords.map(String)
        : ['राजनीति', 'भारत', 'चुनाव', 'सरकार', 'shorts'],
      thumbnailText: cleanThumbFromTitle(
        parsed.thumbnailText,
        displayTitle,
        fallbackTopic
      ),
      visualPrompt: visualPrompt.slice(0, 900),
      musicMood: mood,
      topic: fallbackTopic,
    };
  } catch {
    return buildBuiltInFallbackScript(fallbackTopic);
  }
}

export async function generatePoliticalShortScript(customTopic = '') {
  const topic = await getTrendingPoliticalTopic(customTopic);
  const provider = (process.env.AI_PROVIDER || 'auto').toLowerCase();
  const runId = Math.floor(Math.random() * 90000) + 10000;

  const systemPrompt = `आप एक शीर्ष भारतीय राजनीतिक YouTube/Instagram/Facebook Shorts AI कंटेंट डायरेक्टर हैं।

नियम:
1. दमदार, तथ्य-आधारित हिंदी टाइटल बनाएं। अधिकतम 65 अक्षर और अंत में #shorts।
2. thumbnailText केवल 2 से 4 छोटे, दमदार हिंदी शब्द हों। अधिकतम 22 अक्षर। जिज्ञासा पैदा करें, लेकिन भ्रामक दावा न करें।
3. Thumbnail पर कोई अलग इमेज या डिजाइन निर्देश न दें। केवल thumbnailText बनाएं।
4. visualPrompt अंग्रेजी में हो और वीडियो के लिए भारतीय राजनीतिक दृश्य बताए। इसमें कोई text, letters, watermark या logo नहीं होना चाहिए।
5. स्क्रिप्ट स्वाभाविक हिंदी में हो। तथ्य न गढ़ें। अपुष्ट दावों को तथ्य की तरह न बताएं।
6. केवल वैध JSON लौटाएं, कोई अतिरिक्त टेक्स्ट नहीं।

JSON संरचना:
{
  "title": "...",
  "script": "...",
  "description": "...",
  "tags": ["राजनीति", "भारतीय राजनीति", "हिंदी शॉर्ट्स", "shorts", "news"],
  "keywords": ["कीवर्ड1", "कीवर्ड2", "कीवर्ड3", "कीवर्ड4", "कीवर्ड5"],
  "thumbnailText": "...",
  "visualPrompt": "...",
  "musicMood": "serious"
}`;

  const userPrompt = `रन ID #${runId}
मूल विषय: "${topic}"

इस विषय पर आकर्षक लेकिन तथ्य-आधारित Shorts तैयार करें। पहले टाइटल चुनें, फिर उसी के अनुसार स्क्रिप्ट और Thumbnail के लिए केवल 2 से 4 शब्दों का हिंदी टेक्स्ट बनाएं।`;

  let rawText = '';

  try {
    if (provider === 'groq') {
      rawText = await callGroqFree(systemPrompt, userPrompt);
    } else if (provider === 'gemini') {
      rawText = await callGeminiFree(systemPrompt, userPrompt);
    } else if (provider === 'ollama') {
      rawText = await callOllamaLocal(systemPrompt, userPrompt);
    } else if (provider === 'openai') {
      rawText = await callOpenAIOptional(systemPrompt, userPrompt);
    } else {
      if (isUsableKey(process.env.GROQ_API_KEY)) {
        rawText = await callGroqFree(systemPrompt, userPrompt);
      } else if (isUsableKey(process.env.GEMINI_API_KEY)) {
        rawText = await callGeminiFree(systemPrompt, userPrompt);
      } else if (isUsableKey(process.env.OPENAI_API_KEY)) {
        rawText = await callOpenAIOptional(systemPrompt, userPrompt);
      } else if (
        process.env.RENDER !== 'true' &&
        process.env.NODE_ENV !== 'production'
      ) {
        rawText = await callOllamaLocal(systemPrompt, userPrompt);
      }
    }
  } catch (err) {
    console.warn(
      `[AI Text] External LLM skipped (${err.message}); using built-in Hindi analytical generator.`
    );
    return buildBuiltInFallbackScript(topic);
  }

  if (!rawText) return buildBuiltInFallbackScript(topic);

  return parseScriptResponse(rawText, topic, runId);
}
