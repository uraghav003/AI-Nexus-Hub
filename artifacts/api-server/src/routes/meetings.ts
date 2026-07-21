import { Router, type IRouter } from "express";
import { db, meetingsTable, executionsTable } from "@workspace/db";
import { eq, and, desc, count } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/meetings", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const status = req.query.status as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const offset = Number(req.query.offset) || 0;

  const conditions: any[] = [eq(meetingsTable.ownerId, ownerId)];
  if (status) conditions.push(eq(meetingsTable.status, status));
  const where = conditions.length > 1 ? and(...conditions) : conditions[0];

  const [items, totalRes] = await Promise.all([
    db.select().from(meetingsTable).where(where).orderBy(desc(meetingsTable.startAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(meetingsTable).where(where),
  ]);

  res.json({
    items: items.map((m) => ({
      id: m.id,
      title: m.title,
      status: m.status,
      startAt: m.startAt,
      endAt: m.endAt,
      joinUrl: m.joinUrl,
      attendeeCount: (m.attendees as any[] ?? []).length,
      hasNotes: !!m.notes,
      hasActionItems: (m.actionItems as any[] ?? []).length > 0,
      calendarEventId: m.calendarEventId,
    })),
    total: totalRes[0].c,
    offset,
    limit,
  });
});

router.get("/meetings/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [meeting] = await db.select().from(meetingsTable).where(and(eq(meetingsTable.id, id), eq(meetingsTable.ownerId, ownerId)));
  if (!meeting) { res.status(404).json({ error: "Meeting not found" }); return; }
  res.json({
    ...meeting,
    attendees: meeting.attendees ?? [],
    actionItems: meeting.actionItems ?? [],
    attendeeCount: (meeting.attendees as any[] ?? []).length,
    hasNotes: !!meeting.notes,
    hasActionItems: (meeting.actionItems as any[] ?? []).length > 0,
  });
});

router.post("/meetings/create", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { title, agenda, startAt, durationMinutes, attendeeEmails } = req.body ?? {};
  if (!title || !agenda || !startAt || !durationMinutes || !attendeeEmails) {
    res.status(400).json({ error: "title, agenda, startAt, durationMinutes, attendeeEmails required" });
    return;
  }
  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Create Teams meeting: ${title}`, status: "queued", channel: "meetings", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

router.post("/meetings/:id/notes", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [meeting] = await db.select().from(meetingsTable).where(and(eq(meetingsTable.id, id), eq(meetingsTable.ownerId, ownerId)));
  if (!meeting) { res.status(404).json({ error: "Meeting not found" }); return; }
  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Generate notes for meeting: ${meeting.title}`, status: "queued", channel: "meetings", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

export default router;
