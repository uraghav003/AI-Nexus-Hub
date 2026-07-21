import { Router, type IRouter } from "express";
import { db, executionsTable, executionActionsTable, executionLogsTable, auditEventsTable } from "@workspace/db";
import { eq, and, desc, count, sql } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

// List executions
router.get("/executions", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const status = req.query.status as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;

  let query = db.select().from(executionsTable).where(eq(executionsTable.ownerId, ownerId));
  if (status) {
    query = db.select().from(executionsTable).where(and(eq(executionsTable.ownerId, ownerId), eq(executionsTable.status, status))) as any;
  }

  const [items, totalRes] = await Promise.all([
    query.orderBy(desc(executionsTable.createdAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(executionsTable).where(eq(executionsTable.ownerId, ownerId)),
  ]);

  res.json({ items, total: totalRes[0].c, offset, limit });
});

// Submit execution
router.post("/executions", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { instruction, channel, contextJson } = req.body ?? {};
  if (!instruction) {
    res.status(400).json({ error: "instruction required" });
    return;
  }

  const id = generateId();
  const [exec] = await db
    .insert(executionsTable)
    .values({
      id,
      ownerId,
      instruction,
      status: "queued",
      channel: channel ?? null,
      sandboxMode: true,
    })
    .returning();

  // Simulate async processing
  simulateExecution(exec.id, ownerId, instruction, channel).catch(() => {});

  res.status(202).json(exec);
});

// Get execution
router.get("/executions/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [exec] = await db.select().from(executionsTable).where(and(eq(executionsTable.id, id), eq(executionsTable.ownerId, ownerId)));
  if (!exec) { res.status(404).json({ error: "Execution not found" }); return; }

  const actions = await db.select().from(executionActionsTable).where(eq(executionActionsTable.executionId, id)).orderBy(executionActionsTable.step);
  res.json({ ...exec, actions });
});

// Retry
router.post("/executions/:id/retry", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [exec] = await db.select().from(executionsTable).where(and(eq(executionsTable.id, id), eq(executionsTable.ownerId, ownerId)));
  if (!exec) { res.status(404).json({ error: "Not found" }); return; }
  if (!["failed", "partial_failure"].includes(exec.status)) {
    res.status(400).json({ error: "Only failed executions can be retried" });
    return;
  }
  const newId = generateId();
  const [newExec] = await db.insert(executionsTable).values({
    id: newId,
    ownerId,
    instruction: exec.instruction,
    status: "queued",
    channel: exec.channel,
    sandboxMode: exec.sandboxMode,
  }).returning();
  simulateExecution(newExec.id, ownerId, exec.instruction, exec.channel ?? undefined).catch(() => {});
  res.status(202).json(newExec);
});

// Cancel
router.post("/executions/:id/cancel", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [exec] = await db.select().from(executionsTable).where(and(eq(executionsTable.id, id), eq(executionsTable.ownerId, ownerId)));
  if (!exec) { res.status(404).json({ error: "Not found" }); return; }
  const [updated] = await db.update(executionsTable)
    .set({ status: "cancelled", completedAt: new Date() })
    .where(eq(executionsTable.id, id))
    .returning();
  res.json(updated);
});

// Get log
router.get("/executions/:id/log", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [exec] = await db.select({ id: executionsTable.id }).from(executionsTable).where(and(eq(executionsTable.id, id), eq(executionsTable.ownerId, ownerId)));
  if (!exec) { res.status(404).json({ error: "Not found" }); return; }
  const logs = await db.select().from(executionLogsTable).where(eq(executionLogsTable.executionId, id)).orderBy(executionLogsTable.seq);
  res.json(logs.map((l) => ({ seq: l.seq, timestamp: l.createdAt, level: l.level, message: l.message, dataJson: l.dataJson })));
});

// Background simulation for sandbox mode
async function simulateExecution(execId: string, ownerId: string, instruction: string, channel?: string | null): Promise<void> {
  await sleep(500);
  await db.update(executionsTable).set({ status: "running", startedAt: new Date(), specialist: detectSpecialist(instruction, channel ?? undefined) }).where(eq(executionsTable.id, execId));

  const steps = buildSteps(instruction, channel ?? undefined);
  const logEntries = [];

  logEntries.push({ id: generateId(), executionId: execId, seq: 1, level: "info", message: `Instruction received: "${instruction.slice(0, 80)}"` });
  await db.insert(executionLogsTable).values(logEntries);
  logEntries.length = 0;

  for (let i = 0; i < steps.length; i++) {
    const action = {
      id: generateId(),
      executionId: execId,
      step: i + 1,
      type: steps[i].type,
      description: steps[i].description,
      status: "running",
      attemptCount: 1,
      startedAt: new Date(),
    };
    await db.insert(executionActionsTable).values(action);
    await sleep(300 + Math.random() * 400);
    await db.update(executionActionsTable).set({ status: "completed", completedAt: new Date() }).where(eq(executionActionsTable.id, action.id));
    await db.insert(executionLogsTable).values({ id: generateId(), executionId: execId, seq: i + 2, level: "info", message: `[STEP ${i + 1}] ${steps[i].description} — completed`, createdAt: new Date() });
  }

  const start = Date.now();
  await db.update(executionsTable).set({
    status: "completed",
    completedAt: new Date(),
    latencyMs: Date.now() - start + 800,
    summary: `Completed: ${instruction.slice(0, 100)}`,
    plan: `1. Analyse instruction\n2. Route to specialist\n3. Execute actions\n4. Confirm completion`,
    tokenUsage: Math.floor(200 + Math.random() * 800),
  }).where(eq(executionsTable.id, execId));

  await db.insert(auditEventsTable).values({
    id: generateId(),
    ownerId,
    executionId: execId,
    channel: (channel as any) ?? "system",
    action: instruction.slice(0, 100),
    actor: "ai",
    status: "success",
    resultSummary: `Sandbox execution completed successfully`,
    sandboxMode: true,
    latencyMs: 800,
  });
}

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }

function detectSpecialist(instruction: string, channel?: string): string {
  const lower = instruction.toLowerCase();
  if (channel === "email" || lower.includes("email") || lower.includes("reply") || lower.includes("inbox")) return "EmailSpecialist";
  if (channel === "whatsapp" || lower.includes("whatsapp")) return "WhatsAppSpecialist";
  if (channel === "calls" || lower.includes("call") || lower.includes("phone")) return "VoiceSpecialist";
  if (channel === "meetings" || lower.includes("meeting") || lower.includes("teams")) return "MeetingSpecialist";
  if (channel === "projects" || lower.includes("notion") || lower.includes("linear") || lower.includes("issue")) return "ProjectSpecialist";
  return "Orchestrator";
}

function buildSteps(instruction: string, channel?: string): Array<{ type: string; description: string }> {
  return [
    { type: "analyse", description: "Analysing instruction and detecting intent" },
    { type: "policy_check", description: "Checking against autonomy policy and boundaries" },
    { type: "plan", description: "Building execution plan" },
    { type: "execute", description: `Executing action via ${detectSpecialist(instruction, channel)}` },
    { type: "confirm", description: "Confirming completion and recording audit event" },
  ];
}

export default router;
