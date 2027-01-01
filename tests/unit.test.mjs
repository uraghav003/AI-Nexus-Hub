import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AVAILABLE_SKILLS,
  callGemini,
  callOpenAICompat,
  createAppServer,
  extractInteractionResult,
  handleSystemCommand,
  isSelfLoopUrl,
  migrateTodoSkills,
} from "../server.mjs";
import { buildSkillPromptContext, listSkills } from "../skills.mjs";
import {
  buildMemoryPromptContext,
  learnFromMessage,
} from "../memory.mjs";
import { runDoctor } from "../doctor.mjs";

test("handleSystemCommand handles max plugins, list, clear, [cmd] prefix, and non-system input", () => {
  assert.equal(handleSystemCommand("hello world"), null);
  assert.equal(handleSystemCommand(""), null);

  const maxRes = handleSystemCommand("[cmd] connect max plugins");
  assert.ok(maxRes);
  assert.equal(maxRes.skillMode, "auto");
  assert.deepEqual(maxRes.activeSkills, AVAILABLE_SKILLS);
  assert.ok(maxRes.reply.includes("[STATUS] Max plugins connected"));

  const listRes = handleSystemCommand("list plugins", [
    "Planner",
    "DeepSearch",
  ]);
  assert.ok(listRes);
  assert.deepEqual(listRes.activeSkills, ["Planner", "Web DeepSearch"]);
  assert.ok(listRes.reply.includes("Active: Planner | Web DeepSearch"));

  const clearRes = handleSystemCommand("  CLEAR  ", ["Builder", "Reviewer"]);
  assert.ok(clearRes);
  assert.deepEqual(clearRes.activeSkills, ["Planner"]);
  assert.ok(clearRes.reply.includes("Planner only"));
});

