import { type Request, type Response, type NextFunction } from "express";
import { db, sessionsTable, ownersTable } from "@workspace/db";
import { eq, and, gt } from "drizzle-orm";
import crypto from "crypto";

export function generateId(): string {
  return crypto.randomUUID();
}

export function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + "nexus-salt-2024").digest("hex");
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Accept session from: x-session-id header, Authorization Bearer token, or cookie
  const authHeader = req.headers["authorization"] as string | undefined;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
  const sessionId = req.headers["x-session-id"] as string | undefined
    || bearerToken
    || req.cookies?.sessionId;
  if (!sessionId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const now = new Date();
  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(and(eq(sessionsTable.id, sessionId), gt(sessionsTable.expiresAt, now)));
  if (!session) {
    res.status(401).json({ error: "Session expired or invalid" });
    return;
  }
  const [owner] = await db.select().from(ownersTable).where(eq(ownersTable.id, session.ownerId));
  if (!owner) {
    res.status(401).json({ error: "Owner not found" });
    return;
  }
  (req as any).owner = owner;
  (req as any).ownerId = owner.id;
  next();
}

export function getOwner(req: Request): any {
  return (req as any).owner;
}
export function getOwnerId(req: Request): string {
  return (req as any).ownerId;
}
