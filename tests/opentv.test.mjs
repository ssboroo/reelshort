import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "../scripts/opentv.mjs";
const plan = {
  title: "Тест",
  scenes: [
    { prompt: "A red car", seconds: 5 },
    { prompt: "The road", seconds: 8 },
  ],
};
test("OpenTV uses returned scope and only renders on request", async () => {
  const calls = [];
  const call = async (name, args) => {
    calls.push([name, args]);
    return { project: { id: "project" }, canvas: { id: "canvas" } };
  };
  const result = await build(plan, call);
  assert.equal(result.scenes, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].canvasId, "canvas");
  assert.equal(calls[1][1].nodes[1].durationSec, 8);
  assert.equal(calls[1][1].nodes[1].aspectRatio, "9:16");
  await build(plan, call, true);
  assert.equal(calls.at(-1)[0], "opentv_run_workflow");
  assert.equal(calls.at(-1)[1].all, true);
  await assert.rejects(
    build({ ...plan, scenes: [{ seconds: 500, prompt: "foo" }] }, call),
  );
  assert.equal(calls.length, 5);
});