test("HTTP server handles skills, plugins CRUD/validation, todo edge cases, and search validation", async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://localhost:${port}`;

  try {
    const skillsRes = await fetch(`${base}/api/skills`);
    assert.equal(skillsRes.status, 200);
    const skillsJson = await skillsRes.json();
    assert.ok(Array.isArray(skillsJson.skills));
    assert.equal(skillsJson.count, skillsJson.skills.length);

    const missingSkill = await fetch(`${base}/api/skills?name=__nonexistent__`);
    assert.equal(missingSkill.status, 404);

    const badPlugin = await fetch(`${base}/api/plugins`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "bad", url: "ftp://invalid" }),
    });
    assert.equal(badPlugin.status, 400);

    const addPlugin = await fetch(`${base}/api/plugins`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "test-plugin",
        url: "https://example.com/hook",
        enabled: false,
      }),
    });
    assert.equal(addPlugin.status, 201);
    const addedPlugin = await addPlugin.json();
    assert.equal(addedPlugin.plugin.enabled, false);

    try {
      const listPlugins = await fetch(`${base}/api/plugins`);
      assert.equal(listPlugins.status, 200);
      const listJson = await listPlugins.json();
      assert.ok(listJson.plugins.some((p) => p.id === addedPlugin.plugin.id));
    } finally {
      const delPlugin = await fetch(
        `${base}/api/plugins?id=${encodeURIComponent(addedPlugin.plugin.id)}`,
        { method: "DELETE" },
      );
      assert.equal(delPlugin.status, 200);
    }

    const badTodo = await fetch(`${base}/api/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "   " }),
    });
    assert.equal(badTodo.status, 400);

    const missingTodo = await fetch(`${base}/api/todos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "todo-does-not-exist", done: true }),
    });
    assert.equal(missingTodo.status, 404);

    const badSearch = await fetch(`${base}/api/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "   " }),
    });
    assert.equal(badSearch.status, 400);

    const notFound = await fetch(`${base}/api/unknown-route`);
    assert.equal(notFound.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("isSelfLoopUrl blocks loopback webhook/chat/root targets on same port only", () => {
  assert.equal(isSelfLoopUrl("http://localhost:5000", 5000), true);
  assert.equal(isSelfLoopUrl("http://localhost:5000/", 5000), true);
  assert.equal(isSelfLoopUrl("http://127.0.0.1:5000/api/webhook", 5000), true);
  assert.equal(isSelfLoopUrl("http://127.0.0.1:5000/api/webhook/", 5000), true);
  assert.equal(isSelfLoopUrl("http://[::1]:5000/api/chat", 5000), true);
  assert.equal(
    isSelfLoopUrl("http://localhost:5000/api/n8n/trigger", 5000),
    true,
  );

  assert.equal(isSelfLoopUrl("http://localhost:5001/api/webhook", 5000), false);
  assert.equal(isSelfLoopUrl("https://example.com/api/webhook", 5000), false);
  assert.equal(isSelfLoopUrl("http://localhost:5000/other", 5000), false);
  assert.equal(isSelfLoopUrl("not-a-url", 5000), false);
});

test("callOpenAICompat respects fastBestOrder, sends max_tokens: 128, and falls back on error/empty", async () => {
  const attempts = [];
  const mockServer = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          data: [
            { id: "unknown-large-model" },
            { id: "qwen3.5:4b" },
            { id: "lfm2.5-350m" },
            { id: "gemma-3-1b" },
          ],
        }),
      );
    }
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        attempts.push({ model: body.model, max_tokens: body.max_tokens });
        if (body.model === "lfm2.5-350m") {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "boom" }));
        }
        if (body.model === "gemma-3-1b") {
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(
            JSON.stringify({ choices: [{ message: { content: "" } }] }),
          );
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(
          JSON.stringify({
            choices: [{ message: { content: "ok from fallback" } }],
          }),
        );
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const { port } = mockServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const result = await callOpenAICompat(
      baseUrl,
      "llamacpp",
      "hello",
      ["Planner"],
      [],
      "",
      "Fast mode",
    );
    assert.deepEqual(result, {
      reply: "ok from fallback",
      provider: "llamacpp:qwen3.5:4b",
    });
    assert.deepEqual(attempts, [
      { model: "lfm2.5-350m", max_tokens: 128 },
      { model: "gemma-3-1b", max_tokens: 128 },
      { model: "qwen3.5:4b", max_tokens: 128 },
    ]);
  } finally {
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test("runDoctor reads LLAMACPP_HOST/LMSTUDIO_HOST/N8N_BASE_URL lazily", async () => {
  const prevLlama = process.env.LLAMACPP_HOST;
  const prevLms = process.env.LMSTUDIO_HOST;
  const prevN8n = process.env.N8N_BASE_URL;

  const mock = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
    }
    if (req.url === "/healthz") {
      res.writeHead(200);
      return res.end("ok");
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const { port } = mock.address();
  const url = `http://127.0.0.1:${port}`;

  try {
    process.env.LLAMACPP_HOST = url;
    process.env.LMSTUDIO_HOST = "http://127.0.0.1:1";
    process.env.N8N_BASE_URL = url;

    const report = await runDoctor({ autoHeal: false });
    const llamaCheck = report.checks.find((c) => c.name === "local:llamacpp");
    const n8nCheck = report.checks.find((c) => c.name === "integration:n8n");
    assert.equal(llamaCheck.ok, true);
    assert.ok(llamaCheck.detail.includes("mock-model"));
    assert.equal(n8nCheck.ok, true);
  } finally {
    await new Promise((resolve) => mock.close(resolve));
    if (prevLlama === undefined) delete process.env.LLAMACPP_HOST;
    else process.env.LLAMACPP_HOST = prevLlama;
    if (prevLms === undefined) delete process.env.LMSTUDIO_HOST;
    else process.env.LMSTUDIO_HOST = prevLms;
    if (prevN8n === undefined) delete process.env.N8N_BASE_URL;
    else process.env.N8N_BASE_URL = prevN8n;
  }
});

