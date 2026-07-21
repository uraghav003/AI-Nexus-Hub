import { Router, type IRouter } from "express";
import { db, executionsTable, emailThreadsTable, whatsappConversationsTable, callsTable, meetingsTable, issuesTable, automationsTable, connectionsTable, auditEventsTable } from "@workspace/db";
import { eq, and, count, sql, gte, desc } from "drizzle-orm";
import { requireAuth, getOwnerId } from "../lib/auth";

const router: IRouter = Router();

router.get("/dashboard/summary", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    activeExecutions,
    unreadEmails,
    openWA,
    upcomingMeetings,
    activeCalls,
    openIssues,
    activeAutomations,
    todayActions,
    weeklyAudit,
    connections,
  ] = await Promise.all([
    db.select({ c: count() }).from(executionsTable).where(and(eq(executionsTable.ownerId, ownerId), sql`status IN ('queued','running')`)),
    db.select({ c: count() }).from(emailThreadsTable).where(and(eq(emailThreadsTable.ownerId, ownerId), eq(emailThreadsTable.unread, true))),
    db.select({ c: count() }).from(whatsappConversationsTable).where(and(eq(whatsappConversationsTable.ownerId, ownerId), eq(whatsappConversationsTable.status, "open"))),
    db.select({ c: count() }).from(meetingsTable).where(and(eq(meetingsTable.ownerId, ownerId), eq(meetingsTable.status, "upcoming"))),
    db.select({ c: count() }).from(callsTable).where(and(eq(callsTable.ownerId, ownerId), eq(callsTable.status, "in_progress"))),
    db.select({ c: count() }).from(issuesTable),
    db.select({ c: count() }).from(automationsTable).where(and(eq(automationsTable.ownerId, ownerId), eq(automationsTable.enabled, true))),
    db.select({ c: count() }).from(auditEventsTable).where(and(eq(auditEventsTable.ownerId, ownerId), gte(auditEventsTable.createdAt, todayStart))),
    db.select({ c: count() }).from(auditEventsTable).where(and(eq(auditEventsTable.ownerId, ownerId), gte(auditEventsTable.createdAt, weekAgo))),
    db.select().from(connectionsTable).where(eq(connectionsTable.ownerId, ownerId)),
  ]);

  const PROVIDERS = ["gmail", "outlook", "whatsapp", "twilio", "teams", "notion", "linear"];
  const LABELS: Record<string, string> = { gmail: "Gmail", outlook: "Outlook", whatsapp: "WhatsApp", twilio: "Twilio Voice", teams: "Microsoft Teams", notion: "Notion", linear: "Linear" };
  const connMap: Record<string, any> = {};
  for (const c of connections) connMap[c.provider] = c;

  const connectionHealth = PROVIDERS.map((p) => ({
    provider: p,
    status: connMap[p]?.status ?? "disconnected",
    label: LABELS[p] ?? p,
  }));

  res.json({
    globalPaused: false,
    sandboxMode: true,
    activeExecutions: activeExecutions[0].c,
    unreadEmails: unreadEmails[0].c,
    openWhatsApp: openWA[0].c,
    upcomingMeetings: upcomingMeetings[0].c,
    activeCalls: activeCalls[0].c,
    openIssues: openIssues[0].c,
    activeAutomations: activeAutomations[0].c,
    todayActions: todayActions[0].c,
    weeklyAuditCount: weeklyAudit[0].c,
    connectionHealth,
  });
});

router.get("/dashboard/activity", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const limit = Math.min(Number(req.query.limit) || 20, 50);

  const events = await db
    .select()
    .from(auditEventsTable)
    .where(eq(auditEventsTable.ownerId, ownerId))
    .orderBy(desc(auditEventsTable.createdAt))
    .limit(limit);

  const items = events.map((e) => ({
    id: e.id,
    type: e.channel === "email" ? "email" : e.channel === "whatsapp" ? "whatsapp" : e.channel === "calls" ? "call" : e.channel === "meetings" ? "meeting" : e.channel === "projects" ? "project" : "audit",
    title: e.action,
    summary: e.resultSummary ?? e.inputSummary ?? "",
    channel: e.channel,
    status: e.status,
    timestamp: e.createdAt,
    executionId: e.executionId,
  }));

  res.json(items);
});

export default router;
