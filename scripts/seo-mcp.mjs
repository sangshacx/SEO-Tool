import { onRequestPost as brief } from "../functions/api/v2/content/brief.js";
import { onRequestPost as clusters } from "../functions/api/v2/content/clusters.js";

const protocols = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MAX_LINE = 64 * 1024;
const annotations = { readOnlyHint: true, openWorldHint: false };
const objectSchema = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });
const keyword = { type: "string", minLength: 1, maxLength: 80 };
const intent = { type: "string", enum: ["informational", "commercial", "transactional", "navigational"] };
const tools = new Map([
  ["generate_content_brief", {
    description: "Draft a rule-based writing brief from one keyword. SERP and factual claims are unverified.",
    inputSchema: objectSchema({
      keyword,
      intent,
      template: { type: "string", enum: ["standard", "b2b", "editorial", "affiliate", "tool"] },
      target_language: { type: "string", pattern: "^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$" },
    }, ["keyword"]),
    handler: brief,
  }],
  ["cluster_keywords", {
    description: "Group up to 100 caller-supplied keywords using V3 content rules. Returns candidate clusters without SERP evidence.",
    inputSchema: objectSchema({
      keywords: { type: "array", minItems: 1, maxItems: 100, items: objectSchema({ keyword, intent }, ["keyword"]) },
    }, ["keywords"]),
    handler: clusters,
  }],
]);

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
function matches(value, schema) {
  if (schema.type === "object") {
    return isObject(value) && schema.required.every(key => Object.hasOwn(value, key)) &&
      Object.entries(value).every(([key, field]) =>
        Object.hasOwn(schema.properties, key) && matches(field, schema.properties[key]));
  }
  if (schema.type === "array") {
    return Array.isArray(value) && value.length >= schema.minItems && value.length <= schema.maxItems &&
      value.every(item => matches(item, schema.items));
  }
  return typeof value === "string" && (schema.minLength == null || value.trim().length >= schema.minLength) &&
    (schema.maxLength == null || value.length <= schema.maxLength) && (!schema.enum || schema.enum.includes(value)) &&
    (!schema.pattern || new RegExp(schema.pattern).test(value));
}

const result = (id, value) => ({ jsonrpc: "2.0", id, result: value });
const error = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const toolError = (id, message) => result(id, { isError: true, content: [{ type: "text", text: message }] });
let negotiatedVersion;
let ready = false;

async function respond(line) {
  if (line === null) return error(null, -32600, "Request exceeds 64 KiB.");
  let packet;
  try { packet = JSON.parse(line.toString("utf8")); }
  catch { return error(null, -32700, "Parse error."); }
  if (!isObject(packet) || packet.jsonrpc !== "2.0" || typeof packet.method !== "string") {
    return error(null, -32600, "Invalid request.");
  }
  const { id, method, params } = packet;
  if (!Object.hasOwn(packet, "id")) {
    if (method === "notifications/initialized" && negotiatedVersion) ready = true;
    return;
  }
  if (typeof id !== "string" && !Number.isSafeInteger(id)) return error(null, -32600, "Invalid request ID.");
  if (method === "initialize") {
    if (negotiatedVersion) return error(id, -32600, "Already initialized.");
    if (typeof params?.protocolVersion !== "string" || !isObject(params.capabilities) ||
        typeof params.clientInfo?.name !== "string" || typeof params.clientInfo?.version !== "string") {
      return error(id, -32602, "Provide a protocol version, capabilities and client information.");
    }
    negotiatedVersion = protocols.includes(params.protocolVersion) ? params.protocolVersion : protocols[0];
    return result(id, { protocolVersion: negotiatedVersion, capabilities: { tools: {} },
      serverInfo: { name: "seo-tool-local", version: "0.1.0" } });
  }
  if (method === "ping") return result(id, {});
  if (!ready) return error(id, -32002, "Initialize the server before calling tools.");
  if (method === "tools/list") {
    return result(id, { tools: [...tools].map(([name, { description, inputSchema }]) =>
      ({ name, description, inputSchema, annotations })) });
  }
  if (method !== "tools/call") return error(id, -32601, "Method not found.");
  const tool = tools.get(params?.name);
  if (!tool) return error(id, -32602, "Unknown tool.");
  if (!matches(params.arguments, tool.inputSchema)) return toolError(id, "Arguments do not match the tool input schema.");
  try {
    // A synthetic Request keeps the MCP and existing Pages input validation and data contract aligned.
    const request = new Request("https://seo-tool.invalid/local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params.arguments),
    });
    const response = await tool.handler({ request });
    const data = await response.json();
    if (!response.ok || !data.ok) return toolError(id, data.error?.message ?? "Tool rejected the input.");
    return result(id, { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  } catch {
    return toolError(id, "Tool could not process the input.");
  }
}

async function* lines(stream) {
  let fragments = [];
  let size = 0;
  for await (const chunk of stream) {
    for (let start = 0; start < chunk.length;) {
      const newline = chunk.indexOf(10, start);
      const end = newline === -1 ? chunk.length : newline;
      const length = end - start;
      if (size + length <= MAX_LINE) fragments.push(chunk.subarray(start, end));
      size = Math.min(MAX_LINE + 1, size + length);
      if (newline !== -1) {
        yield size <= MAX_LINE ? Buffer.concat(fragments, size) : null;
        fragments = [];
        size = 0;
      }
      start = end + 1;
    }
  }
}

for await (const line of lines(process.stdin)) {
  const reply = await respond(line);
  if (reply) {
    await new Promise((resolve, reject) => {
      process.stdout.write(JSON.stringify(reply) + "\n", err => err ? reject(err) : resolve());
    });
  }
}
