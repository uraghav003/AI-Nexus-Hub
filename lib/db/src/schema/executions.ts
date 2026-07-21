import { pgTable, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const executionsTable = pgTable("executions", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  instruction: text("instruction").notNull(),
  status: text("status").notNull().default("queued"), // queued, running, completed, partial_failure, failed, cancelled
  specialist: text("specialist"),
  channel: text("channel"),
  plan: text("plan"),
  summary: text("summary"),
  error: text("error"),
  sandboxMode: boolean("sandbox_mode").notNull().default(true),
  tokenUsage: integer("token_usage"),
  providerUsageJson: text("provider_usage_json"),
  idempotencyKey: text("idempotency_key").unique(),
  latencyMs: integer("latency_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const executionActionsTable = pgTable("execution_actions", {
  id: text("id").primaryKey(),
  executionId: text("execution_id").notNull().references(() => executionsTable.id, { onDelete: "cascade" }),
  step: integer("step").notNull(),
  type: text("type").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("pending"), // pending, running, completed, failed, skipped
  providerRef: text("provider_ref"),
  attemptCount: integer("attempt_count").notNull().default(0),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const executionLogsTable = pgTable("execution_logs", {
  id: text("id").primaryKey(),
  executionId: text("execution_id").notNull().references(() => executionsTable.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  level: text("level").notNull().default("info"), // info, warn, error, debug
  message: text("message").notNull(),
  dataJson: text("data_json"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Execution = typeof executionsTable.$inferSelect;
export type ExecutionAction = typeof executionActionsTable.$inferSelect;
export type ExecutionLog = typeof executionLogsTable.$inferSelect;
