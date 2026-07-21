import { pgTable, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const projectsTable = pgTable("projects", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // notion, linear
  externalId: text("external_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("active"),
  owner: text("owner"),
  deadline: timestamp("deadline", { withTimezone: true }),
  linkedSource: text("linked_source"), // counterpart externalId
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const issuesTable = pgTable("issues", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // notion, linear
  externalId: text("external_id").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("todo"),
  priority: text("priority"),
  assignee: text("assignee"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Project = typeof projectsTable.$inferSelect;
export type Issue = typeof issuesTable.$inferSelect;
