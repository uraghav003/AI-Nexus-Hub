import { Router, type IRouter } from "express";
import { db, whatsappConversationsTable, whatsappMessagesTable, executionsTable } from "@workspace/db";
import { eq, and, desc, count } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/whatsapp/conversations", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const status = req.query.status as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Number(req.query.offset) || 0;

  const conditions: any[] = [eq(whatsappConversationsTable.ownerId, ownerId)];
  if (status) conditions.push(eq(whatsappConversationsTable.status, status));

  const whereClause = conditions.length > 1 ? and(...conditions) : conditions[0];
  const [items, totalRes] = await Promise.all([
    db.select().from(whatsappConversationsTable).where(whereClause).orderBy(desc(whatsappConversationsTable.lastMessageAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(whatsappConversationsTable).where(whereClause),
  ]);
  res.json({ items, total: totalRes[0].c, offset, limit });
});

router.get("/whatsapp/conversations/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [conv] = await db.select().from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.id, id), eq(whatsappConversationsTable.ownerId, ownerId)));
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  const messages = await db.select().from(whatsappMessagesTable).where(eq(whatsappMessagesTable.conversationId, id)).orderBy(whatsappMessagesTable.sentAt);
  res.json({
    ...conv,
    messages: messages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      direction: m.direction,
      type: m.type,
      text: m.textContent,
      mediaUrl: m.mediaUrl,
      transcription: m.transcription,
      templateName: m.templateName,
      deliveryStatus: m.deliveryStatus,
      sentAt: m.sentAt,
    })),
    suggestedReply: "Thank you for reaching out. I will get back to you shortly.",
  });
});

router.post("/whatsapp/conversations/:id/send", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const { type, text } = req.body ?? {};
  if (!type) { res.status(400).json({ error: "type required" }); return; }
  const [conv] = await db.select().from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.id, id), eq(whatsappConversationsTable.ownerId, ownerId)));
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }
  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Send WhatsApp ${type} to ${conv.contactName}`, status: "queued", channel: "whatsapp", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

router.get("/whatsapp/summary", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const [open, resolved, optedOut, unread] = await Promise.all([
    db.select({ c: count() }).from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.ownerId, ownerId), eq(whatsappConversationsTable.status, "open"))),
    db.select({ c: count() }).from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.ownerId, ownerId), eq(whatsappConversationsTable.status, "resolved"))),
    db.select({ c: count() }).from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.ownerId, ownerId), eq(whatsappConversationsTable.status, "opted_out"))),
    db.select({ c: count() }).from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.ownerId, ownerId), eq(whatsappConversationsTable.unreadCount, 0))),
  ]);
  res.json({ open: open[0].c, resolved: resolved[0].c, optedOut: optedOut[0].c, unread: open[0].c });
});

export default router;
