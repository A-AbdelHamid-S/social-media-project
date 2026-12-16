import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const cwd = path.dirname(fileURLToPath(import.meta.url));
const client = new Client({ name: "tiktok-mcp-live-test", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["server.mjs"],
  cwd,
  stderr: "pipe",
});

try {
  await client.connect(transport);
  const statusResult = await client.callTool({
    name: "tiktok_connection_status",
    arguments: {},
  });
  if (statusResult.isError) throw new Error(statusResult.content?.[0]?.text || "Connection test failed.");

  const profileResult = await client.callTool({
    name: "tiktok_get_profile",
    arguments: {},
  });
  if (profileResult.isError) throw new Error(profileResult.content?.[0]?.text || "Profile test failed.");

  const analyticsResult = await client.callTool({
    name: "tiktok_get_analytics_summary",
    arguments: { pages: 1 },
  });
  if (analyticsResult.isError) throw new Error(analyticsResult.content?.[0]?.text || "Video analytics test failed.");

  const status = statusResult.structuredContent?.data || {};
  const profile = profileResult.structuredContent?.data || {};
  const analytics = analyticsResult.structuredContent?.data || {};
  process.stdout.write(`${JSON.stringify({
    ok: status.ok === true,
    username: profile.username || status.username || null,
    displayName: profile.display_name || status.displayName || null,
    followers: profile.follower_count ?? null,
    following: profile.following_count ?? null,
    likes: profile.likes_count ?? null,
    videos: profile.video_count ?? null,
    recentVideoAnalytics: {
      sampledVideos: analytics.videoCount ?? null,
      totals: analytics.totals ?? null,
      averages: analytics.averages ?? null,
      engagementRateByViews: analytics.engagementRateByViews ?? null,
      hasMore: analytics.hasMore ?? null,
    },
    missingScopes: status.missingScopes || [],
    accessExpiresAt: status.accessExpiresAt || null,
    refreshExpiresAt: status.refreshExpiresAt || null,
  }, null, 2)}\n`);
} finally {
  await client.close();
}
