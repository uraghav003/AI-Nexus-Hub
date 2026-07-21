import { pgTable, text, boolean, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { ownersTable } from "./owner";

// Email threads and messages
export const emailThreadsTable = pgTable("email_threads", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // gmail, outlook
  externalId: text("external_id").notNull(),
  subject: text("subject").notNull(),
  snippet: text("snippet").notNull().default(""),
  fromName: text("from_name").notNull(),
  fromEmail: text("from_email").notNull(),
  messageCount: integer("message_count").notNull().default(1),
  unread: boolean("unread").notNull().default(true),
  priority: text("priority").notNull().default("normal"), // urgent, high, normal, low
  labels: jsonb("labels").notNull().default([]),
  aiSummary: text("ai_summary"),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailMessagesTable = pgTable("email_messages", {
  id: text("id").primaryKey(),
  threadId: text("thread_id").notNull().references(() => emailThreadsTable.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
  fromName: text("from_name").notNull(),
  fromEmail: text("from_email").notNull(),
  toAddresses: jsonb("to_addresses").notNull().default([]),
  subject: text("subject").notNull(),
  bodyText: text("body_text").notNull().default(""),
  bodyHtml: text("body_html"),
  isOwn: boolean("is_own").notNull().default(false),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

// WhatsApp
export const whatsappConversationsTable = pgTable("whatsapp_conversations", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone").notNull(),
  status: text("status").notNull().default("open"), // open, resolved, opted_out
  lastMessage: text("last_message").notNull().default(""),
  unreadCount: integer("unread_count").notNull().default(0),
  hasVoiceNote: boolean("has_voice_note").notNull().default(false),
  hasMedia: boolean("has_media").notNull().default(false),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const whatsappMessagesTable = pgTable("whatsapp_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull().references(() => whatsappConversationsTable.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  direction: text("direction").notNull(), // inbound, outbound
  type: text("type").notNull().default("text"), // text, image, audio, video, document, template
  textContent: text("text_content"),
  mediaUrl: text("media_url"),
  transcription: text("transcription"),
  templateName: text("template_name"),
  deliveryStatus: text("delivery_status").notNull().default("sent"), // sent, delivered, read, failed
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

// Calls
export const callsTable = pgTable("calls", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => ownersTable.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  direction: text("direction").notNull(), // inbound, outbound
  status: text("status").notNull().default("ringing"), // ringing, in_progress, completed, failed, missed
  fromNumber: text("from_number").notNull(),
  toNumber: text("to_number").notNull(),
  contactName: text("contact_name"),
  durationSeconds: integer("duration_seconds"),
  summary: text("summary"),
  transcriptJson: text("transcript_json"),
  actionItems: jsonb("action_items").notNull().default([]),
  escalated: boolean("escalated").notNull().default(false),
  recorded: boolean("recorded").notNull().default(false),
  aiHandled: boolean("ai_handled").notNull().default(true),
  startedAt: timestamp("started_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EmailThread = typeof emailThreadsTable.$inferSelect;
export type EmailMessage = typeof emailMessagesTable.$inferSelect;
export type WhatsAppConversation = typeof whatsappConversationsTable.$inferSelect;
export type WhatsAppMessage = typeof whatsappMessagesTable.$inferSelect;
export type Call = typeof callsTable.$inferSelect;
