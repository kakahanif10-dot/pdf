import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { createConversionWorker } from '../src/server/conversionWorker.ts';

dotenv.config({ path: '.env.development.local' });

const worker = createConversionWorker();
let ready = false;

worker.on('ready', () => {
  ready = true;
  console.log('Conversion worker ready.');
});
worker.on('error', (error) => console.error('Conversion worker error:', error));
worker.on('failed', (job, error) => {
  console.error(`Conversion job ${job?.id || 'unknown'} failed:`, error.message);
});

const healthServer = createServer((request, response) => {
  if (request.url !== '/health') {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ ok: ready }));
});
healthServer.listen(Number(process.env.WORKER_HEALTH_PORT || 3001), '0.0.0.0');

const shutdown = async () => {
  await Promise.all([
    worker.close(),
    new Promise<void>((resolve) => healthServer.close(() => resolve())),
  ]);
  process.exit(0);
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
