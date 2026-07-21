import { pgTable, text, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

export const connectionsTable = pgTable("connections", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // gmail, outlook, whatsapp, twilio, teams, notion, linear
  status: text("status").notNull().default("disconnected"), // connected, sandbox, disconnected, error, pending
  sandboxMode: boolean("sandbox_mode").notNull().default(true),
  webhookHealthy: boolean("webhook_healthy"),
  accountIdentifier: text("account_identifier"),
  encryptedCredentials: text("encrypted_credentials"), // JSON encrypted at app level
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Connection = typeof connectionsTable.$inferSelect;
