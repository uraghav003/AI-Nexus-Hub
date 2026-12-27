import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

process.env.LLAMACPP_HOST = process.env.LLAMACPP_HOST || "http://127.0.0.1:1";
process.env.LMSTUDIO_HOST = process.env.LMSTUDIO_HOST || "http://127.0.0.1:1";

const { createAppServer, selectAgents } = await import("../server.mjs");

test("selectAgents assigns Planner and keyword specialists", () => {
  assert.deepEqual(selectAgents("hello"), ["Planner"]);
  assert.deepEqual(selectAgents("research build and review"), [
    "Planner",
    "Researcher",
    "DeepSearch",
    "Builder",
    "Reviewer",
  ]);
});

test("HTTP server handles health, query strings, validation, and chat", async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://localhost:${port}`;

  try {
    const health = await fetch(`${base}/api/health?check=1`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);

    const modelsRes = await fetch(`${base}/api/models`);
    assert.equal(modelsRes.status, 200);
    const modelsJson = await modelsRes.json();
    assert.ok(Array.isArray(modelsJson.local));

    const doctorRes = await fetch(`${base}/api/doctor`);
    assert.equal(doctorRes.status, 200);
    const doctorJson = await doctorRes.json();
    assert.equal(typeof doctorJson.status, "string");

    const badJson = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    assert.equal(badJson.status, 400);

    const emptyCmd = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "   " }),
    });
    assert.equal(emptyCmd.status, 400);

    const chat = await fetch(`${base}/api/chat?x=1`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "build a todo app" }),
    });
    assert.equal(chat.status, 200);
    const chatJson = await chat.json();
    assert.ok(chatJson.agents.includes("Builder"));
    assert.equal(typeof chatJson.reply, "string");

    const webhookBad = await fetch(`${base}/api/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "ping" }),
    });
    assert.equal(webhookBad.status, 400);

    const webhookOk = await fetch(`${base}/api/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "task.run", prompt: "review code" }),
    });
    assert.equal(webhookOk.status, 200);
    const webhookJson = await webhookOk.json();
    assert.equal(webhookJson.ok, true);
    assert.equal(webhookJson.event, "task.run");
    assert.ok(webhookJson.agents.includes("Reviewer"));

    const todoAdd = await fetch(`${base}/api/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "verify todo flow" }),
    });
    assert.equal(todoAdd.status, 201);
    const todoAdded = await todoAdd.json();
    assert.equal(todoAdded.todo.done, false);

    const todoPatch = await fetch(`${base}/api/todos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: todoAdded.todo.id, done: true }),
    });
    assert.equal(todoPatch.status, 200);
    const todoPatched = await todoPatch.json();
    assert.equal(todoPatched.todo.done, true);

    const todoDel = await fetch(
      `${base}/api/todos?id=${encodeURIComponent(todoAdded.todo.id)}`,
      { method: "DELETE" },
    );
    assert.equal(todoDel.status, 200);

    const maxPlugins = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "connect max plugins" }),
    });
    assert.equal(maxPlugins.status, 200);
    const maxJson = await maxPlugins.json();
    assert.equal(maxJson.provider, "system-router");
    assert.equal(maxJson.systemCommand, true);
    assert.ok(maxJson.reply.includes("[STATUS] Max plugins connected"));

    const listPlugins = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "plugins", skills: ["Planner", "Builder"] }),
    });
    assert.equal(listPlugins.status, 200);
    const listJson = await listPlugins.json();
    assert.equal(listJson.provider, "system-router");
    assert.ok(listJson.reply.includes("Active: Planner | Builder"));

    const clearPlugins = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "clear" }),
    });
    assert.equal(clearPlugins.status, 200);
    const clearJson = await clearPlugins.json();
    assert.equal(clearJson.provider, "system-router");
    assert.deepEqual(clearJson.agents, ["Planner"]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("MCP server handles initialize, ping, tools/list, and parse errors", async () => {
  const child = spawn(process.execPath, ["mcp-server.mjs"], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  const lines = [];
  child.stdout.on("data", (chunk) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (line.trim()) lines.push(JSON.parse(line));
    }
  });

  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) + "\n",
  );
  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }) + "\n",
  );
  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }) + "\n",
  );
  child.stdin.write("{invalid-json\n");
  child.stdin.end();

  await new Promise((resolve) => child.on("close", resolve));

  assert.equal(lines[0].id, 1);
  assert.equal(lines[0].result.serverInfo.name, "ai-nexus-hub");
  assert.equal(lines[1].id, 2);
  assert.deepEqual(lines[1].result, {});
  assert.equal(lines[2].id, 3);
  assert.equal(lines[2].result.tools.length, 4);
  assert.equal(lines[3].error.code, -32700);
});

test("signup page served, signup API validates, skills hide paths", async () => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://localhost:${server.address().port}`;
  try {
    const page = await fetch(`${base}/signup`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes("/api/signup"));
    const bad = await fetch(`${base}/api/signup`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "A", email: "bad", mobile: "1", workspace: "W" }),
    });
    assert.equal(bad.status, 400);
    const skills = await (await fetch(`${base}/api/skills`)).json();
    assert.ok(skills.count >= 3);
    assert.ok(skills.skills.every((s) => !("path" in s)));
    assert.ok(skills.skills.some((s) => s.id === "graphic-design"));
    const trav = await fetch(`${base}/api/n8n/trigger`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhookPath: "../api/workflows" }),
    });
    assert.equal(trav.status, 400);
  } finally { await new Promise((r) => server.close(r)); }
});
