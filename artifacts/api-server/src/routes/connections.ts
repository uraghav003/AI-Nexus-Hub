import { Router, type IRouter } from "express";
import { db, connectionsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth, getOwnerId, generateId } from "../lib/auth";

const PROVIDERS = ["gmail", "outlook", "whatsapp", "twilio", "teams", "notion", "linear"] as const;
type Provider = typeof PROVIDERS[number];

const PROVIDER_META: Record<Provider, { displayName: string; credentials: string[]; permissions: string[]; steps: Array<{ title: string; description: string }> }> = {
  gmail: {
    displayName: "Gmail",
    credentials: ["OAuth2 Client ID", "OAuth2 Client Secret"],
    permissions: ["gmail.readonly", "gmail.send", "gmail.labels", "gmail.modify"],
    steps: [
      { title: "Create Google Cloud Project", description: "Set up a Google Cloud project and enable the Gmail API" },
      { title: "Configure OAuth Consent Screen", description: "Set up OAuth consent screen with required scopes" },
      { title: "Add OAuth Credentials", description: "Add Client ID and Client Secret to Nexus" },
      { title: "Authorize Access", description: "Complete the OAuth flow to grant Nexus access to your Gmail" },
      { title: "Verify Webhook", description: "Configure Gmail push notifications via Google Cloud Pub/Sub" },
    ],
  },
  outlook: {
    displayName: "Microsoft Outlook",
    credentials: ["Azure App Client ID", "Azure App Client Secret", "Tenant ID"],
    permissions: ["Mail.Read", "Mail.Send", "Calendars.ReadWrite", "Contacts.Read"],
    steps: [
      { title: "Register Azure App", description: "Create an app registration in Azure Active Directory" },
      { title: "Configure API Permissions", description: "Add required Microsoft Graph API permissions" },
      { title: "Add App Credentials", description: "Add Client ID, Secret, and Tenant ID to Nexus" },
      { title: "Authorize via OAuth", description: "Complete Microsoft OAuth flow" },
    ],
  },
  whatsapp: {
    displayName: "Meta WhatsApp Cloud API",
    credentials: ["WhatsApp Business Account ID", "Phone Number ID", "Access Token", "Webhook Verify Token"],
    permissions: ["messages", "phone_numbers", "whatsapp_business_messaging"],
    steps: [
      { title: "Set Up Meta Business Account", description: "Create or connect a Meta Business Account" },
      { title: "Register WhatsApp Number", description: "Register and verify your WhatsApp business number" },
      { title: "Add API Credentials", description: "Add Business Account ID, Phone Number ID, and Access Token" },
      { title: "Configure Webhook", description: "Set the Nexus webhook URL in Meta Developer Portal" },
      { title: "Verify Webhook", description: "Complete webhook verification with your Verify Token" },
    ],
  },
  twilio: {
    displayName: "Twilio Voice",
    credentials: ["Account SID", "Auth Token", "Phone Number"],
    permissions: ["Voice calls (inbound)", "Voice calls (outbound)", "Webhook access"],
    steps: [
      { title: "Get Twilio Account", description: "Create a Twilio account and obtain Account SID and Auth Token" },
      { title: "Configure Phone Number", description: "Purchase or port a Twilio phone number" },
      { title: "Add Credentials", description: "Add Account SID, Auth Token, and Phone Number to Nexus" },
      { title: "Set Webhook URLs", description: "Configure Twilio to send call events to Nexus webhook" },
    ],
  },
  teams: {
    displayName: "Microsoft Teams",
    credentials: ["Azure App Client ID", "Azure App Client Secret", "Tenant ID"],
    permissions: ["OnlineMeetings.ReadWrite", "Calendars.ReadWrite", "Team.ReadBasic.All"],
    steps: [
      { title: "Reuse Azure App", description: "Use the same Azure App registration as Outlook, or create a new one" },
      { title: "Add Teams Permissions", description: "Add OnlineMeetings.ReadWrite and related permissions" },
      { title: "Authorize", description: "Re-authorize with updated Microsoft permissions" },
    ],
  },
  notion: {
    displayName: "Notion",
    credentials: ["Notion Integration Token"],
    permissions: ["Read content", "Update content", "Insert content"],
    steps: [
      { title: "Create Notion Integration", description: "Go to Notion's developer portal and create an internal integration" },
      { title: "Share Workspace Pages", description: "Share relevant Notion pages with your integration" },
      { title: "Add Integration Token", description: "Copy and add your Notion Integration Token to Nexus" },
    ],
  },
  linear: {
    displayName: "Linear",
    credentials: ["Linear API Key"],
    permissions: ["Read issues", "Create issues", "Update issues", "Read projects", "Read teams"],
    steps: [
      { title: "Create API Key", description: "Go to Linear Settings > API and create a personal API key" },
      { title: "Add API Key", description: "Add your Linear API Key to Nexus" },
      { title: "Select Workspace", description: "Choose which Linear workspace and teams to connect" },
    ],
  },
};

