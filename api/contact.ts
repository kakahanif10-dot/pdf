import type { IncomingMessage, ServerResponse } from 'http';
import { validateContactInput } from '../src/lib/pdfUtils';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (chunks.reduce((acc, c) => acc + c.length, 0) > 2 * 1024 * 1024) {
      break;
    }
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
    return;
  }

  const body = await readJsonBody(req);
  const validation = validateContactInput({
    name: String(body.name || ''),
    email: String(body.email || ''),
    subject: String(body.subject || ''),
    message: String(body.message || ''),
  });

  if (!validation.valid) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, errors: validation.errors }));
    return;
  }

  const ticketId = `GP-${Date.now().toString(36).toUpperCase()}`;
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      ticketId,
      message: 'Support request received. Our team responds within 4 business hours.',
    })
  );
}