test("extractInteractionResult parses model_output text, id, and deduplicated url_citation annotations", () => {
  const result = extractInteractionResult({
    id: "int_abc123",
    steps: [
      { type: "thought", signature: "sig_1" },
      { type: "google_search_call", arguments: { queries: ["gemini api"] } },
      {
        type: "model_output",
        content: [
          {
            type: "text",
            text: "Hello ",
            annotations: [
              {
                type: "url_citation",
                url: "https://aistudio.google.com/docs",
                title: "AI Studio Docs",
              },
            ],
          },
          {
            type: "text",
            text: "world.",
            annotations: [
              {
                type: "url_citation",
                url: "https://aistudio.google.com/docs",
                title: "Duplicate Docs",
              },
              {
                type: "url_citation",
                url: "https://example.com/guide",
                title: "Example Guide",
              },
            ],
          },
        ],
      },
    ],
  });

  assert.deepEqual(result, {
    reply: "Hello world.",
    interactionId: "int_abc123",
    citations: [
      {
        title: "AI Studio Docs",
        url: "https://aistudio.google.com/docs",
        source: "Google Search",
      },
      {
        title: "Example Guide",
        url: "https://example.com/guide",
        source: "Google Search",
      },
    ],
  });

  assert.deepEqual(extractInteractionResult({ output_text: "fallback text" }), {
    reply: "fallback text",
    interactionId: null,
    citations: [],
  });
});

test("callGemini uses Interactions API with system_instruction, previous_interaction_id, google_search, and returns citations", async () => {
  const prevBase = process.env.GEMINI_API_BASE;
  const received = [];

  const mock = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({
        method: req.method,
        url: req.url,
        apiKey: req.headers["x-goog-api-key"],
        body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "int_turn_2",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "text",
                  text: "Grounded answer from Gemini.",
                  annotations: [
                    {
                      type: "url_citation",
                      url: "https://aistudio.google.com/docs/interactions-overview",
                      title: "Interactions API",
                    },
                  ],
                },
              ],
            },
          ],
        }),
      );
    });
  });

  await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const { port } = mock.address();
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${port}`;

  try {
    const res = await callGemini(
      "What changed?",
      ["Researcher"],
      [{ role: "user", text: "Earlier turn" }],
      "test-key-123",
      {
        skillContext: "Follow concise format.",
        previousInteractionId: "int_turn_1",
        googleSearch: true,
        preferredModel: "gemini-helium",
      },
    );

    assert.equal(received.length, 1);
    assert.equal(received[0].method, "POST");
    assert.equal(received[0].url, "/v1/interactions");
    assert.equal(received[0].apiKey, "test-key-123");
    assert.equal(received[0].body.model, "gemini-helium");
    assert.equal(received[0].body.previous_interaction_id, "int_turn_1");
    assert.equal(received[0].body.input, "What changed?");
    assert.deepEqual(received[0].body.tools, [{ type: "google_search" }]);
    assert.ok(
      received[0].body.system_instruction.includes("Follow concise format."),
    );

    assert.deepEqual(res, {
      reply: "Grounded answer from Gemini.",
      interactionId: "int_turn_2",
      provider: "gemini:gemini-helium",
      citations: [
        {
          title: "Interactions API",
          url: "https://aistudio.google.com/docs/interactions-overview",
          source: "Google Search",
        },
      ],
    });
  } finally {
    await new Promise((resolve) => mock.close(resolve));
    if (prevBase === undefined) delete process.env.GEMINI_API_BASE;
    else process.env.GEMINI_API_BASE = prevBase;
  }
});

test("POST /api/chat routes gemini-* models directly and returns interactionId and citations", async () => {
  const prevBase = process.env.GEMINI_API_BASE;
  const prevLlama = process.env.LLAMACPP_HOST;
  const prevLms = process.env.LMSTUDIO_HOST;

  const mockGemini = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "int_chat_99",
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "text",
                  text: `Echo:${body.model}:${body.previous_interaction_id || "none"}`,
                  annotations: [
                    {
                      type: "url_citation",
                      url: "https://example.com/source",
                      title: "Source",
                    },
                  ],
                },
              ],
            },
          ],
        }),
      );
    });
  });

  await new Promise((resolve) => mockGemini.listen(0, "127.0.0.1", resolve));
  const { port: geminiPort } = mockGemini.address();
  process.env.GEMINI_API_BASE = `http://127.0.0.1:${geminiPort}`;
  process.env.LLAMACPP_HOST = "http://127.0.0.1:1";
  process.env.LMSTUDIO_HOST = "http://127.0.0.1:1";

  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://localhost:${port}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-gemini-api-key": "test-override",
      },
      body: JSON.stringify({
        command: "compare options",
        model: "gemini-helium",
        previousInteractionId: "int_chat_98",
        googleSearch: true,
      }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.provider, "gemini:gemini-helium");
    assert.equal(json.interactionId, "int_chat_99");
    assert.equal(json.reply, "Echo:gemini-helium:int_chat_98");
    assert.equal(json.citations.length, 1);
    assert.equal(json.citations[0].url, "https://example.com/source");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockGemini.close(resolve));
    if (prevBase === undefined) delete process.env.GEMINI_API_BASE;
    else process.env.GEMINI_API_BASE = prevBase;
    if (prevLlama === undefined) delete process.env.LLAMACPP_HOST;
    else process.env.LLAMACPP_HOST = prevLlama;
    if (prevLms === undefined) delete process.env.LMSTUDIO_HOST;
    else process.env.LMSTUDIO_HOST = prevLms;
  }
});

