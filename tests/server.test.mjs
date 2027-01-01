import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import dns from "node:dns";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

process.env.LLAMACPP_HOST = process.env.LLAMACPP_HOST || "http://127.0.0.1:1";
process.env.LMSTUDIO_HOST = process.env.LMSTUDIO_HOST || "http://127.0.0.1:1";

const { createAppServer, isBlockedTarget, postToUserUrl, selectAgents } = await import("../server.mjs");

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

// fetch() cannot set Host or send malformed paths, so use a raw request.
function rawRequest(port, { path: reqPath = "/", method = "GET", headers = {}, body = "" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: reqPath, method, headers },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

async function withServer(env, run) {
  const prev = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const apply = (values) => {
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  apply(env);
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(server.address().port);
  } finally {
    apply(prev);
    await new Promise((resolve) => server.close(resolve));
  }
}

test("malformed request URL returns 400 and server stays up", async () => {
  await withServer({}, async (port) => {
    assert.equal((await rawRequest(port, { path: "//" })).status, 400);
    assert.equal((await rawRequest(port, { path: "/api/health" })).status, 200);
  });
});

test("cross-site and null origins are blocked, local and same-origin allowed", async () => {
  await withServer({ CORS_ORIGIN: "https://app.example" }, async (port) => {
    const get = (origin) => rawRequest(port, { path: "/api/memory", headers: { origin } });
    for (const origin of ["https://evil.example", "null"]) {
      const res = await get(origin);
      assert.equal(res.status, 403);
      assert.equal(res.headers["access-control-allow-origin"], undefined);
    }
    for (const origin of ["http://localhost:3000", "https://app.example"]) {
      const res = await get(origin);
      assert.equal(res.status, 200);
      assert.equal(res.headers["access-control-allow-origin"], origin);
    }
  });
});

test("API is local only, including through a loopback tunnel; signup and secret webhook stay open", async () => {
  const remote = { host: "demo.trycloudflare.com" };
  await withServer({ WEBHOOK_SECRET: "hook" }, async (port) => {
    const status = async (headers, p = "/api/todos", extra = {}) =>
      (await rawRequest(port, { path: p, headers, ...extra })).status;
    assert.equal(await status({}), 200);
    assert.equal(await status(remote), 403);
    assert.equal(await status({ "x-forwarded-for": "203.0.113.5" }), 403);
    const post = { method: "POST", body: "{}" };
    assert.equal(await status(remote, "/api/chat", post), 403);
    assert.equal(await status(remote, "/api/webhook", post), 403);
    assert.equal(await status({ ...remote, "x-webhook-secret": "hook" }, "/api/webhook", post), 400);
    assert.equal(await status(remote, "/api/signup", post), 400);
    assert.equal(await status(remote, "/signup"), 200);
  });
});

test("user-supplied URLs cannot reach internal addresses", async () => {
  for (const url of [
    "http://169.254.169.254/x",
    "http://127.0.0.1:9000/",
    "http://2130706433/",
    "http://localhost:9000/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://[::1]/",
    "http://[::ffff:10.0.0.1]/",
    "http://[fd00::1]/",
    "not a url",
  ]) {
    assert.equal(isBlockedTarget(url), true, url);
  }
  for (const url of [
    "https://example.com/hook",
    "https://8.8.8.8/",
    "https://[2606:4700::1111]/",
    "http://localhost:5678/webhook/x",
  ]) {
    assert.equal(isBlockedTarget(url), false, url);
  }
  // A public name that resolves to an internal address is caught at connect time.
  const lookup = mock.method(dns, "lookup", (host, options, cb) =>
    options.all
      ? cb(null, [{ address: "10.0.0.5", family: 4 }])
      : cb(null, "10.0.0.5", 4),
  );
  try {
    await assert.rejects(postToUserUrl("http://rebind.example/", {}, 2000), /blocked/);
  } finally {
    lookup.mock.restore();
  }

  const received = [];
  const hook = http.createServer((req, res) => {
    req.on("data", (c) => received.push(c.toString()));
    req.on("end", () => res.end());
  });
  await new Promise((resolve) => hook.listen(0, "127.0.0.1", resolve));
  const target = `127.0.0.1:${hook.address().port}`;
  try {
    await withServer({ PRIVATE_URL_ALLOWLIST: target }, async (port) => {
      assert.equal(await postToUserUrl(`http://${target}/`, { a: 1 }, 2000), 200);
      assert.deepEqual(received, ['{"a":1}']);
      const res = await rawRequest(port, {
        path: "/api/plugins",
        method: "POST",
        body: JSON.stringify({ name: "x", url: "http://169.254.169.254/" }),
      });
      assert.equal(res.status, 400);
    });
  } finally {
    await new Promise((resolve) => hook.close(resolve));
  }
});

test("server reads signup URL from .env and renames the hub skill in saved tasks; doctor sets corrupt data aside and accepts cloud-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-app-"));
  const hook = http.createServer((req, res) => req.resume().on("end", () => res.end()));
  await new Promise((resolve) => hook.listen(0, "127.0.0.1", resolve));
  for (const f of ["server.mjs", "mcp-server.mjs", "doctor.mjs", "skills.mjs", "memory.mjs", "NexusAIAgent.html", "package.json"]) {
    fs.copyFileSync(new URL(`../${f}`, import.meta.url), path.join(dir, f));
  }
  fs.writeFileSync(path.join(dir, ".env"), `SIGNUP_WEBHOOK_URL=http://127.0.0.1:${hook.address().port}/\n`);
  fs.writeFileSync(path.join(dir, "memory.json"), "{broken");
  fs.writeFileSync(
    path.join(dir, "todos.json"),
    JSON.stringify([{ id: "t1", title: "old", skills: ["sari-hub", "ui-designer"] }]),
  );
  const env = { ...process.env, PORT: "0", GEMINI_API_KEY: "dummy" };
  delete env.SIGNUP_WEBHOOK_URL;
  delete env.NEXUS_MEMORY_PATH;
  const child = spawn(process.execPath, ["server.mjs"], { cwd: dir, env });
  try {
    const port = await new Promise((resolve, reject) => {
      child.on("exit", () => reject(new Error("server exited")));
      child.stdout.on("data", (c) => {
        const m = String(c).match(/localhost:(\d+)/);
        if (m) resolve(Number(m[1]));
      });
    });
    const signup = await rawRequest(port, {
      path: "/api/signup",
      method: "POST",
      body: JSON.stringify({ name: "T", email: "t@example.com", mobile: "+911234567890", workspace: "W", consent: true }),
    });
    assert.equal(signup.status, 202);
    const { todos } = JSON.parse((await rawRequest(port, { path: "/api/todos" })).text);
    assert.deepEqual(todos[0].skills, ["ai-nexus-hub", "ui-designer"]);
    const report = JSON.parse(
      (await rawRequest(port, { path: "/api/doctor/run", method: "POST" })).text,
    );
    assert.equal(report.status, "healthy");
    const backup = fs.readdirSync(dir).find((f) => f.startsWith("memory.json.corrupt-"));
    assert.equal(fs.readFileSync(path.join(dir, backup), "utf8"), "{broken");
  } finally {
    const exited = new Promise((resolve) => child.once("close", resolve));
    child.kill();
    await exited;
    await new Promise((resolve) => hook.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("token limit follows Fast Mode and OpenAI fallback receives memory and skills", async () => {
  const seen = [];
  const model = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/models")) return res.end('{"data":[{"id":"m"}]}');
      seen.push(JSON.parse(body).max_tokens);
      res.end('{"choices":[{"message":{"content":"ok"}}]}');
    });
  });
  await new Promise((resolve) => model.listen(0, "127.0.0.1", resolve));
  const realFetch = globalThis.fetch;
  let openAiBody;
  globalThis.fetch = (url, opts) => {
    if (String(url).startsWith("https://api.openai.com/")) {
      openAiBody = JSON.parse(opts.body);
      return Promise.resolve(Response.json({ choices: [{ message: { content: "ok" } }] }));
    }
    return realFetch(url, opts);
  };
  const chat = (port, extra) =>
    rawRequest(port, { path: "/api/chat", method: "POST", body: JSON.stringify({ command: "hello", ...extra }) });
  // Backend URLs are read at import, so load a fresh module instance.
  const prevHost = process.env.LLAMACPP_HOST;
  process.env.LLAMACPP_HOST = `http://127.0.0.1:${model.address().port}`;
  const fresh = await import("../server.mjs?local-model");
  process.env.LLAMACPP_HOST = prevHost;
  const server = fresh.createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await chat(server.address().port, {});
    await chat(server.address().port, { fastMode: false });
    assert.deepEqual(seen, [128, 1024]);
    await withServer({ OPENAI_API_KEY: "dummy", GEMINI_API_KEY: undefined }, async (port) => {
      await chat(port, { skills: ["graphic-design"] });
      assert.match(openAiBody.messages[0].content, /\[SKILL: /);
    });
  } finally {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => model.close(resolve));
  }
});

