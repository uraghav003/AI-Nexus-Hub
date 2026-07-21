import { Router, type IRouter } from "express";
import { db, automationsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/automations", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const items = await db.select().from(automationsTable).where(eq(automationsTable.ownerId, ownerId));
  res.json(items);
});

router.post("/automations", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { name, description, channel, trigger, actions, enabled } = req.body ?? {};
  if (!name || !description || !channel || !trigger) {
    res.status(400).json({ error: "name, description, channel, trigger required" });
    return;
  }
  const [automation] = await db.insert(automationsTable).values({
    id: generateId(), ownerId, name, description, channel, trigger, actions: actions ?? [], enabled: enabled ?? true,
  }).returning();
  res.status(201).json(automation);
});

router.get("/automations/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [automation] = await db.select().from(automationsTable).where(and(eq(automationsTable.id, id), eq(automationsTable.ownerId, ownerId)));
  if (!automation) { res.status(404).json({ error: "Not found" }); return; }
  res.json(automation);
});

router.patch("/automations/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const updates: any = {};
  const { name, description, trigger, enabled } = req.body ?? {};
  if (name != null) updates.name = name;
  if (description != null) updates.description = description;
  if (trigger != null) updates.trigger = trigger;
  if (enabled != null) updates.enabled = enabled;
  const [updated] = await db.update(automationsTable).set(updates).where(and(eq(automationsTable.id, id), eq(automationsTable.ownerId, ownerId))).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(updated);
});

router.delete("/automations/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  await db.delete(automationsTable).where(and(eq(automationsTable.id, id), eq(automationsTable.ownerId, ownerId)));
  res.sendStatus(204);
});

router.post("/automations/:id/toggle", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const { enabled } = req.body ?? {};
  const [updated] = await db.update(automationsTable).set({ enabled }).where(and(eq(automationsTable.id, id), eq(automationsTable.ownerId, ownerId))).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(updated);
});

export default router;
