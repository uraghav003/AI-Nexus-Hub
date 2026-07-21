import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import dashboardRouter from "./dashboard";
import executionsRouter from "./executions";
import inboxRouter from "./inbox";
import whatsappRouter from "./whatsapp";
import callsRouter from "./calls";
import meetingsRouter from "./meetings";
import projectsRouter from "./projects";
import automationsRouter from "./automations";
import connectionsRouter from "./connections";
import policiesRouter from "./policies";
import auditRouter from "./audit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(dashboardRouter);
router.use(executionsRouter);
router.use(inboxRouter);
router.use(whatsappRouter);
router.use(callsRouter);
router.use(meetingsRouter);
router.use(projectsRouter);
router.use(automationsRouter);
router.use(connectionsRouter);
router.use(policiesRouter);
router.use(auditRouter);

export default router;
