import { pgTable, text, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const meetingsTable = pgTable("meetings", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  calendarEventId: text("calendar_event_id"),
  title: text("title").notNull(),
  status: text("status").notNull().default("upcoming"), // upcoming, in_progress, completed, cancelled
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  joinUrl: text("join_url"),
  agenda: text("agenda"),
  attendees: jsonb("attendees").notNull().default([]), // Attendee[]
  notes: text("notes"),
  actionItems: jsonb("action_items").notNull().default([]),
  remindersSent: boolean("reminders_sent").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Meeting = typeof meetingsTable.$inferSelect;
