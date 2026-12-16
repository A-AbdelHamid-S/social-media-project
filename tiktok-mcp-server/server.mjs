import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(SERVER_DIR, ".env");
const TOKEN_CACHE_PATH = path.join(SERVER_DIR, ".tokens.json");
const DEFAULT_API_BASE_URL = "https://open.tiktokapis.com/v2";
const REQUIRED_SCOPES = [
  "user.info.basic",
  "user.info.profile",
  "user.info.stats",
  "video.list",
];

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(ENV_PATH);

function required(name) {
  const value = process.env[name]?.trim();
  if (!value || value.startsWith("replace_with_")) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

function parseTime(value) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new Error(`Invalid ISO-8601 timestamp: ${value}`);
  return timestamp;
}

function readTokenCache() {
  if (!fs.existsSync(TOKEN_CACHE_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(TOKEN_CACHE_PATH, "utf8"));
  } catch {
    throw new Error(".tokens.json is invalid JSON. Remove it and restart to use .env again.");
  }
}

function initialTokens() {
  const cached = readTokenCache();
  return {
    accessToken: cached?.accessToken || required("TIKTOK_ACCESS_TOKEN"),
    refreshToken: cached?.refreshToken || required("TIKTOK_REFRESH_TOKEN"),
    accessExpiresAt: cached?.accessExpiresAt || process.env.TIKTOK_ACCESS_TOKEN_EXPIRES_AT || null,
    refreshExpiresAt: cached?.refreshExpiresAt || process.env.TIKTOK_REFRESH_TOKEN_EXPIRES_AT || null,
    openId: cached?.openId || process.env.TIKTOK_OPEN_ID || null,
    scope: cached?.scope || process.env.TIKTOK_SCOPES || "",
  };
}

let tokens;

function tokenState() {
  if (!tokens) tokens = initialTokens();
  return tokens;
}

function saveTokens(next) {
  tokens = next;
  const temporaryPath = `${TOKEN_CACHE_PATH}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temporaryPath, TOKEN_CACHE_PATH);
}

function apiBaseUrl() {
  return (process.env.TIKTOK_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

function configuredScopes() {
  return new Set((tokenState().scope || process.env.TIKTOK_SCOPES || "")
    .split(",")
    .map((scope) => scope.trim())
    .filter(Boolean));
}

function missingScopes() {
  const scopes = configuredScopes();
  return REQUIRED_SCOPES.filter((scope) => !scopes.has(scope));
}

async function refreshAccessToken() {
  const current = tokenState();
  const refreshExpiry = parseTime(current.refreshExpiresAt);
  if (refreshExpiry && refreshExpiry <= Date.now()) {
    throw new Error("TikTok refresh token has expired. Reauthorize the TikTok account and update .env.");
  }

  const body = new URLSearchParams({
    client_key: required("TIKTOK_CLIENT_KEY"),
    client_secret: required("TIKTOK_CLIENT_SECRET"),
    grant_type: "refresh_token",
    refresh_token: current.refreshToken,
  });
  const response = await fetch(`${apiBaseUrl()}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    throw new Error(payload.error_description || payload.message || payload.error || `TikTok token refresh failed with HTTP ${response.status}`);
  }

  const now = Date.now();
  const next = {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || current.refreshToken,
    accessExpiresAt: new Date(now + Number(payload.expires_in || 86400) * 1000).toISOString(),
    refreshExpiresAt: payload.refresh_expires_in
      ? new Date(now + Number(payload.refresh_expires_in) * 1000).toISOString()
      : current.refreshExpiresAt,
    openId: payload.open_id || current.openId,
    scope: payload.scope || current.scope,
  };
  saveTokens(next);
  return next.accessToken;
}

async function accessToken() {
  const current = tokenState();
  const expiresAt = parseTime(current.accessExpiresAt);
  if (expiresAt && expiresAt <= Date.now() + 5 * 60 * 1000) {
    return refreshAccessToken();
  }
  return current.accessToken;
}

function isUnauthorized(response, payload) {
  const code = String(payload?.error?.code || payload?.code || "").toLowerCase();
  return response.status === 401 || code.includes("access_token_invalid") || code.includes("token_invalid");
}

async function tiktokRequest(pathname, { method = "GET", fields, body, retry = true } = {}) {
  const url = new URL(`${apiBaseUrl()}/${pathname.replace(/^\/+/, "")}`);
  if (fields?.length) url.searchParams.set("fields", fields.join(","));
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();

  if (retry && isUnauthorized(response, payload)) {
    await refreshAccessToken();
    return tiktokRequest(pathname, { method, fields, body, retry: false });
  }
  const apiError = payload?.error;
  if (!response.ok || (apiError && apiError.code && apiError.code !== "ok")) {
    throw new Error(apiError?.message || apiError?.code || payload?.message || `TikTok API request failed with HTTP ${response.status}`);
  }
  return payload.data;
}

const PROFILE_FIELDS = [
  "open_id", "union_id", "avatar_url", "display_name", "username",
  "bio_description", "profile_deep_link", "is_verified", "follower_count",
  "following_count", "likes_count", "video_count",
];
const VIDEO_FIELDS = [
  "id", "create_time", "cover_image_url", "share_url", "video_description",
  "duration", "height", "width", "title", "embed_link", "like_count",
  "comment_count", "share_count", "view_count", "is_aigc",
];

