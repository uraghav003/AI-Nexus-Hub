import { pgTable, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const automationsTable = pgTable("automations", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  channel: text("channel").notNull(), // email, whatsapp, calls, meetings, projects, cross_channel
  trigger: text("trigger").notNull(),
  actions: jsonb("actions").notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  runCount: integer("run_count").notNull().default(0),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Automation = typeof automationsTable.$inferSelect;
