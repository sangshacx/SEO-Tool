import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import test from "node:test";
import { fileURLToPath } from "node:url";

const server = fileURLToPath(new URL("../scripts/seo-mcp.mjs", import.meta.url));
const guard = new URL("./no-network-preload.mjs", import.meta.url).href;

const request = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });
const handshake = [
  request(1, "initialize", {
    protocolVersion: "client-unknown-version",
    capabilities: {},
    clientInfo: { name: "offline-test", version: "1" },
  }),
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
const call = (id, name, args) => request(id, "tools/call", { name, arguments: args });

function run(messages) {
  const input = messages.map(message => typeof message === "string" ? message : JSON.stringify(message)).join("\n") + "\n";
  const child = spawnSync(process.execPath, ["--import", guard, server], {
    cwd: tmpdir(), input, encoding: "utf8", timeout: 8000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, "");
  return child.stdout.trim().split("\n").map(line => JSON.parse(line));
}

test("local MCP completes its stdio handshake and discovers only input-only tools", () => {
  const [initialized, list, pong] = run([...handshake, request(2, "tools/list"), request(3, "ping")]);
  assert.equal(initialized.id, 1);
  assert.equal(initialized.result.protocolVersion, "2025-11-25");
  assert.deepEqual(initialized.result.capabilities, { tools: {} });
  assert.deepEqual(list.result.tools.map(tool => tool.name), ["generate_content_brief", "cluster_keywords"]);
  for (const tool of list.result.tools) {
    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.annotations.readOnlyHint, true);
  }
  assert.deepEqual(pong, { jsonrpc: "2.0", id: 3, result: {} });
});

test("local MCP calls the existing V3 brief and clustering paths with no provider fetch", () => {
  const [, brief, clusters] = run([
    ...handshake,
    call(2, "generate_content_brief", { keyword: "防水卷材", template: "b2b", target_language: "zh-CN" }),
    call(3, "cluster_keywords", { keywords: [{ keyword: "roof systems" }, { keyword: "roof systems" }, { keyword: "green roof systems" }] }),
  ]);
  const content = brief.result.structuredContent;
  assert.equal(content.ok, true);
  assert.equal(content.data.draft_language, "zh-CN");
  assert.equal(content.data.evidence_status, "unverified");
  assert.equal(content.meta.actual_cost_usd, 0);
  assert.deepEqual(JSON.parse(brief.result.content[0].text), content);
  assert.equal(clusters.result.structuredContent.meta.input_count, 2);
  assert.equal(clusters.result.structuredContent.meta.actual_cost_usd, 0);
});

test("local MCP rejects malformed, oversized, pre-init or out-of-scope calls and keeps framing", () => {
  const responses = run([
    "{invalid json",
    request(0, "tools/list"),
    ...handshake,
    call(2, "get_gsc_performance", { property: "other.example" }),
    call(3, "generate_content_brief", { keyword: "roof", allow_live_request: true }),
    call(4, "generate_content_brief", { keyword: "", template: "invalid" }),
    " ".repeat(64 * 1024 + 1),
    request(5, "ping"),
  ]);
  assert.equal(responses.length, 8);
  assert.equal(responses[0].error.code, -32700);
  assert.equal(responses[1].error.code, -32002);
  assert.equal(responses[3].error.code, -32602);
  assert.equal(responses[4].result.isError, true);
  assert.equal(responses[5].result.isError, true);
  assert.equal(responses[6].error.code, -32600);
  assert.deepEqual(responses[7].result, {});
});
