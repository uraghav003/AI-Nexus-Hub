import { db, ownersTable, sessionsTable, connectionsTable, policiesTable, emailThreadsTable, emailMessagesTable, whatsappConversationsTable, whatsappMessagesTable, callsTable, meetingsTable, projectsTable, issuesTable, automationsTable, auditEventsTable } from "@workspace/db";
import crypto from "crypto";

function id() { return crypto.randomUUID(); }
function hashPassword(p: string) { return crypto.createHash("sha256").update(p + "nexus-salt-2024").digest("hex"); }
function ago(hours: number) { return new Date(Date.now() - hours * 3600 * 1000); }
function future(hours: number) { return new Date(Date.now() + hours * 3600 * 1000); }

async function seed() {
  console.log("Seeding Nexus sandbox data...");

  // Clear existing data
  await db.delete(auditEventsTable);
  await db.delete(issuesTable);
  await db.delete(projectsTable);
  await db.delete(automationsTable);
  await db.delete(meetingsTable);
  await db.delete(callsTable);
  await db.delete(whatsappMessagesTable);
  await db.delete(whatsappConversationsTable);
  await db.delete(emailMessagesTable);
  await db.delete(emailThreadsTable);
  await db.delete(policiesTable);
  await db.delete(connectionsTable);
  await db.delete(sessionsTable);
  await db.delete(ownersTable);

  // Owner
  const ownerId = id();
  await db.insert(ownersTable).values({
    id: ownerId,
    email: "owner@nexus.ai",
    passwordHash: hashPassword("nexus2024"),
    name: "Arjun Sharma",
    timezone: "Asia/Calcutta",
    language: "English",
    voice: "alloy",
    sandboxMode: true,
  });
  console.log("  Owner created: owner@nexus.ai / nexus2024");

  // Connections (all sandbox)
  const providers = ["gmail", "outlook", "whatsapp", "twilio", "teams", "notion", "linear"];
  for (const p of providers) {
    await db.insert(connectionsTable).values({
      id: id(), ownerId, provider: p, status: "sandbox", sandboxMode: true, webhookHealthy: true,
      accountIdentifier: p === "gmail" ? "arjun@example.com" : p === "outlook" ? "arjun@company.com" : p === "twilio" ? "+91 98765 43210" : p === "notion" ? "Arjun's Workspace" : p === "linear" ? "company-workspace" : null,
      lastSyncAt: ago(0.5),
    });
  }

  // Policy
  const policyId = id();
  await db.insert(policiesTable).values({
    id: policyId, ownerId, globalPaused: false,
    channels: [
      { channel: "email", enabled: true, dailyLimit: 50, quietHoursStart: "22:00", quietHoursEnd: "07:00" },
      { channel: "whatsapp", enabled: true, dailyLimit: 100, quietHoursStart: null, quietHoursEnd: null },
      { channel: "calls", enabled: true, dailyLimit: 20, quietHoursStart: "21:00", quietHoursEnd: "08:00" },
      { channel: "meetings", enabled: true, dailyLimit: 10, quietHoursStart: null, quietHoursEnd: null },
      { channel: "projects", enabled: true, dailyLimit: null, quietHoursStart: null, quietHoursEnd: null },
    ],
    allowedDomains: ["company.com", "partner.io", "client.net"],
    blockedDomains: ["spam.com", "phishing.net"],
    dailyCostCapUsd: "5.00",
    dailyActionLimit: 200,
    timezone: "Asia/Calcutta",
  });

  // Email threads
  const threads = [
    { subject: "Q3 Product Roadmap Review", from: "Priya Patel", fromEmail: "priya@company.com", snippet: "Hi, can we schedule a sync to review the Q3 roadmap before the board meeting?", priority: "urgent", unread: true, provider: "gmail", labels: ["work", "roadmap"] },
    { subject: "Partnership Proposal — Acme Corp", from: "David Chen", fromEmail: "david@acme.io", snippet: "Following up on our discussion last week. I've prepared a detailed partnership proposal...", priority: "high", unread: true, provider: "gmail", labels: ["partnership", "priority"] },
    { subject: "Invoice #2847 — Due in 3 days", from: "Accounts Team", fromEmail: "accounts@vendor.com", snippet: "Please find attached Invoice #2847 for services rendered in June. Payment due by...", priority: "high", unread: true, provider: "outlook", labels: ["finance", "invoice"] },
    { subject: "Re: API Integration Support", from: "Rahul Kumar", fromEmail: "rahul@client.net", snippet: "We ran into an issue with the webhook endpoint. The signature validation is returning 403...", priority: "urgent", unread: true, provider: "gmail", labels: ["support", "technical"] },
    { subject: "Team Offsite Planning — September", from: "HR Team", fromEmail: "hr@company.com", snippet: "We are planning the Q3 team offsite for the first week of September. Please fill out...", priority: "normal", unread: false, provider: "outlook", labels: ["team", "event"] },
    { subject: "Monthly Analytics Report — June 2026", from: "Analytics Bot", fromEmail: "noreply@analytics.company.com", snippet: "Your monthly analytics report is ready. Key highlights: DAU up 23%, conversion rate 4.2%...", priority: "low", unread: false, provider: "gmail", labels: ["reports", "analytics"] },
    { subject: "Security Alert: Login from new device", from: "Security Team", fromEmail: "security@company.com", snippet: "We detected a login to your account from a new device in Mumbai, India. If this was you...", priority: "high", unread: true, provider: "gmail", labels: ["security", "alert"] },
    { subject: "Investor Update — Pre-Series A Deck", from: "Vikram Nair", fromEmail: "vikram@ventures.io", snippet: "Attached is the pre-Series A deck for your review. We would love your feedback before...", priority: "urgent", unread: true, provider: "gmail", labels: ["investor", "fundraising"] },
  ];

  for (const t of threads) {
    const threadId = id();
    const threadTime = ago(Math.random() * 48);
    await db.insert(emailThreadsTable).values({
      id: threadId, ownerId, provider: t.provider as any, externalId: `ext-${threadId.slice(0, 8)}`,
      subject: t.subject, snippet: t.snippet, fromName: t.from, fromEmail: t.fromEmail,
      messageCount: Math.floor(1 + Math.random() * 4), unread: t.unread,
      priority: t.priority as any, labels: t.labels as any,
      aiSummary: `AI Summary: ${t.snippet.slice(0, 80)}...`,
      lastMessageAt: threadTime,
    });
    await db.insert(emailMessagesTable).values({
      id: id(), threadId, externalId: `msg-${threadId.slice(0, 8)}`,
      fromName: t.from, fromEmail: t.fromEmail, toAddresses: ["arjun@example.com"] as any,
      subject: t.subject, bodyText: `${t.snippet}\n\nBest regards,\n${t.from}`,
      isOwn: false, sentAt: threadTime,
    });
  }

  // WhatsApp conversations
  const waConvs = [
    { name: "Priya Patel", phone: "+91 98765 12345", last: "Can you check the latest designs?", unread: 3, hasVoiceNote: true },
    { name: "Tech Support Bot", phone: "+1 415 555 0100", last: "Your ticket #4821 has been updated.", unread: 0, hasMedia: false },
    { name: "Ravi Sharma", phone: "+91 87654 32109", last: "Meeting confirmed for tomorrow 3pm", unread: 1, hasVoiceNote: false },
    { name: "Delivery Service", phone: "+91 90123 45678", last: "Your package will be delivered today between 2-5pm", unread: 2, hasMedia: false },
    { name: "Anjali Mehta", phone: "+91 76543 21098", last: "Thanks for the feedback! Working on the revisions now.", unread: 0, hasVoiceNote: false },
  ];

  for (const c of waConvs) {
    const convId = id();
    const convTime = ago(Math.random() * 24);
    await db.insert(whatsappConversationsTable).values({
      id: convId, ownerId, contactName: c.name, contactPhone: c.phone,
      status: "open", lastMessage: c.last, unreadCount: c.unread,
      hasVoiceNote: c.hasVoiceNote ?? false, hasMedia: c.hasMedia ?? false,
      lastMessageAt: convTime,
    });
    await db.insert(whatsappMessagesTable).values({
      id: id(), conversationId: convId, direction: "inbound", type: "text",
      textContent: c.last, deliveryStatus: "read", sentAt: convTime,
    });
    await db.insert(whatsappMessagesTable).values({
      id: id(), conversationId: convId, direction: "outbound", type: "text",
      textContent: "Got it. I'll review and get back to you shortly.", deliveryStatus: "read",
      sentAt: new Date(convTime.getTime() - 3600000),
    });
  }

  // Calls
  const calls = [
    { direction: "inbound", status: "completed", from: "+91 98765 43210", to: "+91 90987 65432", contact: "Priya Patel", duration: 423, summary: "Discussed Q3 roadmap priorities. Key decisions: feature freeze on Aug 15, focus on mobile performance.", aiHandled: true },
    { direction: "outbound", status: "completed", from: "+91 90987 65432", to: "+1 650 555 0199", contact: "David Chen (Acme)", duration: 187, summary: "Partnership call. David will send revised proposal by EOD Friday.", aiHandled: true },
    { direction: "inbound", status: "missed", from: "+91 87654 32109", to: "+91 90987 65432", contact: "Ravi Sharma", duration: null, summary: null, aiHandled: false },
    { direction: "outbound", status: "completed", from: "+91 90987 65432", to: "+91 76543 21098", contact: "Anjali Mehta", duration: 312, summary: "Design review call. Approved new onboarding flow, requested changes to dashboard layout.", aiHandled: true },
    { direction: "inbound", status: "completed", from: "+1 800 555 0100", to: "+91 90987 65432", contact: "Unknown", duration: 94, summary: "Automated compliance verification call. No action required.", aiHandled: true },
  ];

  for (const c of calls) {
    const callId = id();
    const callTime = ago(Math.random() * 72);
    const transcript = c.aiHandled ? JSON.stringify([
      { speaker: "ai", text: "Hello, this is Nexus AI assistant. How can I help you today?", timestampMs: 0 },
      { speaker: "caller", text: "Hi, I wanted to discuss the project status.", timestampMs: 3000 },
      { speaker: "ai", text: "Of course. I'll relay your message. Could you summarize the key points?", timestampMs: 6500 },
    ]) : null;
    await db.insert(callsTable).values({
      id: callId, ownerId, direction: c.direction as any, status: c.status as any,
      fromNumber: c.from, toNumber: c.to, contactName: c.contact,
      durationSeconds: c.duration, summary: c.summary,
      transcriptJson: transcript, actionItems: c.summary ? ["Follow up via email", "Update CRM record"] as any : [] as any,
      escalated: false, recorded: false, aiHandled: c.aiHandled,
      startedAt: callTime, endedAt: c.duration ? new Date(callTime.getTime() + c.duration * 1000) : null,
    });
  }

  // Meetings
  const meetings = [
    { title: "Q3 Product Roadmap Review", start: future(26), end: future(27.5), status: "upcoming", attendees: ["priya@company.com", "vikram@ventures.io", "david@acme.io"], agenda: "1. Review Q2 outcomes\n2. Prioritize Q3 features\n3. Resource allocation\n4. Timeline review\n5. Open Q&A" },
    { title: "Weekly Engineering Standup", start: future(2), end: future(2.5), status: "upcoming", attendees: ["rahul@client.net", "anjali@company.com"], agenda: "1. What did you do yesterday?\n2. What will you do today?\n3. Any blockers?" },
    { title: "Investor Sync — Pre Series A", start: ago(2), end: ago(1.5), status: "completed", attendees: ["vikram@ventures.io"], agenda: "1. Business metrics review\n2. Product demo\n3. Fundraising timeline\n4. Questions", notes: "Positive meeting. Vikram expressed strong interest. Requested updated financial projections by next week.", actionItems: ["Send updated financial projections", "Schedule follow-up with full partner team", "Prepare demo environment"] as any },
    { title: "Design Review: New Dashboard", start: ago(48), end: ago(47.5), status: "completed", attendees: ["anjali@company.com"], agenda: "1. Review new dashboard mockups\n2. User testing feedback\n3. Approve final designs", notes: "Dashboard design approved with minor revisions. Mobile layout needs work.", actionItems: ["Revise mobile dashboard layout", "Update color contrast per accessibility guidelines"] as any },
  ];

  for (const m of meetings) {
    await db.insert(meetingsTable).values({
      id: id(), ownerId, title: m.title, status: m.status as any,
      startAt: m.start, endAt: m.end,
      joinUrl: "https://teams.microsoft.com/l/meetup-join/sandbox-link",
      agenda: m.agenda,
      attendees: m.attendees.map((email) => ({ name: email.split("@")[0], email, rsvp: "accepted" })) as any,
      notes: m.notes ?? null, actionItems: m.actionItems ?? [] as any, remindersSent: m.status === "upcoming",
    });
  }

  // Projects (Notion + Linear)
  const projectData = [
    { source: "notion", title: "Nexus AI Platform v2.0", status: "in_progress", externalId: "notion-proj-001", issues: [
      { title: "Design new onboarding flow", status: "in_progress", priority: "high", assignee: "Anjali Mehta" },
      { title: "Implement WhatsApp webhook handler", status: "done", priority: "medium", assignee: "Rahul Kumar" },
      { title: "Write API documentation", status: "todo", priority: "low", assignee: null },
    ]},
    { source: "linear", title: "Q3 Engineering Sprint", status: "active", externalId: "linear-proj-002", issues: [
      { title: "Fix authentication race condition", status: "in_progress", priority: "urgent", assignee: "Rahul Kumar" },
      { title: "Optimize database query performance", status: "todo", priority: "high", assignee: null },
      { title: "Add rate limiting to API endpoints", status: "todo", priority: "medium", assignee: "Priya Patel" },
      { title: "Implement audit log compression", status: "todo", priority: "low", assignee: null },
    ]},
    { source: "notion", title: "Product Specification: Voice AI", status: "planning", externalId: "notion-proj-003", issues: [
      { title: "Define conversation flow diagrams", status: "todo", priority: "high", assignee: null },
      { title: "Research Twilio Conversation AI integration", status: "in_progress", priority: "high", assignee: "Rahul Kumar" },
    ]},
  ];

  for (const p of projectData) {
    const projectId = id();
    await db.insert(projectsTable).values({
      id: projectId, ownerId, source: p.source as any, externalId: p.externalId,
      title: p.title, status: p.status, syncedAt: ago(1),
    });
    for (const issue of p.issues) {
      await db.insert(issuesTable).values({
        id: id(), projectId, source: p.source as any, externalId: `${p.source}-issue-${id().slice(0,8)}`,
        title: issue.title, status: issue.status, priority: issue.priority, assignee: issue.assignee,
      });
    }
  }

  // Automations
  const automationData = [
    { name: "Email Triage — Priority Detection", description: "Automatically triage incoming emails and assign priority labels based on sender, subject, and content analysis", channel: "email", trigger: "New email received", enabled: true, runCount: 247 },
    { name: "WhatsApp Auto-Reply (Business Hours)", description: "Send automated acknowledgement to WhatsApp messages received outside business hours (9am-6pm IST)", channel: "whatsapp", trigger: "Inbound message outside business hours", enabled: true, runCount: 83 },
    { name: "Meeting Notes to Linear", description: "After each completed Teams meeting, generate notes and create Linear issues for each action item", channel: "meetings", trigger: "Meeting status changes to completed", enabled: true, runCount: 12 },
    { name: "Daily Inbox Summary", description: "Generate and deliver a morning briefing of unread emails, pending WhatsApp messages, and upcoming meetings", channel: "cross_channel", trigger: "Daily at 8:00 AM IST", enabled: true, runCount: 42 },
    { name: "Notion Spec to Linear Issues", description: "When a Notion specification page is marked Ready, automatically create corresponding Linear issues", channel: "projects", trigger: "Notion page tagged as Ready", enabled: false, runCount: 7 },
    { name: "Follow-up Call Scheduler", description: "After an outbound call without a follow-up scheduled, create a reminder and draft follow-up email", channel: "calls", trigger: "Outbound call completed without scheduled follow-up", enabled: true, runCount: 31 },
  ];

  for (const a of automationData) {
    await db.insert(automationsTable).values({
      id: id(), ownerId, ...a, channel: a.channel as any, actions: ["analyse", "execute", "audit"] as any,
      lastRunAt: ago(Math.random() * 48),
    });
  }

  // Audit events
  const auditData = [
    { channel: "email", action: "Email triage: assign priority", actor: "ai", status: "success", inputSummary: "Thread: Q3 Product Roadmap Review", resultSummary: "Priority set to urgent, labels: work, roadmap", latencyMs: 320 },
    { channel: "whatsapp", action: "Send WhatsApp reply", actor: "ai", status: "success", inputSummary: "Conversation with Priya Patel", resultSummary: "Template message sent, delivery confirmed", latencyMs: 450 },
    { channel: "calls", action: "Handle inbound call", actor: "ai", status: "success", inputSummary: "Caller: +91 98765 43210 (Priya Patel)", resultSummary: "AI handled call, summary generated, transcript saved", latencyMs: 423000 },
    { channel: "meetings", action: "Create Teams meeting", actor: "ai", status: "success", inputSummary: "Q3 Product Roadmap Review — 5 attendees", resultSummary: "Calendar event created, join link generated, invites sent", latencyMs: 1200 },
    { channel: "projects", action: "Sync Notion to Linear", actor: "ai", status: "success", inputSummary: "Project: Nexus AI Platform v2.0", resultSummary: "3 issues created in Linear, 1 updated, 0 conflicts", latencyMs: 2100 },
    { channel: "email", action: "Send email reply", actor: "ai", status: "success", inputSummary: "Thread: Partnership Proposal — Acme Corp", resultSummary: "Reply sent to david@acme.io", latencyMs: 380 },
    { channel: "system", action: "Global pause activated", actor: "owner", status: "success", inputSummary: "Manual pause request", resultSummary: "All AI operations paused", latencyMs: 12 },
    { channel: "system", action: "Global pause deactivated", actor: "owner", status: "success", inputSummary: "Manual resume request", resultSummary: "AI operations resumed", latencyMs: 10 },
    { channel: "whatsapp", action: "Inbound webhook received", actor: "webhook", status: "success", inputSummary: "Signature validated, message from Ravi Sharma", resultSummary: "Message processed and routed to conversation handler", latencyMs: 45 },
    { channel: "email", action: "Gmail watch renewal", actor: "system", status: "success", inputSummary: "Daily watch renewal task", resultSummary: "Gmail push notification watch renewed for 7 days", latencyMs: 890 },
    { channel: "calls", action: "Policy boundary check", actor: "system", status: "blocked", inputSummary: "Attempted call to unknown international number", resultSummary: "Blocked: not in allowed contacts list, policy enforcement", latencyMs: 5 },
    { channel: "meetings", action: "Generate meeting notes", actor: "ai", status: "success", inputSummary: "Meeting: Investor Sync — Pre Series A", resultSummary: "Notes generated, 3 action items created, summary saved", latencyMs: 1800 },
  ];

  for (const a of auditData) {
    await db.insert(auditEventsTable).values({
      id: id(), ownerId, channel: a.channel as any, action: a.action, actor: a.actor as any,
      status: a.status as any, inputSummary: a.inputSummary, resultSummary: a.resultSummary,
      sandboxMode: true, latencyMs: a.latencyMs, createdAt: ago(Math.random() * 96),
    });
  }

  console.log("Seed complete.");
}

seed().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
