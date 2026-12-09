/**
 * Converts raw Grayscale (1ch), RGB (3ch), or RGBA (4ch) pixel buffers from pdfjs-dist
 * into standard PNG byte arrays (works in both Node.js and Browser).
 */

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

async function deflateBytes(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const zlib = await import('zlib');
    return new Uint8Array(zlib.deflateSync(raw, { level: 6 }));
  }
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    await writer.write(raw.slice());
    await writer.close();
    const res = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(res);
  }
  throw new Error('Deflate compression unavailable in this runtime.');
}

export async function rawPixelsToPngBytes(
  pixels: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  kind: number // pdfjs ImageKind: 1=GRAYSCALE_1BPP, 2=RGB_24BPP, 3=RGBA_32BPP
): Promise<Uint8Array | null> {
  if (width <= 0 || height <= 0 || !pixels || pixels.length === 0) return null;

  // In browser, canvas.toBlob is ultra-fast and handles all pixel formats cleanly
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.createImageData(width, height);
        const dst = imgData.data;
        const totalPx = width * height;

        if (kind === 3 && pixels.length >= totalPx * 4) {
          dst.set(pixels.subarray(0, totalPx * 4));
        } else if (kind === 2 && pixels.length >= totalPx * 3) {
          for (let i = 0, s = 0, d = 0; i < totalPx; i++, s += 3, d += 4) {
            dst[d] = pixels[s];
            dst[d + 1] = pixels[s + 1];
            dst[d + 2] = pixels[s + 2];
            dst[d + 3] = 255;
          }
        } else if (kind === 1 && pixels.length >= totalPx) {
          for (let i = 0, d = 0; i < totalPx; i++, d += 4) {
            const v = pixels[i];
            dst[d] = v;
            dst[d + 1] = v;
            dst[d + 2] = v;
            dst[d + 3] = 255;
          }
        } else {
          return null;
        }
        ctx.putImageData(imgData, 0, 0);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        if (blob) return new Uint8Array(await blob.arrayBuffer());
      }
    } catch {
      // Fall through to pure PNG encoder
    }
  }

  // Pure PNG encoder (Node.js / fallback)
  let colorType = 6; // RGBA
  let channels = 4;
  let effectivePixels: Uint8Array | Uint8ClampedArray = pixels;
  if (kind === 2 && pixels.length >= width * height * 3) {
    colorType = 2; // RGB
    channels = 3;
  } else if (kind === 1 && pixels.length >= width * height) {
    colorType = 0; // Grayscale 8-bit
    channels = 1;
  } else if (kind === 1 && pixels.length >= Math.ceil(width / 8) * height) {
    // Unpack 1-bit-per-pixel mask/bitmap to 8-bit grayscale
    const unpacked = new Uint8Array(width * height);
    const rowBytes = Math.ceil(width / 8);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const byte = pixels[y * rowBytes + (x >> 3)];
        const bit = (byte >> (7 - (x & 7))) & 1;
        unpacked[y * width + x] = bit ? 255 : 0;
      }
    }
    effectivePixels = unpacked;
    colorType = 0;
    channels = 1;
  } else if (kind !== 3 || pixels.length < width * height * 4) {
    return null;
  }

  const stride = width * channels;
  const rawScanlines = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    rawScanlines.set(effectivePixels.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = await deflateBytes(rawScanlines);

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const chunks = [
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', new Uint8Array(0)),
  ];

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const png = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    png.set(c, offset);
    offset += c.length;
  }
  return png;
}
