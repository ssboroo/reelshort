import { test } from "node:test";
import assert from "node:assert/strict";
import { allowed } from "../server/opentv.mjs";
import { OpenTV, pending, runnable } from "../src/opentv.ts";
const model = {
  id: "cinema",
  name: "Text video",
  providerId: "local-test",
  available: true,
  supportedModes: ["text-to-video"],
};
const plan = {
  title: "Бороо",
  scenes: [
    { prompt: "Rain", dialogue: "Сайн уу?", seconds: 5 },
    { prompt: "Day", dialogue: "Баяртай!", seconds: 5 },
  ],
};
const scope = { projectId: "proj-a", canvasId: "canvas-1" };
const revision = "1".repeat(64);
const nodes = plan.scenes.map((s, i) => ({
  id: "shot" + i,
  type: "video",
  data: {
    status: "idle",
    mode: "text-to-video",
    model: model.id,
    providerId: model.providerId,
    prompt: s.prompt,
    durationSec: 5,
    aspectRatio: "9:16",
  },
}));
const graph = {
  canvas: {
    id: scope.canvasId,
    projectId: scope.projectId,
    nodes,
    revision,
    edges: [],
  },
  idMap: { "rainy-1": "shot0", "rainy-2": "shot1" },
};
const project = {
  ...scope,
  ...plan,
  ...{
    model: model.id,
    providerId: model.providerId,
    ids: nodes.map((n) => n.id),
  },
};
test("bridge restricts tools and prevents unrestricted renders and arbitrary filenames", () => {
  const session = "test-conn";
  assert(allowed({ name: "init" }));
  for (const [name, args] of [
    ["import_asset", {}],
    ["run_workflow", { all: true }],
    ["batch_build_workflow", { replaceExisting: true }],
    ["create_project", { rootDir: "path" }],
    ["movie", { ...scope, path: "../other.mp4" }],
  ])
    assert(!allowed({ name, args, session }));
  assert(!allowed({ name: "list_models" }));
  assert(
    allowed({
      name: "movie",
      session,
      args: {
        ...scope,
        path: "assets/videos/rainy-" + crypto.randomUUID() + ".mp4",
      },
    }),
  );
});
test("only compatible, available text models can be selected", () => {
  assert(runnable(model));
  assert(!runnable({ ...model, available: false }));
  assert(!runnable({ ...model, supportedModes: ["image-to-video"] }));
});
test("fresh shots only, skip existing footage and never resubmit ambiguous jobs", () => {
  const view = { shots: nodes, revision };
  assert.deepEqual(pending(project, view), ["shot0", "shot1"]);
  const partial = structuredClone(view);
  partial.shots[0].data.outputAssets = [
    { kind: "video", relativePath: "a.mp4" },
  ];
  assert.deepEqual(pending(project, partial), ["shot1"]);
  for (const patch of [
    { modified: true },
    { revision: "" },
    { job: { status: "running" } },
    { shots: [] },
  ]) {
    assert.deepEqual(pending(project, { ...view, ...patch }), []);
  }
  assert.deepEqual(pending({ ...project, attempt: "old" }, view), []);
  assert.deepEqual(pending({ ...project, providerId: "elsewhere" }, view), []);
});
test("session handshake, project scope, explicit run and ordered subtitle timing", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/_rainy/opentv");
    assert.equal(options.headers["X-Rainy-Studio"], "1");
    const q = JSON.parse(options.body);
    calls.push(q);
    if (q.name === "init")
      return Response.json(
        { result: { serverInfo: { name: "opentv", version: "0.1.10" } } },
        { headers: { "Mcp-Session-Id": "studio-session" } },
      );
    assert.equal(q.session, "studio-session");
    if (q.name === "ready" || q.name === "close")
      return new Response(null, { status: 204 });
    if (q.name === "tools")
      return Response.json({
        result: {
          tools: [
            "create_project",
            "batch_build_workflow",
            "get_canvas",
            "list_models",
            "run_workflow",
            "list_jobs",
            "stitch_video",
            "open_preview",
          ].map((n) => ({ name: "opentv_" + n })),
        },
      });
    const data = {
      list_models: { models: [model] },
      create_project: {
        project: { id: scope.projectId },
        canvas: { id: scope.canvasId },
      },
      batch_build_workflow: graph,
      run_workflow: { ...graph, job: { status: "completed" } },
      stitch_video: {
        asset: { relativePath: "assets/videos/" + q.args.outputFilename },
      },
    }[q.name];
    return Response.json({ result: { structuredContent: data } });
  });
  const c = new OpenTV((mn) => mn);
  await c.connect();
  const [m] = await c.models();
  let p;
  const view = await c.create(plan, m, (v) => (p = v));
  assert.equal(calls.filter((c) => c.name === "run_workflow").length, 0);
  await c.render(p, view, "run1");
  assert.deepEqual(calls.at(-1).args, {
    ...scope,
    nodeIds: ["shot0", "shot1"],
    expectedRevision: revision,
    idempotencyKey: "run1",
    requiredProviderId: model.providerId,
    concurrency: 1,
    stopOnError: true,
  });
  const ready = structuredClone(view);
  ready.shots.forEach(
    (node, i) =>
      (node.data.outputAssets = [
        { kind: "video", relativePath: i + ".mp4", durationSec: i + 2 },
      ]),
  );
  await c.stitch(p, ready, true);
  const args = calls.at(-1).args;
  assert.deepEqual(args.clipPaths, ["0.mp4", "1.mp4"]);
  assert.deepEqual(args.subtitles, [
    { startSec: 0, endSec: 2, text: "Сайн уу?" },
    { startSec: 2, endSec: 5, text: "Баяртай!" },
  ]);
  await c.close();
});
