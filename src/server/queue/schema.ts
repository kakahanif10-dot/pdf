import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const conversionJobs = pgTable('conversion_jobs', {
  id: uuid('id').primaryKey(),
  operation: text('operation').notNull(),
  inputPath: text('input_path').notNull(),
  inputExtension: text('input_extension').notNull(),
  profile: text('profile').notNull(),
  language: text('language').notNull(),
  status: text('status').notNull(),
  stage: text('stage').notNull(),
  attempts: integer('attempts').notNull(),
  availableAt: timestamp('available_at', { withTimezone: true }).notNull(),
  leaseId: uuid('lease_id'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  outputPath: text('output_path'),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
