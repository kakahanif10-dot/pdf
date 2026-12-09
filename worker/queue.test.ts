import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { claimJob, closeQueue, completeJob, db, failJob, heartbeat } from '../src/server/queue/store';
import { conversionJobs } from '../src/server/queue/schema';
import { jobPrefix, validateJob } from '../src/server/queue/validation';

const ids: string[] = [];
after(async () => { for (const id of ids) await db.delete(conversionJobs).where(eq(conversionJobs.id, id)); await closeQueue(); });

test('rejects unsupported options and filenames', () => {
  assert.throws(() => validateJob('compress-pdf', 'input.pdf', 'printer;id'));
  assert.throws(() => validateJob('word-to-pdf', 'input.pdf'));
  assert.throws(() => validateJob('constructor', 'input.pdf'));
  assert.throws(() => jobPrefix('../escape'));
  assert.equal(validateJob('word-to-pdf', 'sample.DOCX').extension, '.docx');
});

test('claims once and fences stale or unauthorized leases', async () => {
  const id = randomUUID(); ids.push(id);
  const now = new Date();
  await db.insert(conversionJobs).values({ id, operation: 'pdf-to-word', inputPath: `${jobPrefix(id)}input.pdf`, inputExtension: '.pdf', profile: 'printer', language: 'eng', status: 'queued', stage: 'queued', attempts: 0, availableAt: now, createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 60_000) });
  const claims = await Promise.all([claimJob(id), claimJob(id)]);
  const claimed = claims.find(Boolean);
  assert.ok(claimed?.leaseId);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(await heartbeat(id, randomUUID()), false);
  assert.equal(await completeJob(id, randomUUID(), 'unauthorized'), false);
  assert.equal(await heartbeat(id, claimed.leaseId, 'reconstructing'), true);
  await failJob(id, claimed.leaseId, claimed.attempts, true);
  await db.update(conversionJobs).set({ availableAt: new Date(0) }).where(eq(conversionJobs.id, id));
  const retry = await claimJob(id);
  assert.ok(retry?.leaseId);
  assert.equal(retry.attempts, 2);
  assert.equal(await completeJob(id, claimed.leaseId, 'stale'), false);
  assert.equal(await completeJob(id, retry.leaseId, `${jobPrefix(id)}result.docx`), true);
  const [result] = await db.select().from(conversionJobs).where(eq(conversionJobs.id, id));
  assert.equal(result.status, 'completed');
  assert.equal(result.stage, 'ready');
});