test("a failed Gemini call falls back to the local model and gives the real reason", async () => {
  let localUp = true;
  const local = http.createServer((req, res) => {
    req.resume().on("end", () => {
      if (!localUp) return res.writeHead(500).end();
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          req.url.includes("models")
            ? { data: [{ id: "tiny" }] }
            : { choices: [{ message: { content: "local answer" } }] },
        ),
      );
    });
  });
  const gemini = http.createServer((req, res) => {
    req.resume().on("end", () => {
      res.writeHead(400).end('{"error":{"message":"API key not valid: SECRET-KEY"}}');
    });
  });
  for (const s of [local, gemini]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const env = {
    ...process.env,
    PORT: "0",
    LLAMACPP_HOST: `http://127.0.0.1:${local.address().port}`,
    LMSTUDIO_HOST: "http://127.0.0.1:1",
    GEMINI_API_BASE: `http://127.0.0.1:${gemini.address().port}`,
    GEMINI_API_KEY: "SECRET-KEY",
    OPENAI_API_KEY: "",
  };
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: path.join(import.meta.dirname, ".."),
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  let port;
  const chat = async () => {
    const res = await rawRequest(port, {
      path: "/api/chat",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "hi", model: "gemini-helium" }),
    });
    assert.doesNotMatch(res.text, /SECRET-KEY/);
    return JSON.parse(res.text);
  };
  try {
    port = await new Promise((resolve, reject) => {
      child.on("exit", () => reject(new Error("server exited")));
      child.stdout.on("data", (c) => {
        const m = String(c).match(/localhost:(\d+)/);
        if (m) resolve(Number(m[1]));
      });
    });
    const answered = await chat();
    assert.equal(answered.reply, "local answer");
    assert.match(answered.provider, /^llamacpp:/);
    assert.deepEqual(answered.warnings, ["Gemini rejected the API key (400)"]);
    localUp = false;
    const failed = await chat();
    assert.equal(failed.provider, "local-fallback");
    assert.match(failed.reply, /^No AI model answered\. Gemini rejected the API key/);
  } finally {
    child.kill();
    local.close();
    gemini.close();
  }
});
