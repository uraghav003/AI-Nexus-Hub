import { pgTable, text, boolean, timestamp, integer } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const auditEventsTable = pgTable("audit_events", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  executionId: text("execution_id"),
  channel: text("channel").notNull(), // email, whatsapp, calls, meetings, projects, system
  action: text("action").notNull(),
  actor: text("actor").notNull().default("ai"), // ai, owner, system, webhook
  status: text("status").notNull().default("success"), // success, failure, blocked, partial
  providerRef: text("provider_ref"),
  inputSummary: text("input_summary"),
  resultSummary: text("result_summary"),
  errorDetail: text("error_detail"),
  sandboxMode: boolean("sandbox_mode").notNull().default(true),
  tokenUsage: integer("token_usage"),
  latencyMs: integer("latency_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AuditEvent = typeof auditEventsTable.$inferSelect;
