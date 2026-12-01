# Render Free + GitHub Actions: रोज़ 3 बार Automatic Publish

यह पैकेज Render Free Web Service और GitHub Actions Scheduled Workflow का उपयोग करता है।
समय: भारत (Asia/Kolkata) — सुबह 9:00, शाम 4:00 और रात 8:00।

> Free plan पर समय की गारंटी नहीं है। GitHub scheduled workflows कुछ मिनट देर से शुरू हो सकते हैं। Render Free service idle होने पर sleep करती है; workflow HTTP request से उसे जगाता है और job के दौरान status request भेजता है।

## 1. ZIP को GitHub पर अपलोड करें

1. इस ZIP को Extract करें।
2. `political-shorts-bot` फोल्डर के अंदर की सभी फाइलें GitHub repository के root में upload करें।
3. `.env` या कोई token/password वाली file upload न करें। इस package में `.env` शामिल नहीं है।
4. GitHub repository में default branch `main` रखें।
5. `.github/workflows/publish-three-times.yml` फाइल मौजूद होनी चाहिए।

## 2. Render पर Service बनाएँ

1. https://render.com पर GitHub से Sign in करें।
2. Dashboard → **New** → **Blueprint** चुनें।
3. अपनी GitHub repository connect करें।
4. Render को `render.yaml` पढ़ने दें और Free Web Service बनाएँ।
5. Render Dashboard → Service → **Environment** में नीचे की सभी जरूरी values भरें।
6. Deploy पूरा होने पर Render URL नोट करें, जैसे `https://your-service.onrender.com`।

## 3. Render Environment Variables

`render.yaml` में कुछ secret values के लिए `sync: false` रखा है। इन्हें Render → Environment में भरें:

- `ADMIN_TOKEN`: Render Blueprint इसे अपने आप generate करेगा; बाद में Render Environment से इसकी value copy करें
- `YOUTUBE_CLIENT_ID`
- `YOUTUBE_CLIENT_SECRET`
- `YOUTUBE_REFRESH_TOKEN`
- `YOUTUBE_REDIRECT_URI`: `https://YOUR-RENDER-SERVICE.onrender.com/oauth2callback`
- `META_ACCESS_TOKEN`
- `FACEBOOK_PAGE_ID`
- `INSTAGRAM_BUSINESS_ACCOUNT_ID`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

`GROQ_API_KEY` वैकल्पिक है। जरूरत हो तो Render Environment में manually जोड़ें। Groq की free-tier availability/limits बदल सकती हैं। खाली रहने पर built-in Hindi script fallback चलेगा; वह live AI model नहीं है।

### YouTube OAuth redirect

Google Cloud Console में Authorized redirect URI को Render वाले `YOUTUBE_REDIRECT_URI` के बिल्कुल समान रखें। Refresh token पहले से है तो उसे Render में डालें। नया token बनाना हो तो Dashboard से YouTube authorization करें और मिला refresh token Render Environment में save करें।

### Instagram

Instagram Reels के लिए Professional Instagram account, सही Meta permissions और Cloudinary credentials जरूरी हैं। Cloudinary का free plan limits के अधीन है। यदि Cloudinary/Meta credentials न हों तो Instagram publish नहीं होगा।

### Firebase (सुझाया गया)

Render Free disk persistent नहीं है। Draft history और used topics को deploy/restart के बाद बचाने के लिए Firebase Realtime Database configure करें:
- `FIREBASE_SERVICE_ACCOUNT_JSON`: service account JSON एक ही line में
- `FIREBASE_DATABASE_URL`: Realtime Database URL

Firebase configure न होने पर local draft history अस्थायी है। Firebase variables को Render Environment में manually जोड़ें।

## 4. GitHub Actions Secrets जोड़ें

GitHub Repository → Settings → Secrets and variables → Actions → New repository secret:

| Secret name | Value |
|---|---|
| `RENDER_APP_URL` | पूरा Render URL, जैसे `https://your-service.onrender.com` |
| `ADMIN_TOKEN` | Render Environment में डाला गया वही `ADMIN_TOKEN` |

दोनों secrets के नाम अक्षरशः समान रखें।

## 5. Auto publish चालू होने की जाँच

Render Environment में:
- `AUTO_PUBLISH=true`
- `EXTERNAL_SCHEDULER=true`
- `AI_BACKGROUND_GENERATION=false`
- `GEMINI_THUMBNAIL_ENABLED=false`
- `TTS_PROVIDER=edge`
- `TZ=Asia/Kolkata`

इस सेटअप में Pollinations और Gemini Image API call नहीं होंगे। Newsroom background स्थानीय PNG से बनेगा और Thumbnail FFmpeg से बनेगा। Hindi voice के लिए Edge TTS इस्तेमाल होगा।

## 6. Test

1. Render URL खोलें: `https://YOUR-RENDER-SERVICE.onrender.com/api/health`
2. GitHub repository → Actions → **Publish political shorts (3 times daily)** खोलें।
3. **Run workflow** दबाकर manual test करें।
4. Logs में `Trigger accepted`, `Pipeline` और publish results देखें।
5. हर platform के लिए credentials/permissions सही होने चाहिए।

Workflow schedule UTC में है:
- `03:30 UTC` = `09:00 IST`
- `10:30 UTC` = `16:00 IST`
- `14:30 UTC` = `20:00 IST`

## जरूरी सीमाएँ

- Render Free हमेशा चालू नहीं रहता; workflow request उसे जगाती है।
- GitHub schedule approximate है, exact-time guarantee नहीं।
- Render Free service के ephemeral filesystem में बने MP4/thumbnail स्थायी नहीं रहते। Upload उसी run में होता है; history के लिए Firebase configure करें।
- Free API limits, YouTube upload quotas, Meta permissions, Cloudinary storage/transfer limits लागू रहेंगे।
- `AUTO_PUBLISH=true` होने पर generated content बिना manual approval के प्रकाशित हो सकता है। गलत/अधूरा कंटेंट जाने का जोखिम समझकर ही चालू रखें।
