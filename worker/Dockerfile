FROM python:3.11-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-writer libreoffice-calc libreoffice-impress ghostscript \
    poppler-utils qpdf tesseract-ocr tesseract-ocr-deu tesseract-ocr-fra \
    tesseract-ocr-spa tesseract-ocr-por tesseract-ocr-ita ocrmypdf \
    fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-noto-core \
    libglib2.0-0 libgl1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt && useradd --system --uid 10001 --create-home worker
COPY worker/convert.py /app/convert.py
USER 10001:10001
WORKDIR /work
ENTRYPOINT ["python", "/app/convert.py"]
