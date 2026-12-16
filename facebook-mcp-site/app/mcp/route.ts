import { and, desc, eq } from "drizzle-orm";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { getDb } from "../../db";
import { analyticsSnapshots } from "../../db/schema";
import {
  adAccountId,
  connectionConfig,
  graphGet,
  hasAdAccount,
  pageId,
} from "../../lib/meta-graph";

export const dynamic = "force-dynamic";

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date in YYYY-MM-DD format");

function requireUser(userId: string | null): string {
  if (!userId) throw new Error("Connect this private MCP through your signed-in OpenAI account first.");
  return userId;
}

function result(data: unknown, summary: string) {
  return {
    content: [{ type: "text" as const, text: summary }],
    structuredContent: { data },
  };
}

async function getPageOverview() {
  return graphGet<Record<string, unknown>>(pageId(), {
    fields: "id,name,category,link,followers_count,fan_count,talking_about_count",
  });
}

async function getPageInsights(metrics: string[], since: string, until: string, period: string) {
  return graphGet<unknown[]>(`${pageId()}/insights`, {
    metric: metrics.join(","), period, since, until,
  });
}

async function getContent(limit: number, contentType: "posts" | "videos", after?: string) {
  const fields = contentType === "posts"
    ? "id,message,story,created_time,permalink_url,status_type,shares,comments.limit(0).summary(true),reactions.limit(0).summary(true)"
    : "id,title,description,created_time,updated_time,permalink_url,length,views,post_id,status,picture";
  const safeLimit = contentType === "posts" ? Math.min(limit, 25) : limit;
  return graphGet<unknown[]>(`${pageId()}/${contentType}`, { fields, limit: safeLimit, after });
}

