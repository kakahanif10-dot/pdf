import assert from 'node:assert/strict';
import test from 'node:test';
import { runWorkerConversion, workerUrl } from './conversionWorker';

test('requires a safe configured worker origin', () => {
  assert.throws(() => workerUrl(undefined), /not configured/);
  assert.throws(() => workerUrl('http://example.com'), /HTTPS/);
  assert.throws(() => workerUrl('https://user:pass@example.com'), /HTTPS/);
  assert.throws(() => workerUrl('https://example.com/path'), /HTTPS/);
  assert.equal(workerUrl('https://worker.example.com'), 'https://worker.example.com');
});

test('uploads bytes and retrieves only the authorized result', async () => {
  const originalFetch = globalThis.fetch;
  const previousWindow = (globalThis as any).window;
  (globalThis as any).window = globalThis;
  const calls: { url: string; init: RequestInit }[] = [];
  const id = 'a'.repeat(32);
  const token = 'b'.repeat(43);
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) return Response.json({ id, token, status: 'queued' }, { status: 202 });
    if (calls.length === 2) return Response.json({ id, status: 'finished', stage: 'finalizing' });
    return new Response(new Uint8Array([37, 80, 68, 70, 45, 49]), { headers: { 'Content-Type': 'application/pdf' } });
  };
  try {
    const stages: string[] = [];
    const file = new File(['%PDF-input'], 'input.pdf', { type: 'application/pdf' });
    const result = await runWorkerConversion({ operation: 'compress-pdf', file, compression: 'extreme', signal: new AbortController().signal, onStage: (stage) => stages.push(stage), baseUrl: 'https://worker.example.com' });
    assert.equal(result.filename, 'input-converted.pdf');
    assert.equal(result.outputBytes, 6);
    assert.deepEqual(stages, ['uploading', 'queued', 'downloading']);
    assert.equal(calls[0].url, 'https://worker.example.com/jobs/compress-pdf?preset=screen');
    assert.equal(calls[0].init.body, file);
    assert.deepEqual(calls[2].init.headers, { Authorization: `Bearer ${token}` });
    assert.equal(calls[2].init.redirect, 'error');
    assert.equal(calls[2].init.credentials, 'omit');
  } finally {
    globalThis.fetch = originalFetch;
    (globalThis as any).window = previousWindow;
  }
});

test('does not send unsupported or oversized inputs', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('unexpected'); };
  try {
    const oversized = new File([new Uint8Array(50 * 1024 * 1024 + 1)], 'large.pdf');
    await assert.rejects(runWorkerConversion({ operation: 'pdf-to-word', file: oversized, signal: new AbortController().signal, onStage: () => {}, baseUrl: 'https://worker.example.com' }), /50 MB/);
    await assert.rejects(runWorkerConversion({ operation: 'html-to-pdf', file: oversized, signal: new AbortController().signal, onStage: () => {}, baseUrl: 'https://worker.example.com' }), /not supported/);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});