test("GET /api/skills?refresh=1 returns only project skills and /api/todos completes full lifecycle", async () => {
  const prevHome = {
    HOME: process.env.HOME,
    USERPROFILE: process.env.USERPROFILE,
    NEXUS_PC_SKILLS: process.env.NEXUS_PC_SKILLS,
  };
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-home-"));
  const skillDir = path.join(home, ".gemini/config/plugins/demo/skills/demo-skill");
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, "SKILL.md"),
    "---\nname: demo-plugin-skill\n---\nDemo",
  );
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.NEXUS_PC_SKILLS = "off";

  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://localhost:${port}`;

  try {
    const skillsRes = await fetch(`${base}/api/skills?refresh=1`);
    assert.equal(skillsRes.status, 200);
    const skillsJson = await skillsRes.json();
    assert.equal(skillsJson.refreshed, true);
    assert.equal(skillsJson.count, skillsJson.skills.length);
    assert.ok(skillsJson.count > 0);
    assert.ok(skillsJson.skills.every((s) => s.source === "workspace"));

    const createRes = await fetch(`${base}/api/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "unit-test todo skill check" }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.todo.done, false);

    try {
      const doneRes = await fetch(`${base}/api/todos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: created.todo.id, done: true }),
      });
      assert.equal(doneRes.status, 200);
      const patched = await doneRes.json();
      assert.equal(patched.todo.done, true);
    } finally {
      const delRes = await fetch(
        `${base}/api/todos?id=${encodeURIComponent(created.todo.id)}`,
        { method: "DELETE" },
      );
      assert.equal(delRes.status, 200);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(prevHome)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("memory.mjs learns rules and daily notes, injects prompt context, and /api/memory CRUD works", async () => {
  const prevPath = process.env.NEXUS_MEMORY_PATH;
  const tempFile = path.join(
    os.tmpdir(),
    `nexus-memory-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
  );
  process.env.NEXUS_MEMORY_PATH = tempFile;

  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://localhost:${port}`;

  try {
    const ruleLearn = learnFromMessage("Always answer with short bullet points.");
    assert.equal(ruleLearn.rulesAdded.length, 1);

    const noteLearn = learnFromMessage("Remember that my workspace uses pnpm.");
    assert.equal(noteLearn.learningsAdded.length, 1);

    const promptCtx = buildMemoryPromptContext();
    assert.ok(promptCtx.includes("Permanent user rules"));
    assert.ok(promptCtx.includes("Always answer with short bullet points."));
    assert.ok(promptCtx.includes("my workspace uses pnpm."));

    const ruleCmd = handleSystemCommand("#rule Never delete production data");
    assert.ok(ruleCmd.reply.includes("[RULE SAVED]"));

    const memShow = handleSystemCommand("#memory");
    assert.ok(memShow.reply.includes("Never delete production data"));

    const addRes = await fetch(`${base}/api/memory`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "learning", text: "User prefers dark theme" }),
    });
    assert.equal(addRes.status, 201);
    const added = await addRes.json();

    const getRes = await fetch(`${base}/api/memory`);
    assert.equal(getRes.status, 200);
    const summary = await getRes.json();
    assert.ok(summary.rules.length >= 2);
    assert.ok(summary.recentLearnings.some((l) => l.text === "User prefers dark theme"));

    const delRes = await fetch(
      `${base}/api/memory?id=${encodeURIComponent(added.entry.id)}&type=learning`,
      { method: "DELETE" },
    );
    assert.equal(delRes.status, 200);
    const deleted = await delRes.json();
    assert.equal(deleted.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevPath === undefined) delete process.env.NEXUS_MEMORY_PATH;
    else process.env.NEXUS_MEMORY_PATH = prevPath;
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  }
});

