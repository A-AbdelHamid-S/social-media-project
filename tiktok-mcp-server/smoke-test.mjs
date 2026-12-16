import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const cwd = path.dirname(fileURLToPath(import.meta.url));
const client = new Client({ name: "tiktok-mcp-smoke-test", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["server.mjs"],
  cwd,
  stderr: "pipe",
});

try {
  await client.connect(transport);
  const response = await client.listTools();
  const actual = response.tools.map((tool) => tool.name).sort();
  const expected = [
    "tiktok_connection_status",
    "tiktok_get_analytics_summary",
    "tiktok_get_profile",
    "tiktok_get_video_details",
    "tiktok_list_videos",
  ].sort();
  assert.deepEqual(actual, expected);
  process.stdout.write(`TikTok MCP initialized and advertised ${actual.length} read-only tools.\n`);
} finally {
  await client.close();
}
