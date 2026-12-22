// Dev / preview only. Never install this bridge on the public web server.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { randomUUID } from "node:crypto";
const id = /^[A-Za-z0-9_-]{1,120}$/;
const file = /^assets\/videos\/rainy-[a-f0-9-]{36}\.mp4$/;
const names = new Set([
  "list_models",
  "create_project",
  "batch_build_workflow",
  "get_canvas",
  "open_preview",
  "run_workflow",
  "list_jobs",
  "cancel_job",
  "stitch_video",
]);
export function allowed({ name, args = {}, session = "" }) {
  if (name === "init") return !session;
  if (!id.test(session)) return false;
  if (["ready", "close", "tools"].includes(name)) return true;
  if (name === "movie") return id.test(args.projectId) && file.test(args.path);
  if (
    !names.has(name) ||
    !args ||
    ["all", "rootDir", "audioPaths", "replaceExisting"].some((k) => k in args)
  )
    return false;
  if (name === "run_workflow")
    return !!(
      Array.isArray(args.nodeIds) &&
      args.nodeIds.length &&
      args.nodeIds.length <= 30 &&
      args.expectedRevision &&
      args.idempotencyKey
    );
  return true;
}
function send(target, method, headers = {}, data, signal) {
  return new Promise((ok, no) => {
    const req = request(target, { method, headers, agent: false, signal }, ok);
    req.once("error", no);
    req.end(data);
  });
}
async function runtime() {
  const path =
    process.env.OPENTV_RUNTIME_PATH ||
    join(process.env.OPENTV_HOME || join(homedir(), ".opentv"), "runtime.json");
  const b = JSON.parse(await readFile(path, "utf8"));
  if (
    b.host !== "127.0.0.1" ||
    !Number.isInteger(b.port) ||
    b.port < 1 ||
    b.port > 65535 ||
    b.origin !== "http://127.0.0.1:" + b.port ||
    b.mcpUrl !== b.origin + "/mcp"
  )
    throw Error();
  if (b.managedBy === "server") {
    delete b.mcpToken;
    delete b.apiToken;
  } else if (b.managedBy !== "desktop-sidecar" || !b.instance || !b.mcpToken)
    throw Error();
  const health = await send(
    b.origin + "/api/health?media=0",
    "HEAD",
    {},
    undefined,
    AbortSignal.timeout(2500),
  );
  health.resume();
  if (
    health.statusCode !== 200 ||
    health.headers["x-opentv-instance"] !== b.instance
  )
    throw Error();
  return b;
}
export async function bridge(req, res) {
  const fail = (code) => {
    res.statusCode = code;
    res.end("OpenTV " + code);
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const origin = "http://" + req.headers.host;
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(origin) ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress,
    ) ||
    req.method !== "POST" ||
    req.headers.origin !== origin ||
    req.headers["content-type"] !== "application/json" ||
    req.headers["x-rainy-studio"] !== "1"
  )
    return fail(403);
  try {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 524288) return fail(413);
      chunks.push(chunk);
    }
    const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!allowed(input)) return fail(400);
    const { name, args = {}, session } = input;
    const b = await runtime().catch(() => null);
    if (!b || b.origin === origin) return fail(503);
    const control = new AbortController();
    res.once("close", () => {
      if (!res.writableEnded) control.abort();
    });
    const signal = AbortSignal.any([
      control.signal,
      AbortSignal.timeout(3600000),
    ]);
    if (name === "movie") {
      const resp = await send(
        b.origin +
          "/api/projects/" +
          args.projectId +
          "/assets/file?path=" +
          encodeURIComponent(args.path),
        "GET",
        b.apiToken ? { "X-OpenTV-Token": b.apiToken } : {},
        undefined,
        signal,
      );
      if (
        resp.statusCode !== 200 ||
        !resp.headers["content-type"]?.startsWith("video/mp4")
      ) {
        resp.resume();
        return fail(404);
      }
      res.setHeader("Content-Type", "video/mp4");
      resp.on("error", () => res.destroy());
      resp.pipe(res);
      return;
    }
    const data = { jsonrpc: "2.0", id: randomUUID() };
    if (name === "init")
      Object.assign(data, {
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "rainy-reel-movie", version: "2.1.0" },
        },
      });
    else if (name === "ready") {
      delete data.id;
      data.method = "notifications/initialized";
    } else if (name === "tools") data.method = "tools/list";
    else
      Object.assign(data, {
        method: "tools/call",
        params: { name: "opentv_" + name, arguments: args },
      });
    const response = await send(
      b.mcpUrl,
      name === "close" ? "DELETE" : "POST",
      {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(session ? { "Mcp-Session-Id": session } : {}),
        ...(b.mcpToken ? { Authorization: "Bearer " + b.mcpToken } : {}),
      },
      name === "close" ? undefined : JSON.stringify(data),
      signal,
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      response.resume();
      return fail(response.statusCode >= 400 ? response.statusCode : 502);
    }
    const sid = response.headers["mcp-session-id"];
    if (sid && id.test(sid)) res.setHeader("Mcp-Session-Id", sid);
    res.statusCode = response.statusCode;
    res.setHeader("Content-Type", "application/json");
    let len = 0;
    for await (const part of response) {
      len += part.length;
      if (len > 16 * 1024 * 1024) return res.destroy();
      res.write(part);
    }
    res.end();
  } catch {
    if (!res.headersSent) fail(502);
    else res.destroy();
  }
}