test("saved tasks keep their skill instructions after the sari-hub rename", () => {
  const todos = [
    { title: "Apply #sari-hub #Planner", skills: ["sari-hub", "Planner"] },
    { title: "both", skills: ["ai-nexus-hub", "sari-hub"] },
    { title: "about #sari-hub" },
    null,
  ];
  assert.equal(migrateTodoSkills(todos), true);
  assert.deepEqual(todos, [
    {
      title: "Apply #ai-nexus-hub #Planner",
      skills: ["ai-nexus-hub", "Planner"],
    },
    { title: "both", skills: ["ai-nexus-hub"] },
    { title: "about #sari-hub" },
    null,
  ]);
  assert.match(
    buildSkillPromptContext(todos[0].skills),
    /\[SKILL: ai-nexus-hub\]/,
  );
  assert.equal(migrateTodoSkills(todos), false);
});

test("PC skills load only when NEXUS_PC_SKILLS is on, and project skills win", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-home-"));
  const add = (dir, name, description) => {
    const folder = path.join(home, dir, name);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${description}\n---\nPC body of ${name}`,
    );
  };
  add(".claude/skills", "pc-claude", ">-\n  two\n  lines\nlicense: MIT");
  add(".agents/skills", "pc-agents", "a");
  add(".gemini/config/skills", "pc-gemini", "g");
  add(".gemini/config/plugins/demo/skills", "pc-plugin", "p");
  add(".claude/skills", "ai-nexus-hub", "clash");

  const old = process.env.NEXUS_PC_SKILLS;
  t.mock.method(os, "homedir", () => home);
  t.after(() => {
    if (old === undefined) delete process.env.NEXUS_PC_SKILLS;
    else process.env.NEXUS_PC_SKILLS = old;
    t.mock.restoreAll();
    listSkills({ force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });

  delete process.env.NEXUS_PC_SKILLS;
  assert.ok(listSkills({ force: true }).every((s) => s.source === "workspace"));

  process.env.NEXUS_PC_SKILLS = "on";
  const skills = listSkills({ force: true });
  assert.deepEqual(
    skills.filter((s) => s.source === "pc").map((s) => s.name),
    ["pc-agents", "pc-claude", "pc-gemini", "pc-plugin"],
  );
  assert.equal(skills.find((s) => s.name === "pc-claude").description, "two lines");
  assert.equal(skills.find((s) => s.name === "ai-nexus-hub").source, "workspace");
  assert.match(buildSkillPromptContext(["pc-claude"]), /PC body of pc-claude/);
});
