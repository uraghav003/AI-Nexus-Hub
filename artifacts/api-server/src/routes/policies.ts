import { Router, type IRouter } from "express";
import { db, policiesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

async function ensurePolicy(ownerId: string) {
  const [existing] = await db.select().from(policiesTable).where(eq(policiesTable.ownerId, ownerId));
  if (existing) return existing;
  const defaultChannels = ["email", "whatsapp", "calls", "meetings", "projects"].map((channel) => ({
    channel, enabled: true, dailyLimit: null, quietHoursStart: null, quietHoursEnd: null,
  }));
  const [created] = await db.insert(policiesTable).values({
    id: generateId(), ownerId, globalPaused: false, channels: defaultChannels, allowedDomains: [], blockedDomains: [], timezone: "Asia/Calcutta",
  }).returning();
  return created;
}

router.get("/policies", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const policy = await ensurePolicy(ownerId);
  res.json({
    id: policy.id,
    globalPaused: policy.globalPaused,
    pausedAt: policy.pausedAt,
    pauseReason: policy.pauseReason,
    channels: policy.channels ?? [],
    allowedDomains: policy.allowedDomains ?? [],
    blockedDomains: policy.blockedDomains ?? [],
    dailyCostCapUsd: policy.dailyCostCapUsd ? Number(policy.dailyCostCapUsd) : null,
    dailyActionLimit: policy.dailyActionLimit,
    timezone: policy.timezone,
    updatedAt: policy.updatedAt,
  });
});

router.patch("/policies", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const policy = await ensurePolicy(ownerId);
  const updates: any = { updatedAt: new Date() };
  const { channels, allowedDomains, blockedDomains, dailyCostCapUsd, dailyActionLimit, timezone } = req.body ?? {};
  if (channels != null) updates.channels = channels;
  if (allowedDomains != null) updates.allowedDomains = allowedDomains;
  if (blockedDomains != null) updates.blockedDomains = blockedDomains;
  if (dailyCostCapUsd != null) updates.dailyCostCapUsd = String(dailyCostCapUsd);
  if (dailyActionLimit != null) updates.dailyActionLimit = dailyActionLimit;
  if (timezone != null) updates.timezone = timezone;
  const [updated] = await db.update(policiesTable).set(updates).where(eq(policiesTable.id, policy.id)).returning();
  res.json({ ...updated, channels: updated.channels ?? [], allowedDomains: updated.allowedDomains ?? [], blockedDomains: updated.blockedDomains ?? [], dailyCostCapUsd: updated.dailyCostCapUsd ? Number(updated.dailyCostCapUsd) : null });
});

router.post("/policies/pause", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { paused, reason } = req.body ?? {};
  const policy = await ensurePolicy(ownerId);
  const [updated] = await db.update(policiesTable).set({
    globalPaused: paused,
    pausedAt: paused ? new Date() : null,
    pauseReason: paused ? (reason ?? "Manual pause") : null,
    updatedAt: new Date(),
  }).where(eq(policiesTable.id, policy.id)).returning();
  res.json({ ...updated, channels: updated.channels ?? [], allowedDomains: updated.allowedDomains ?? [], blockedDomains: updated.blockedDomains ?? [], dailyCostCapUsd: updated.dailyCostCapUsd ? Number(updated.dailyCostCapUsd) : null });
});

export default router;