function createServer(userId: string | null, userEmail: string | null) {
  const server = new McpServer(
    { name: "facebook-page-analytics", version: "1.0.0" },
    { maxToolInputElements: 100 },
  );

  server.registerTool("meta_profile", {
    title: "Connected Meta analytics profile",
    description: "Identify the connected private analytics account and test the Page credential.",
    annotations: readOnly,
    _meta: { "openai/profile": true },
  }, async () => {
    requireUser(userId);
    const overview = await getPageOverview();
    return result({ user: { email: userEmail }, page: overview.data, config: connectionConfig() }, "Connected Meta Page profile returned.");
  });

  server.registerTool("meta_connection_status", {
    title: "Meta connection status",
    description: "Validate live Meta Page access and report whether Ads access is configured.",
    annotations: readOnly,
  }, async () => {
    requireUser(userId);
    const checkedAt = new Date().toISOString();
    try {
      const overview = await getPageOverview();
      return result({ ok: true, checkedAt, config: connectionConfig(), page: overview.data }, "Meta Page access is healthy.");
    } catch (error) {
      return result({ ok: false, checkedAt, config: connectionConfig(), error: error instanceof Error ? error.message : String(error) }, "Meta Page access needs attention.");
    }
  });

  server.registerTool("get_page_overview", {
    title: "Get Facebook Page overview",
    description: "Get the live Page identity and available follower, fan, and activity totals.",
    annotations: readOnly,
  }, async () => {
    requireUser(userId);
    const response = await getPageOverview();
    return result(response.data, "Live Facebook Page overview returned.");
  });

  server.registerTool("get_page_insights", {
    title: "Get Facebook Page insights",
    description: "Get live Page insight time series for a date range. Metric availability depends on Meta, the Page, API version, and granted permissions.",
    inputSchema: {
      metrics: z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1).max(20).default(["page_total_media_view_unique", "page_post_engagements", "page_views_total"]),
      since: dateString,
      until: dateString,
      period: z.enum(["day", "week", "days_28", "lifetime"]).default("day"),
    },
    annotations: readOnly,
  }, async ({ metrics, since, until, period }) => {
    requireUser(userId);
    const response = await getPageInsights(metrics, since, until, period);
    return result(response.data, `Returned ${response.data.length} Page insight series.`);
  });

  server.registerTool("list_page_content", {
    title: "List Facebook Page content",
    description: "List live Page posts or videos with engagement summaries and safe cursor pagination.",
    inputSchema: {
      contentType: z.enum(["posts", "videos"]).default("posts"),
      limit: z.number().int().min(1).max(100).default(25),
      after: z.string().max(1000).optional(),
    },
    annotations: readOnly,
  }, async ({ contentType, limit, after }) => {
    requireUser(userId);
    const response = await getContent(limit, contentType, after);
    return result({ rows: response.data, paging: response.paging }, `Returned ${response.data.length} ${contentType}.`);
  });

  server.registerTool("get_content_insights", {
    title: "Get Facebook post or video insights",
    description: "Get live insight metrics for one Page post or video ID.",
    inputSchema: {
      contentId: z.string().regex(/^[A-Za-z0-9_-]+$/).max(200),
      contentType: z.enum(["post", "video"]).default("post"),
      metrics: z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1).max(20).default(["post_clicks", "post_reactions_by_type_total", "post_activity_by_action_type", "post_video_views"]),
    },
    annotations: readOnly,
  }, async ({ contentId, contentType, metrics }) => {
    requireUser(userId);
    const edge = contentType === "video" ? "video_insights" : "insights";
    const response = await graphGet<unknown[]>(`${contentId}/${edge}`, { metric: metrics.join(",") });
    return result(response.data, `Returned ${response.data.length} content insight series.`);
  });

  server.registerTool("get_ad_insights", {
    title: "Get Meta ad account insights",
    description: "Get live read-only ad performance for the configured ad account and date range.",
    inputSchema: {
      since: dateString,
      until: dateString,
      level: z.enum(["account", "campaign", "adset", "ad"]).default("account"),
      timeIncrement: z.number().int().min(1).max(90).default(1),
      limit: z.number().int().min(1).max(200).default(100),
    },
    annotations: readOnly,
  }, async ({ since, until, level, timeIncrement, limit }) => {
    requireUser(userId);
    if (!hasAdAccount()) throw new Error("Ads access is not configured on this server.");
    const account = await graphGet<Record<string, unknown>>(adAccountId(), {
      fields: "id,name,account_status,currency,timezone_name,amount_spent,balance",
    }, "ads");
    const insights = await graphGet<unknown[]>(`${adAccountId()}/insights`, {
      fields: "account_id,account_name,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,date_start,date_stop,spend,reach,impressions,frequency,clicks,unique_clicks,cpc,cpm,ctr,actions,cost_per_action_type",
      time_range: JSON.stringify({ since, until }), time_increment: timeIncrement, level, limit,
    }, "ads");
    return result({ account: account.data, rows: insights.data, paging: insights.paging }, `Returned ${insights.data.length} ad insight rows.`);
  });

  server.registerTool("save_analytics_snapshot", {
    title: "Save Facebook analytics snapshot",
    description: "Capture the current Page overview, selected Page insights, recent posts, and optional ads into durable private history.",
    inputSchema: {
      since: dateString,
      until: dateString,
      includeAds: z.boolean().default(false),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async ({ since, until, includeAds }) => {
    const ownerUserId = requireUser(userId);
    const overview = await getPageOverview();
    const insights = await getPageInsights(["page_total_media_view_unique", "page_post_engagements", "page_views_total"], since, until, "day");
    const posts = await getContent(50, "posts");
    let ads: unknown = null;
    if (includeAds && hasAdAccount()) {
      ads = (await graphGet<unknown[]>(`${adAccountId()}/insights`, {
        fields: "date_start,date_stop,spend,reach,impressions,clicks,cpc,cpm,ctr,actions",
        time_range: JSON.stringify({ since, until }), time_increment: 1, level: "account", limit: 100,
      }, "ads")).data;
    }
    const payload = { overview: overview.data, insights: insights.data, posts: posts.data, ads };
    const [saved] = await getDb().insert(analyticsSnapshots).values({
      ownerUserId,
      kind: includeAds ? "page_and_ads" : "page",
      parametersJson: JSON.stringify({ since, until, includeAds }),
      payloadJson: JSON.stringify(payload),
    }).returning({ id: analyticsSnapshots.id, capturedAt: analyticsSnapshots.capturedAt });
    return result(saved, `Saved analytics snapshot ${saved.id}.`);
  });

  server.registerTool("list_analytics_snapshots", {
    title: "List saved analytics snapshots",
    description: "List private snapshot history without returning the full stored payload.",
    inputSchema: { limit: z.number().int().min(1).max(50).default(20) },
    annotations: readOnly,
  }, async ({ limit }) => {
    const ownerUserId = requireUser(userId);
    const rows = await getDb().select({
      id: analyticsSnapshots.id,
      kind: analyticsSnapshots.kind,
      capturedAt: analyticsSnapshots.capturedAt,
      parametersJson: analyticsSnapshots.parametersJson,
    }).from(analyticsSnapshots)
      .where(eq(analyticsSnapshots.ownerUserId, ownerUserId))
      .orderBy(desc(analyticsSnapshots.capturedAt), desc(analyticsSnapshots.id))
      .limit(limit);
    return result(rows.map((row) => ({ id: row.id, kind: row.kind, capturedAt: row.capturedAt, parameters: JSON.parse(row.parametersJson) })), `Returned ${rows.length} saved snapshots.`);
  });

  server.registerTool("get_analytics_snapshot", {
    title: "Get saved analytics snapshot",
    description: "Return one private snapshot by ID for historical comparison or analysis.",
    inputSchema: { snapshotId: z.number().int().positive() },
    annotations: readOnly,
  }, async ({ snapshotId }) => {
    const ownerUserId = requireUser(userId);
    const [row] = await getDb().select().from(analyticsSnapshots).where(and(
      eq(analyticsSnapshots.id, snapshotId),
      eq(analyticsSnapshots.ownerUserId, ownerUserId),
    )).limit(1);
    if (!row) throw new Error("Snapshot not found.");
    return result({ id: row.id, kind: row.kind, capturedAt: row.capturedAt, parameters: JSON.parse(row.parametersJson), payload: JSON.parse(row.payloadJson) }, `Returned analytics snapshot ${row.id}.`);
  });

  return server;
}

export async function POST(request: Request) {
  const userId = request.headers.get("oai-authenticated-user-id");
  const userEmail = request.headers.get("oai-authenticated-user-email");
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 1_048_576,
  });
  const server = createServer(userId, userEmail);
  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function GET() {
  return Response.json({ name: "facebook-page-analytics", transport: "streamable-http", status: "ready" });
}
