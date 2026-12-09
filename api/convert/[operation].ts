import express from 'express';
import multer from 'multer';
import {
  executeServerConversion,
  parseConvertRequestOptions,
} from '../../src/server/convertCore';

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const jsonParser = express.json({ limit: '4mb' });
app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    next();
    return;
  }
  if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
    try {
      req.body = JSON.parse(req.body);
      next();
      return;
    } catch {
      // Fall through to jsonParser
    }
  }
  if (req.readableEnded) {
    next();
    return;
  }
  jsonParser(req, res, next);
});

app.post('*', upload.any(), async (req, res) => {
  const queryOp = Array.isArray(req.query?.operation) ? req.query.operation[0] : req.query?.operation;
  const pathTail = req.path.split('/').filter(Boolean).pop() || '';
  const operation = String(queryOp || (pathTail !== 'convert' ? pathTail : '') || '');
  const uploadedFiles = Array.isArray(req.files)
    ? req.files
    : req.file
      ? [req.file]
      : [];
  const htmlPayload = req.body && typeof req.body === 'object' && 'html' in req.body
    ? String((req.body as { html?: unknown }).html || '')
    : '';

  if (uploadedFiles.length === 0 && !htmlPayload) {
    res.status(400).json({ error: 'No file or HTML payload supplied for conversion.' });
    return;
  }

  try {
    const filePayloads = uploadedFiles.map((f) => ({
      buffer: new Uint8Array(f.buffer),
      originalname: f.originalname,
      mimeType: f.mimetype,
    }));
    const options = parseConvertRequestOptions(req.body as Record<string, unknown>);
    const converted = await executeServerConversion(
      operation,
      filePayloads.length > 0 ? filePayloads : undefined,
      htmlPayload || undefined,
      options
    );
    const outBuf = converted.pdfBuffer || converted.binaryBuffer;
    if ((converted.kind === 'pdf' || converted.kind === 'binary') && outBuf && converted.filename) {
      res.setHeader('Content-Type', converted.mimeType || 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${converted.filename}"`);
      res.setHeader('X-GiantPDF-Retention', '0s-memory-purged');
      if (converted.engineUsed) {
        res.setHeader('X-GiantPDF-Engine', converted.engineUsed);
      }
      res.send(outBuf);
      return;
    }
    res.json(converted.json);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Conversion failed cleanly.',
    });
  }
});

export default app;
