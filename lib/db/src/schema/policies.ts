import { pgTable, text, boolean, timestamp, jsonb, numeric, integer } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const policiesTable = pgTable("policies", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  globalPaused: boolean("global_paused").notNull().default(false),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  pauseReason: text("pause_reason"),
  channels: jsonb("channels").notNull().default([]),  // ChannelPolicy[]
  allowedDomains: jsonb("allowed_domains").notNull().default([]),
  blockedDomains: jsonb("blocked_domains").notNull().default([]),
  dailyCostCapUsd: numeric("daily_cost_cap_usd"),
  dailyActionLimit: integer("daily_action_limit"),
  timezone: text("timezone").notNull().default("Asia/Calcutta"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Policy = typeof policiesTable.$inferSelect;
