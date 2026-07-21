import { Router, type IRouter } from "express";
import { db, auditEventsTable } from "@workspace/db";
import { eq, and, desc, count, gte, lte } from "drizzle-orm";
import { requireAuth, getOwnerId } from "../lib/auth";

const router: IRouter = Router();

router.get("/audit", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { executionId, channel, action, from, to } = req.query as Record<string, string>;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const offset = Number(req.query.offset) || 0;

  const conditions: any[] = [eq(auditEventsTable.ownerId, ownerId)];
  if (executionId) conditions.push(eq(auditEventsTable.executionId, executionId));
  if (channel) conditions.push(eq(auditEventsTable.channel, channel));
  if (from) conditions.push(gte(auditEventsTable.createdAt, new Date(from)));
  if (to) conditions.push(lte(auditEventsTable.createdAt, new Date(to)));
  const where = conditions.length > 1 ? and(...conditions) : conditions[0];

  const [items, totalRes] = await Promise.all([
    db.select().from(auditEventsTable).where(where).orderBy(desc(auditEventsTable.createdAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(auditEventsTable).where(where),
  ]);

  res.json({ items, total: totalRes[0].c, offset, limit });
});

router.get("/audit/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [event] = await db.select().from(auditEventsTable).where(and(eq(auditEventsTable.id, id), eq(auditEventsTable.ownerId, ownerId)));
  if (!event) { res.status(404).json({ error: "Audit event not found" }); return; }
  res.json(event);
});

export default router;
