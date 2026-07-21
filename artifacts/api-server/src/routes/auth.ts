import { Router, type IRouter } from "express";
import { db, ownersTable, sessionsTable, connectionsTable, policiesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { generateId, hashPassword, requireAuth, getOwner, getOwnerId } from "../lib/auth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.post("/auth/login", async (req, res): Promise<void> => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    res.status(400).json({ error: "Email and password required" });
    return;
  }
  const [owner] = await db.select().from(ownersTable).where(eq(ownersTable.email, email));
  if (!owner || owner.passwordHash !== hashPassword(password)) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const sessionId = generateId();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
  await db.insert(sessionsTable).values({ id: sessionId, ownerId: owner.id, expiresAt });
  res.json({
    owner: {
      id: owner.id,
      email: owner.email,
      name: owner.name,
      timezone: owner.timezone,
      language: owner.language,
      voice: owner.voice,
      sandboxMode: owner.sandboxMode,
      createdAt: owner.createdAt,
    },
    sessionId,
  });
});

router.post("/auth/logout", requireAuth, async (req, res): Promise<void> => {
  const sessionId = req.headers["x-session-id"] as string || req.cookies?.sessionId;
  if (sessionId) {
    await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
  }
  res.json({ message: "Logged out" });
});

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const owner = getOwner(req);
  res.json({
    id: owner.id,
    email: owner.email,
    name: owner.name,
    timezone: owner.timezone,
    language: owner.language,
    voice: owner.voice,
    sandboxMode: owner.sandboxMode,
    createdAt: owner.createdAt,
  });
});

router.get("/auth/onboarding", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const connections = await db.select().from(connectionsTable).where(eq(connectionsTable.ownerId, ownerId));
  const statusMap: Record<string, boolean> = {};
  for (const c of connections) {
    statusMap[c.provider] = c.status === "connected" || c.status === "sandbox";
  }
  const providers = ["gmail", "outlook", "whatsapp", "twilio", "teams", "notion", "linear"];
  const result: Record<string, boolean> = {};
  for (const p of providers) {
    result[p] = statusMap[p] ?? false;
  }
  const allComplete = providers.every((p) => result[p]);
  res.json({ ...result, allComplete });
});

export default router;
