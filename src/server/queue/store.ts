import { randomUUID } from 'node:crypto';
import { del, put } from '@vercel/blob';
import { and, asc, eq, gt, lt, lte, or, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { conversionJobs } from './schema';
import { jobPrefix, MAX_INPUT_BYTES, validateJob } from './validation';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for the conversion queue.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool);
const MAX_ATTEMPTS = 3;
const LEASE_MS = 60_000;

// This is a trusted server-side interface, not an authorization boundary for HTTP requests.
export async function enqueueConversion(input: { operation: string; filename: string; bytes: Uint8Array; profile?: string; language?: string }) {
  const options = validateJob(input.operation, input.filename, input.profile, input.language);
  if (!(input.bytes instanceof Uint8Array) || input.bytes.byteLength < 1 || input.bytes.byteLength > MAX_INPUT_BYTES) throw new Error('Input must be between 1 byte and 50 MiB.');
  const id = randomUUID();
  const inputPath = `${jobPrefix(id)}input${options.extension}`;
  await put(inputPath, Buffer.from(input.bytes), { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/octet-stream' });
  try {
    const now = new Date();
    await db.insert(conversionJobs).values({ id, operation: options.operation, inputPath, inputExtension: options.extension, profile: options.profile, language: options.language, status: 'queued', stage: 'queued', attempts: 0, availableAt: now, createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 24 * 60 * 60_000) });
  } catch (error) {
    await del(inputPath).catch(() => undefined);
    throw error;
  }
  return id;
}

export async function claimJob(onlyId?: string) {
  const now = new Date();
  return db.transaction(async tx => {
    const [job] = await tx.select().from(conversionJobs).where(and(
      gt(conversionJobs.expiresAt, now),
      onlyId ? eq(conversionJobs.id, onlyId) : undefined,
      lt(conversionJobs.attempts, MAX_ATTEMPTS),
      or(and(eq(conversionJobs.status, 'queued'), lte(conversionJobs.availableAt, now)), and(eq(conversionJobs.status, 'processing'), lte(conversionJobs.leaseExpiresAt, now))),
    )).orderBy(asc(conversionJobs.createdAt)).limit(1).for('update', { skipLocked: true });
    if (!job) return null;
    const leaseId = randomUUID();
    const [claimed] = await tx.update(conversionJobs).set({ status: 'processing', stage: 'analyzing', attempts: job.attempts + 1, leaseId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), updatedAt: now, errorCode: null }).where(eq(conversionJobs.id, job.id)).returning();
    return claimed;
  });
}

function activeLease(id: string, leaseId: string, now: Date) {
  return and(eq(conversionJobs.id, id), eq(conversionJobs.status, 'processing'), eq(conversionJobs.leaseId, leaseId), gt(conversionJobs.leaseExpiresAt, now), gt(conversionJobs.expiresAt, now));
}

export async function heartbeat(id: string, leaseId: string, stage?: string) {
  const now = new Date();
  const [updated] = await db.update(conversionJobs).set({ leaseExpiresAt: new Date(now.getTime() + LEASE_MS), updatedAt: now, ...(stage ? { stage } : {}) }).where(activeLease(id, leaseId, now)).returning({ id: conversionJobs.id });
  return Boolean(updated);
}

export async function completeJob(id: string, leaseId: string, outputPath: string) {
  const now = new Date();
  const [updated] = await db.update(conversionJobs).set({ status: 'completed', stage: 'ready', outputPath, leaseId: null, leaseExpiresAt: null, updatedAt: now }).where(activeLease(id, leaseId, now)).returning({ id: conversionJobs.id });
  return Boolean(updated);
}

export async function failJob(id: string, leaseId: string, attempts: number, retryable: boolean) {
  const now = new Date();
  const retry = retryable && attempts < MAX_ATTEMPTS;
  await db.update(conversionJobs).set({ status: retry ? 'queued' : 'failed', stage: retry ? 'queued' : 'failed', errorCode: retry ? 'worker_unavailable' : 'conversion_failed', availableAt: new Date(now.getTime() + 15_000 * attempts), leaseId: null, leaseExpiresAt: null, updatedAt: now }).where(activeLease(id, leaseId, now));
}

export async function failAbandonedJobs() {
  const now = new Date();
  await db.update(conversionJobs).set({ status: 'failed', stage: 'failed', errorCode: 'worker_unavailable', leaseId: null, leaseExpiresAt: null, updatedAt: now }).where(and(eq(conversionJobs.status, 'processing'), lte(conversionJobs.leaseExpiresAt, now), or(lte(conversionJobs.expiresAt, now), sql`${conversionJobs.attempts} >= ${MAX_ATTEMPTS}`)));
}

export async function closeQueue() { await pool.end(); }
export type Job = typeof conversionJobs.$inferSelect;
