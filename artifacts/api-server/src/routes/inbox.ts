import { Router, type IRouter } from "express";
import { db, emailThreadsTable, emailMessagesTable, executionsTable, auditEventsTable } from "@workspace/db";
import { eq, and, desc, count, sql } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/inbox/threads", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const provider = req.query.provider as string | undefined;
  const priority = req.query.priority as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Number(req.query.offset) || 0;

  let baseWhere = eq(emailThreadsTable.ownerId, ownerId);
  let conditions: any[] = [baseWhere];
  if (provider && provider !== "all") conditions.push(eq(emailThreadsTable.provider, provider));
  if (priority) conditions.push(eq(emailThreadsTable.priority, priority));

  const whereClause = conditions.length > 1 ? and(...conditions) : baseWhere;
  const [items, totalRes] = await Promise.all([
    db.select().from(emailThreadsTable).where(whereClause).orderBy(desc(emailThreadsTable.lastMessageAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(emailThreadsTable).where(whereClause),
  ]);

  res.json({
    items: items.map((t) => ({
      id: t.id,
      provider: t.provider,
      subject: t.subject,
      snippet: t.snippet,
      from: t.fromName,
      fromEmail: t.fromEmail,
      messageCount: t.messageCount,
      unread: t.unread,
      priority: t.priority,
      labels: t.labels ?? [],
      lastMessageAt: t.lastMessageAt,
      aiSummary: t.aiSummary,
    })),
    total: totalRes[0].c,
    offset,
    limit,
  });
});

router.get("/inbox/threads/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [thread] = await db.select().from(emailThreadsTable).where(and(eq(emailThreadsTable.id, id), eq(emailThreadsTable.ownerId, ownerId)));
  if (!thread) { res.status(404).json({ error: "Thread not found" }); return; }
  const messages = await db.select().from(emailMessagesTable).where(eq(emailMessagesTable.threadId, id)).orderBy(emailMessagesTable.sentAt);
  res.json({
    ...thread,
    from: thread.fromName,
    fromEmail: thread.fromEmail,
    labels: thread.labels ?? [],
    messages: messages.map((m) => ({
      id: m.id,
      threadId: m.threadId,
      from: m.fromName,
      fromEmail: m.fromEmail,
      to: m.toAddresses ?? [],
      subject: m.subject,
      body: m.bodyText,
      bodyHtml: m.bodyHtml,
      sentAt: m.sentAt,
      isOwn: m.isOwn,
    })),
    suggestedReply: thread.aiSummary ? `Thank you for your message regarding "${thread.subject}". I'll review this and get back to you shortly.` : null,
  });
});

router.post("/inbox/threads/:id/reply", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const { body } = req.body ?? {};
  if (!body) { res.status(400).json({ error: "body required" }); return; }
  const [thread] = await db.select().from(emailThreadsTable).where(and(eq(emailThreadsTable.id, id), eq(emailThreadsTable.ownerId, ownerId)));
  if (!thread) { res.status(404).json({ error: "Thread not found" }); return; }

  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Reply to email: "${thread.subject}"`, status: "queued", channel: "email", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

router.post("/inbox/threads/:id/triage", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const { priority, markRead } = req.body ?? {};
  const [thread] = await db.select().from(emailThreadsTable).where(and(eq(emailThreadsTable.id, id), eq(emailThreadsTable.ownerId, ownerId)));
  if (!thread) { res.status(404).json({ error: "Thread not found" }); return; }

  const updates: any = {};
  if (priority) updates.priority = priority;
  if (markRead === true) updates.unread = false;

  const [updated] = await db.update(emailThreadsTable).set(updates).where(eq(emailThreadsTable.id, id)).returning();
  res.json({ ...updated, from: updated.fromName, fromEmail: updated.fromEmail, labels: updated.labels ?? [] });
});

router.get("/inbox/summary", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const [total, unread, urgent, high, gmailCount, outlookCount] = await Promise.all([
    db.select({ c: count() }).from(emailThreadsTable).where(eq(emailThreadsTable.ownerId, ownerId)),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.unread, true))),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.priority, "urgent"))),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.priority, "high"))),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.provider, "gmail"))),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.provider, "outlook"))),
  ]);
  res.json({ total: total[0].c, unread: unread[0].c, urgent: urgent[0].c, high: high[0].c, byProvider: { gmail: gmailCount[0].c, outlook: outlookCount[0].c } });
});

export default router;
