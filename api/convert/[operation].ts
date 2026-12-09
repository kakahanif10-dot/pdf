import express from 'express';
import multer from 'multer';
import { ConversionUnavailableError, executeServerConversion } from '../../src/server/convertCore';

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

app.post('*', upload.single('file'), async (req, res) => {
  const queryOp = Array.isArray(req.query?.operation) ? req.query.operation[0] : req.query?.operation;
  const pathTail = req.path.split('/').filter(Boolean).pop() || '';
  const operation = String(queryOp || (pathTail !== 'convert' ? pathTail : '') || '');
  const file = req.file;
  const htmlPayload = req.body && typeof req.body === 'object' && 'html' in req.body
    ? String((req.body as { html?: unknown }).html || '')
    : '';

  if (!file && !htmlPayload) {
    res.status(400).json({ error: 'No file or HTML payload supplied for conversion.' });
    return;
  }

  try {
    const converted = await executeServerConversion(
      operation,
      file ? { buffer: new Uint8Array(file.buffer), originalname: file.originalname } : undefined,
      htmlPayload || undefined
    );
    if (converted.kind === 'pdf' && converted.pdfBuffer && converted.filename) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${converted.filename}"`);
      res.setHeader('X-GiantPDF-Retention', '0s-memory-purged');
      res.send(converted.pdfBuffer);
      return;
    }
    res.json(converted.json);
  } catch (err) {
    res.status(err instanceof ConversionUnavailableError ? 503 : 500).json({
      error: err instanceof ConversionUnavailableError ? err.message : 'Conversion failed.',
    });
  }
});

export default app;
