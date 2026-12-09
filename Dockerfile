FROM oven/bun:1-debian

ENV DEBIAN_FRONTEND=noninteractive
ENV NODE_ENV=production
ENV PORT=3000

# Install native document rendering engines & comprehensive Windows/macOS metric-compatible fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice \
    libreoffice-writer \
    libreoffice-calc \
    libreoffice-impress \
    ghostscript \
    poppler-utils \
    qpdf \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-spa \
    tesseract-ocr-fra \
    tesseract-ocr-deu \
    tesseract-ocr-por \
    tesseract-ocr-ita \
    ocrmypdf \
    unpaper \
    chromium \
    python3 \
    python3-pip \
    python3-venv \
    fonts-liberation \
    fonts-crosextra-carlito \
    fonts-crosextra-caladea \
    fonts-dejavu \
    fonts-noto-core \
    fontconfig \
    && fc-cache -f -v \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python high-fidelity layout reconstruction engines
COPY workers/python/requirements.txt /app/workers/python/requirements.txt
RUN python3 -m pip install --no-cache-dir --break-system-packages -r /app/workers/python/requirements.txt

# Install dependencies from the repository's committed Bun lockfile
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production=false

COPY . .
RUN bun run build

EXPOSE 3000
CMD ["bun", "run", "start"]