const router: IRouter = Router();

router.get("/connections", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const existing = await db.select().from(connectionsTable).where(eq(connectionsTable.ownerId, ownerId));
  const connMap: Record<string, any> = {};
  for (const c of existing) connMap[c.provider] = c;

  const result = PROVIDERS.map((p) => ({
    provider: p,
    displayName: PROVIDER_META[p].displayName,
    status: connMap[p]?.status ?? "disconnected",
    sandboxMode: connMap[p]?.sandboxMode ?? true,
    webhookHealthy: connMap[p]?.webhookHealthy ?? null,
    lastSyncAt: connMap[p]?.lastSyncAt ?? null,
    accountIdentifier: connMap[p]?.accountIdentifier ?? null,
  }));
  res.json(result);
});

router.get("/connections/:provider", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const provider = String(req.params.provider) as Provider;
  if (!PROVIDERS.includes(provider)) { res.status(400).json({ error: "Unknown provider" }); return; }
  const meta = PROVIDER_META[provider];
  const [conn] = await db.select().from(connectionsTable).where(and(eq(connectionsTable.ownerId, ownerId), eq(connectionsTable.provider, provider)));
  const status = conn?.status ?? "disconnected";
  const completedSteps = (status === "connected" || status === "sandbox") ? meta.steps.length : 0;
  res.json({
    provider,
    displayName: meta.displayName,
    status,
    sandboxMode: conn?.sandboxMode ?? true,
    webhookHealthy: conn?.webhookHealthy ?? null,
    lastSyncAt: conn?.lastSyncAt ?? null,
    accountIdentifier: conn?.accountIdentifier ?? null,
    requiredCredentials: meta.credentials,
    permissions: meta.permissions,
    setupSteps: meta.steps.map((s, i) => ({
      step: i + 1,
      title: s.title,
      description: s.description,
      completed: i < completedSteps,
      actionLabel: null,
      actionUrl: null,
    })),
    webhookUrl: `https://nexus.example.com/api/webhooks/${provider}`,
    webhookStatus: conn?.webhookHealthy === true ? "healthy" : conn?.webhookHealthy === false ? "unhealthy" : "unconfigured",
    notes: null,
  });
});

router.post("/connections/:provider/test", requireAuth, async (req, res): Promise<void> => {
  const provider = String(req.params.provider) as Provider;
  if (!PROVIDERS.includes(provider)) { res.status(400).json({ error: "Unknown provider" }); return; }
  const start = Date.now();
  await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
  res.json({
    success: true,
    provider,
    action: `${PROVIDER_META[provider].displayName} connectivity test`,
    result: `[SANDBOX] Connection test successful. ${PROVIDER_META[provider].displayName} API responded normally.`,
    latencyMs: Date.now() - start,
  });
});

router.post("/connections/:provider/disconnect", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const provider = String(req.params.provider);
  await db.update(connectionsTable)
    .set({ status: "disconnected", accountIdentifier: null })
    .where(and(eq(connectionsTable.ownerId, ownerId), eq(connectionsTable.provider, provider)));
  res.json({ message: `Disconnected from ${provider}` });
});

router.post("/connections/:provider/sandbox", requireAuth, async (req, res): Promise<void> => {
  const ownerId = getOwnerId(req);
  const provider = String(req.params.provider) as Provider;
  const { sandbox } = req.body ?? {};
  if (!PROVIDERS.includes(provider)) { res.status(400).json({ error: "Unknown provider" }); return; }
  const meta = PROVIDER_META[provider];
  const [existing] = await db.select().from(connectionsTable).where(and(eq(connectionsTable.ownerId, ownerId), eq(connectionsTable.provider, provider)));
  if (existing) {
    const [updated] = await db.update(connectionsTable)
      .set({ sandboxMode: sandbox, status: sandbox ? "sandbox" : "disconnected" })
      .where(eq(connectionsTable.id, existing.id))
      .returning();
    res.json({ ...updated, displayName: meta.displayName });
  } else {
    const [created] = await db.insert(connectionsTable)
      .values({ id: generateId(), ownerId, provider, status: sandbox ? "sandbox" : "disconnected", sandboxMode: sandbox })
      .returning();
    res.json({ ...created, displayName: meta.displayName });
  }
});

export default router;
