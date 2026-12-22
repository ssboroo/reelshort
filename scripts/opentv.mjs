import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function build(plan, call, run = false) {
  if (
    !plan?.title?.trim() ||
    !Array.isArray(plan.scenes) ||
    !plan.scenes.length ||
    plan.scenes.length > 30
  )
    throw Error("Invalid Rainy Reel plan");
  const nodes = plan.scenes.map((s, i) => {
    if (
      !s.prompt?.trim() ||
      typeof s.prompt !== "string" ||
      s.prompt.length > 3500 ||
      !Number.isInteger(s.seconds) ||
      s.seconds < 1 ||
      s.seconds > 60
    )
      throw Error("Invalid scene " + (i + 1));
    return {
      key: "scene-" + i,
      type: "video",
      label: "Scene " + (i + 1),
      aspectRatio: "9:16",
      durationSec: s.seconds,
      prompt: s.prompt,
      position: { x: (i % 4) * 410, y: Math.floor(i / 4) * 520 },
    };
  });
  const created = await call("opentv_create_project", {
    name: plan.title,
    kind: "short-drama",
    aspectRatio: "9:16",
    tags: ["Rainy Reel Movie"],
  });
  const scope = {
    projectId: created.project?.id,
    canvasId: created.canvas?.id,
  };
  if (!scope.projectId || !scope.canvasId)
    throw Error("OpenTV returned no project/canvas ID");
  await call("opentv_batch_build_workflow", { ...scope, nodes });
  if (run)
    await call("opentv_run_workflow", {
      ...scope,
      all: true,
      stopOnError: true,
      concurrency: 1,
    });
  return { ...scope, preview: created.studioUrl, scenes: nodes.length };
}
async function main() {
  const [file, root, flag] = process.argv.slice(2);
  if (!file || !root || (flag && flag !== "--render"))
    throw Error("npm run opentv -- rainy.json /path/to/opentv [--render]");
  const plan = JSON.parse(await readFile(file, "utf8"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--experimental-strip-types", resolve(root, "mcp/index.ts")],
    cwd: resolve(root),
  });
  const client = new Client({ name: "rainy-reel-movie", version: "2.0.0" });
  try {
    await client.connect(transport);
    const result = await build(
      plan,
      async (name, args) => {
        const reply = await client.callTool(
          { name, arguments: args },
          undefined,
          { timeout: 1200000 },
        );
        if (reply.isError)
          throw Error(reply.content[0]?.text || name + " failed");
        return reply.structuredContent ?? JSON.parse(reply.content[0].text);
      },
      flag === "--render",
    );
    console.log(result);
  } finally {
    await client.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