async function getProfile() {
  const data = await tiktokRequest("user/info/", { fields: PROFILE_FIELDS });
  const user = data?.user || data;
  const expectedOpenId = tokenState().openId;
  if (expectedOpenId && user?.open_id && expectedOpenId !== user.open_id) {
    throw new Error("TikTok returned a different open_id than TIKTOK_OPEN_ID.");
  }
  return user;
}

async function listVideos(maxCount, cursor) {
  return tiktokRequest("video/list/", {
    method: "POST",
    fields: VIDEO_FIELDS,
    body: { max_count: maxCount, ...(cursor ? { cursor } : {}) },
  });
}

function result(data, summary) {
  return {
    content: [{ type: "text", text: summary }],
    structuredContent: { data },
  };
}

function createServer() {
  const server = new McpServer(
    { name: "tiktok-analytics", version: "1.0.0" },
    { maxToolInputElements: 100 },
  );
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

  server.registerTool("tiktok_connection_status", {
    title: "TikTok connection status",
    description: "Validate the configured TikTok OAuth connection without exposing credentials.",
    annotations: readOnly,
  }, async () => {
    const profile = await getProfile();
    const current = tokenState();
    return result({
      ok: true,
      username: profile?.username,
      displayName: profile?.display_name,
      openIdMatches: !current.openId || current.openId === profile?.open_id,
      grantedScopes: [...configuredScopes()],
      missingScopes: missingScopes(),
      accessExpiresAt: current.accessExpiresAt,
      refreshExpiresAt: current.refreshExpiresAt,
    }, "TikTok OAuth connection is healthy.");
  });

  server.registerTool("tiktok_get_profile", {
    title: "Get TikTok profile analytics",
    description: "Get the authorized TikTok profile and its available follower, following, likes, and video totals.",
    annotations: readOnly,
  }, async () => result(await getProfile(), "TikTok profile analytics returned."));

  server.registerTool("tiktok_list_videos", {
    title: "List TikTok videos",
    description: "List the authorized account's public videos and engagement counters using safe cursor pagination.",
    inputSchema: {
      maxCount: z.number().int().min(1).max(20).default(20),
      cursor: z.number().int().nonnegative().optional(),
    },
    annotations: readOnly,
  }, async ({ maxCount, cursor }) => {
    const data = await listVideos(maxCount, cursor);
    return result(data, `Returned ${data?.videos?.length || 0} TikTok videos.`);
  });

  server.registerTool("tiktok_get_video_details", {
    title: "Get TikTok video details",
    description: "Get current metadata and engagement counters for up to 20 videos owned by the authorized account.",
    inputSchema: {
      videoIds: z.array(z.string().regex(/^\d+$/)).min(1).max(20),
    },
    annotations: readOnly,
  }, async ({ videoIds }) => {
    const data = await tiktokRequest("video/query/", {
      method: "POST",
      fields: VIDEO_FIELDS,
      body: { filters: { video_ids: videoIds } },
    });
    return result(data, `Returned details for ${data?.videos?.length || 0} TikTok videos.`);
  });

  server.registerTool("tiktok_get_analytics_summary", {
    title: "Summarize TikTok video analytics",
    description: "Fetch recent public videos and calculate aggregate views, likes, comments, shares, and engagement rate.",
    inputSchema: {
      pages: z.number().int().min(1).max(10).default(1),
    },
    annotations: readOnly,
  }, async ({ pages }) => {
    const videos = [];
    let cursor;
    let hasMore = true;
    for (let page = 0; page < pages && hasMore; page += 1) {
      const data = await listVideos(20, cursor);
      videos.push(...(data?.videos || []));
      cursor = data?.cursor;
      hasMore = Boolean(data?.has_more);
    }
    const totals = videos.reduce((sum, video) => ({
      views: sum.views + Number(video.view_count || 0),
      likes: sum.likes + Number(video.like_count || 0),
      comments: sum.comments + Number(video.comment_count || 0),
      shares: sum.shares + Number(video.share_count || 0),
    }), { views: 0, likes: 0, comments: 0, shares: 0 });
    const engagements = totals.likes + totals.comments + totals.shares;
    const summary = {
      videoCount: videos.length,
      totals,
      averages: {
        views: videos.length ? totals.views / videos.length : 0,
        likes: videos.length ? totals.likes / videos.length : 0,
        comments: videos.length ? totals.comments / videos.length : 0,
        shares: videos.length ? totals.shares / videos.length : 0,
      },
      engagementRateByViews: totals.views ? engagements / totals.views : 0,
      nextCursor: cursor || null,
      hasMore,
      videos,
    };
    return result(summary, `Summarized ${videos.length} recent TikTok videos.`);
  });

  return server;
}

function validateConfig() {
  required("TIKTOK_CLIENT_KEY");
  required("TIKTOK_CLIENT_SECRET");
  tokenState();
  parseTime(tokenState().accessExpiresAt);
  parseTime(tokenState().refreshExpiresAt);
  const missing = missingScopes();
  if (missing.length) throw new Error(`TIKTOK_SCOPES is missing: ${missing.join(", ")}`);
  process.stdout.write("TikTok MCP configuration is complete. No network request was made.\n");
}

if (process.argv.includes("--check-config")) {
  validateConfig();
} else {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
