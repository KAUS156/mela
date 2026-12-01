
FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV TZ=Asia/Kolkata
ENV PATH="/opt/venv/bin:${PATH}"

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-venv \
    fonts-noto-core \
    fonts-noto-extra \
    fontconfig \
    ca-certificates \
    && fc-cache -f -v \
    && python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip edge-tts \
    && test -f /usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf \
    && ffmpeg -hide_banner -filters | grep drawtext \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

COPY . .

RUN mkdir -p \
    output/audio \
    output/videos \
    output/thumbnails \
    output/backgrounds \
    output/tmp_text \
    data \
    assets/backgrounds \
    && chmod -R 755 /app

EXPOSE 10000

CMD ["npm", "start"]
