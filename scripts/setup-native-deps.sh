#!/usr/bin/env bash
set -euo pipefail

# Installs native binary engines and metric-compatible font packs on Debian/Ubuntu hosts.
sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  libreoffice \
  ghostscript \
  poppler-utils \
  qpdf \
  tesseract-ocr \
  ocrmypdf \
  unpaper \
  chromium \
  python3-pip \
  fonts-liberation \
  fonts-crosextra-carlito \
  fonts-crosextra-caladea \
  fonts-dejavu \
  fonts-noto-core

sudo fc-cache -f -v
python3 -m pip install --no-cache-dir --break-system-packages -r workers/python/requirements.txt
