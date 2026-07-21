import { Router, type IRouter } from "express";
import { db, callsTable, executionsTable } from "@workspace/db";
import { eq, and, desc, count, avg, gte } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/calls", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const direction = req.query.direction as string | undefined;
  const status = req.query.status as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Number(req.query.offset) || 0;

  const conditions: any[] = [eq(callsTable.ownerId, ownerId)];
  if (direction && direction !== "all") conditions.push(eq(callsTable.direction, direction));
  if (status) conditions.push(eq(callsTable.status, status));
  const where = conditions.length > 1 ? and(...conditions) : conditions[0];

  const [items, totalRes] = await Promise.all([
    db.select().from(callsTable).where(where).orderBy(desc(callsTable.createdAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(callsTable).where(where),
  ]);

  res.json({
    items: items.map((c) => ({
      id: c.id,
      direction: c.direction,
      status: c.status,
      fromNumber: c.fromNumber,
      toNumber: c.toNumber,
      contactName: c.contactName,
      durationSeconds: c.durationSeconds,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      hasSummary: !!c.summary,
      hasTranscript: !!c.transcriptJson,
      aiHandled: c.aiHandled,
    })),
    total: totalRes[0].c,
    offset,
    limit,
  });
});

router.get("/calls/summary", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const [total, inbound, outbound, missed] = await Promise.all([
    db.select({ c: count() }).from(callsTable).where(and(eq(callsTable.ownerId, ownerId), gte(callsTable.createdAt, todayStart))),
    db.select({ c: count() }).from(callsTable).where(and(eq(callsTable.ownerId, ownerId), eq(callsTable.direction, "inbound"))),
    db.select({ c: count() }).from(callsTable).where(and(eq(callsTable.ownerId, ownerId), eq(callsTable.direction, "outbound"))),
    db.select({ c: count() }).from(callsTable).where(and(eq(callsTable.ownerId, ownerId), eq(callsTable.status, "missed"))),
  ]);
  res.json({ totalToday: total[0].c, inbound: inbound[0].c, outbound: outbound[0].c, missed: missed[0].c, avgDurationSeconds: null });
});

router.get("/calls/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [call] = await db.select().from(callsTable).where(and(eq(callsTable.id, id), eq(callsTable.ownerId, ownerId)));
  if (!call) { res.status(404).json({ error: "Call not found" }); return; }
  let transcript: any[] = [];
  try { transcript = call.transcriptJson ? JSON.parse(call.transcriptJson) : []; } catch {}
  res.json({
    ...call,
    hasSummary: !!call.summary,
    hasTranscript: !!call.transcriptJson,
    transcript,
    actionItems: call.actionItems ?? [],
  });
});

router.post("/calls/initiate", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { toNumber, contactName, purpose } = req.body ?? {};
  if (!toNumber || !purpose) { res.status(400).json({ error: "toNumber and purpose required" }); return; }
  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Outbound call to ${contactName ?? toNumber}: ${purpose}`, status: "queued", channel: "calls", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

export default router;
