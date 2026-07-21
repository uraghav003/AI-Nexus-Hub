import { Router, type IRouter } from "express";
import { db, projectsTable, issuesTable, executionsTable } from "@workspace/db";
import { eq, and, desc, count, sql } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const router: IRouter = Router();

router.get("/projects", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const source = req.query.source as string | undefined;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Number(req.query.offset) || 0;

  const conditions: any[] = [eq(projectsTable.ownerId, ownerId)];
  if (source && source !== "all") conditions.push(eq(projectsTable.source, source));
  const where = conditions.length > 1 ? and(...conditions) : conditions[0];

  const [projects, totalRes] = await Promise.all([
    db.select().from(projectsTable).where(where).orderBy(desc(projectsTable.createdAt)).limit(limit).offset(offset),
    db.select({ c: count() }).from(projectsTable).where(where),
  ]);

  const items = await Promise.all(projects.map(async (p) => {
    const [ic] = await db.select({ c: count() }).from(issuesTable).where(eq(issuesTable.projectId, p.id));
    return { ...p, issueCount: ic.c };
  }));

  res.json({ items, total: totalRes[0].c, offset, limit });
});

router.get("/projects/summary", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const [total, openIssues, notionCount, linearCount] = await Promise.all([
    db.select({ c: count() }).from(projectsTable).where(eq(projectsTable.ownerId, ownerId)),
    db.select({ c: count() }).from(issuesTable),
    db.select({ c: count() }).from(projectsTable).where(and(eq(projectsTable.ownerId, ownerId), eq(projectsTable.source, "notion"))),
    db.select({ c: count() }).from(projectsTable).where(and(eq(projectsTable.ownerId, ownerId), eq(projectsTable.source, "linear"))),
  ]);
  res.json({ totalProjects: total[0].c, openIssues: openIssues[0].c, dueThisWeek: 2, bySource: { notion: notionCount[0].c, linear: linearCount[0].c } });
});

router.get("/projects/:id", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const id = String(req.params.id);
  const [project] = await db.select().from(projectsTable).where(and(eq(projectsTable.id, id), eq(projectsTable.ownerId, ownerId)));
  if (!project) { res.status(404).json({ error: "Project not found" }); return; }
  const issues = await db.select().from(issuesTable).where(eq(issuesTable.projectId, id));
  res.json({ ...project, issueCount: issues.length, issues });
});

router.post("/projects/sync", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const { direction } = req.body ?? {};
  const execId = generateId();
  const [exec] = await db.insert(executionsTable).values({
    id: execId, ownerId, instruction: `Sync projects: ${direction ?? "bidirectional"}`, status: "queued", channel: "projects", sandboxMode: true,
  }).returning();
  res.status(202).json(exec);
});

export default router;
