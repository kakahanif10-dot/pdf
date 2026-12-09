import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { constants, createReadStream } from 'node:fs';
import { chmod, mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { del, get, list, put } from '@vercel/blob';
import { and, eq, lte, ne } from 'drizzle-orm';
import { claimJob, closeQueue, completeJob, db, failAbandonedJobs, failJob, heartbeat, type Job } from '../src/server/queue/store';
import { conversionJobs } from '../src/server/queue/schema';
import { jobPrefix, MAX_INPUT_BYTES, MAX_OUTPUT_BYTES, outputExtension, validateJob } from '../src/server/queue/validation';

const exec = promisify(execFile);
const image = 'giantpdf-converter:local';
const stages = new Set(['analyzing', 'reconstructing', 'rendering', 'optimizing', 'recognizing', 'finalizing']);
let stopping = false;
process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });

async function cleanExpired() {
  const threshold = new Date(Date.now() - 10 * 60_000);
  const expired = await db.select({ id: conversionJobs.id }).from(conversionJobs).where(and(lte(conversionJobs.expiresAt, threshold), ne(conversionJobs.status, 'processing'))).limit(20);
  for (const job of expired) {
    const prefix = jobPrefix(job.id);
    for (;;) {
      const page = await list({ prefix, limit: 100 });
      if (!page.blobs.length) break;
      await del(page.blobs.map(blob => blob.pathname));
    }
    await db.delete(conversionJobs).where(and(eq(conversionJobs.id, job.id), lte(conversionJobs.expiresAt, threshold), ne(conversionJobs.status, 'processing')));
  }
}

async function runJob(job: Job) {
  const lease = job.leaseId;
  if (!lease) return;
  let retryable = true;
  const prefix = jobPrefix(job.id);
  const work = await mkdtemp(path.join(os.tmpdir(), 'giantpdf-queue-'));
  const inputDir = path.join(work, 'in');
  const outputDir = path.join(work, 'out');
  const name = `giantpdf-${randomUUID()}`;
  let timer: NodeJS.Timeout | undefined;
  let active = true;
  let child: ReturnType<typeof spawn> | undefined;
  const outputPath = `${prefix}output-${lease}${outputExtension(job.operation)}`;
  try {
    const options = validateJob(job.operation, `input${job.inputExtension}`, job.profile, job.language);
    if (job.inputPath !== `${prefix}input${options.extension}`) throw new Error('Invalid input path');
    await chmod(work, 0o711);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(inputDir, { mode: 0o755 });
    await mkdir(outputDir, { mode: 0o777 });
    await chmod(outputDir, 0o777);
    const source = await get(job.inputPath, { access: 'private', abortSignal: AbortSignal.timeout(60_000) });
    if (!source || source.statusCode !== 200 || !source.blob.size || source.blob.size > MAX_INPUT_BYTES) { retryable = false; throw new Error('Invalid input'); }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of source.stream) {
      size += chunk.byteLength;
      if (size > MAX_INPUT_BYTES) { retryable = false; throw new Error('Input too large'); }
      chunks.push(chunk);
    }
    if (!size) { retryable = false; throw new Error('Empty input'); }
    await writeFile(path.join(inputDir, `input${options.extension}`), Buffer.concat(chunks), { mode: 0o444, flag: 'wx' });
    if (!await heartbeat(job.id, lease)) return;
    timer = setInterval(() => {
      void heartbeat(job.id, lease).then(ok => { if (!ok) { active = false; child?.kill(); } }).catch(() => { active = false; child?.kill(); });
    }, 15_000);
    const extension = outputExtension(job.operation);
    const args = ['create', '--name', name, '--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=512m,mode=1777', '--memory', '2g', '--cpus', '2', '--pids-limit', '256', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--mount', `type=bind,src=${inputDir},dst=/input,readonly`, '--mount', `type=bind,src=${outputDir},dst=/output`, image, job.operation, `/input/input${options.extension}`, `/output/result${extension}`, '--profile', options.profile, '--language', options.language];
    await exec('docker', args, { timeout: 30_000, maxBuffer: 1024 * 1024 });
    await new Promise<void>((resolve, reject) => {
      child = spawn('docker', ['start', '--attach', name], { stdio: ['ignore', 'ignore', 'pipe'] });
      let pending = '';
      const timeout = setTimeout(() => { child?.kill(); reject(new Error('Container timed out')); }, 240_000);
      child.stderr?.on('data', (chunk: Buffer) => {
        pending = (pending + chunk.toString()).slice(-8192);
        const lines = pending.split('\n');
        pending = lines.pop() || '';
        for (const line of lines) {
          try {
            const { stage } = JSON.parse(line);
            if (stages.has(stage)) void heartbeat(job.id, lease, stage).catch(() => undefined);
          } catch { /* Ignore native tool output. */ }
        }
      });
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('close', code => { clearTimeout(timeout); if (code === 0 && active) resolve(); else { retryable = false; reject(new Error('Conversion failed')); } });
    });
    if (!await heartbeat(job.id, lease)) return;
    const handle = await open(path.join(outputDir, `result${extension}`), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size < 1 || info.size > MAX_OUTPUT_BYTES) { retryable = false; throw new Error('Invalid output'); }
      await put(outputPath, createReadStream('', { fd: handle.fd, autoClose: false }), { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: extension === '.pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', multipart: true, abortSignal: AbortSignal.timeout(120_000) });
    } finally { await handle.close(); }
    if (!await completeJob(job.id, lease, outputPath)) await del(outputPath).catch(() => undefined);
  } catch (error) {
    console.error('Conversion job failed:', job.id, error instanceof Error ? error.message : 'unknown error');
    await failJob(job.id, lease, job.attempts, retryable);
  } finally {
    if (timer) clearInterval(timer);
    await exec('docker', ['rm', '-f', name], { timeout: 30_000 }).catch(() => undefined);
    await rm(work, { recursive: true, force: true });
  }
}

async function main() {
  if (!process.env.DATABASE_URL || !process.env.BLOB_READ_WRITE_TOKEN) throw new Error('DATABASE_URL and BLOB_READ_WRITE_TOKEN are required.');
  await exec('docker', ['info'], { timeout: 20_000, maxBuffer: 1024 * 1024 });
  await exec('docker', ['image', 'inspect', image], { timeout: 20_000, maxBuffer: 1024 * 1024 });
  while (!stopping) {
    try {
      await failAbandonedJobs();
      await cleanExpired();
      const job = await claimJob();
      if (job) await runJob(job);
      else await new Promise(resolve => setTimeout(resolve, 3000));
    } catch (error) {
      console.error('Queue polling failed:', error instanceof Error ? error.message : 'unknown error');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

main().catch(error => { console.error('Worker startup failed:', error.message); process.exitCode = 1; }).finally(() => closeQueue());
