import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const outputDir = path.join(root, "meta-data");

async function loadDotEnv(filePath) {
  if (!existsSync(filePath)) return;

  const contents = await readFile(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

    const [rawKey, ...valueParts] = trimmed.split("=");
    const key = rawKey.trim();
    const value = valueParts.join("=").trim().replace(/^['"]|['"]$/g, "");

    if (key && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env first.`);
  }
  return value;
}

function optionalEnv(name, fallback) {
  return process.env[name] || fallback;
}

async function graphGet(pathname, params, token) {
  const graphVersion = optionalEnv("META_GRAPH_API_VERSION", "v23.0");
  const url = new URL(`https://graph.facebook.com/${graphVersion}/${pathname}`);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  url.searchParams.set("access_token", token);

  const response = await fetch(url);
  const data = await response.json();

  if (!response.ok) {
    const message = data?.error?.message || `Graph API request failed with HTTP ${response.status}`;
    const code = data?.error?.code ? ` code ${data.error.code}` : "";
    throw new Error(`${message}${code}`);
  }

  return data;
}

async function resolvePageToken(candidateToken, expectedPageId) {
  const accounts = await graphGet("me/accounts", {
    fields: "id,access_token",
    limit: 100,
  }, candidateToken);
  const page = accounts.data?.find((item) => String(item.id) === String(expectedPageId));
  if (!page?.access_token) {
    throw new Error(`The token cannot derive a Page access token for Page ${expectedPageId}.`);
  }
  return page.access_token;
}

async function tryGraphGet(label, pathname, params, token) {
  try {
    console.log(`Pulling ${label}...`);
    return { ok: true, data: await graphGet(pathname, params, token), error: null };
  } catch (error) {
    console.log(`Could not pull ${label}: ${error.message}`);
    return { ok: false, data: null, error: error.message };
  }
}

async function tryGraphGetAny(label, requests, token) {
  const errors = [];

  for (const request of requests) {
    const result = await tryGraphGet(`${label} via ${request.pathname}`, request.pathname, request.params, token);
    if (result.ok) {
      return { ...result, source: request.pathname };
    }
    errors.push(`${request.pathname}: ${result.error}`);
  }

  return { ok: false, data: null, error: errors.join(" | "), source: null };
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

async function saveJson(fileName, data) {
  await mkdir(outputDir, { recursive: true });
  const filePath = path.join(outputDir, fileName);
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return filePath;
}

function summarizeInsights(insights) {
  const rows = insights?.data ?? [];
  if (!rows.length) return ["No Page insight rows returned."];

  return rows.map((metric) => {
    const latest = metric.values?.at(-1);
    const value = latest?.value;
    const printableValue = typeof value === "object" ? JSON.stringify(value) : value;
    return `- ${metric.name}: ${printableValue ?? "N/A"}`;
  });
}

function summarizeAdInsights(insights) {
  const rows = insights?.data ?? [];
  if (!rows.length) return ["No ad insight rows returned."];

  return rows.map((row) => {
    const spend = row.spend ?? "0";
    const impressions = row.impressions ?? "0";
    const reach = row.reach ?? "0";
    const clicks = row.clicks ?? "0";
    return `- ${row.date_start} to ${row.date_stop}: spend ${spend}, reach ${reach}, impressions ${impressions}, clicks ${clicks}`;
  });
}

function summarizeContent(posts) {
  const rows = posts?.data ?? [];
  if (!rows.length) return ["No recent Page posts returned."];

  return rows.slice(0, 10).map((row) => {
    const created = row.created_time ?? "unknown date";
    const message = row.message ? row.message.replace(/\s+/g, " ").slice(0, 140) : "No text";
    return `- ${created}: ${message}`;
  });
}

async function writeSummary({ pageInfo, pageInsights, pagePosts, adAccountInfo, adInsights, files, errors }) {
  const lines = [
    "# Meta Data Pull",
    "",
    `- Generated: ${new Date().toISOString()}`,
    `- Page: ${pageInfo.name ?? "Unknown"} (${pageInfo.id ?? "unknown id"})`,
    "",
    "## Saved Files",
    "",
    ...files.map((file) => `- ${path.basename(file)}`),
    "",
    "## Page Info",
    "",
    `- Name: ${pageInfo.name ?? "N/A"}`,
    `- Category: ${pageInfo.category ?? "N/A"}`,
    `- Followers: ${pageInfo.followers_count ?? "N/A"}`,
    `- Fan count: ${pageInfo.fan_count ?? "N/A"}`,
    `- Link: ${pageInfo.link ?? "N/A"}`,
    "",
    "## Recent Page Insights",
    "",
    ...summarizeInsights(pageInsights),
    "",
    "## Recent Page Content",
    "",
    ...summarizeContent(pagePosts),
    "",
    "## Ad Account",
    "",
    `- Name: ${adAccountInfo?.name ?? "N/A"}`,
    `- Account status: ${adAccountInfo?.account_status ?? "N/A"}`,
    `- Currency: ${adAccountInfo?.currency ?? "N/A"}`,
    "",
    "## Recent Ad Insights",
    "",
    ...summarizeAdInsights(adInsights),
    "",
    "## Access Errors",
    "",
    ...(errors.length ? errors.map((error) => `- ${error}`) : ["No access errors."]),
    "",
    "## Next Analysis Questions",
    "",
    "- Which post formats are creating the strongest reach and shares?",
    "- Which topics create comments from Arabic-speaking developers?",
    "- Are followers growing from organic posts, reels, ads, or external shares?",
    "- What posting windows should we test next?",
    "",
  ];

  const filePath = path.join(outputDir, `${timestamp()}-meta-summary.md`);
  await writeFile(filePath, lines.join("\n"), "utf8");
  return filePath;
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const pageId = requiredEnv("META_PAGE_ID");
  const sourceToken = requiredEnv("META_PAGE_ACCESS_TOKEN");
  const pageToken = await resolvePageToken(sourceToken, pageId);
  const rawAdAccountId = process.env.META_AD_ACCOUNT_ID;
  const adAccountId = rawAdAccountId
    ? (rawAdAccountId.startsWith("act_") ? rawAdAccountId : `act_${rawAdAccountId}`)
    : undefined;
  const adToken = process.env.META_AD_ACCESS_TOKEN || sourceToken;

  const pageFields = [
    "id",
    "name",
    "category",
    "link",
  ].join(",");

  const pageMetricNames = [
    "page_total_media_view_unique",
    "page_post_engagements",
    "page_views_total",
  ];

  const files = [];
  const errors = [];
  const stamp = timestamp();

  const pageInfoResult = await tryGraphGet("Page info", pageId, { fields: pageFields }, pageToken);
  if (!pageInfoResult.ok) {
    throw new Error(`Could not access basic Page info: ${pageInfoResult.error}`);
  }

  const pageInfo = pageInfoResult.data;
  files.push(await saveJson(`${stamp}-page-info.json`, pageInfo));

  const contentFields = process.env.META_INCLUDE_ENGAGEMENT_FIELDS === "true"
    ? "id,message,created_time,permalink_url,shares,comments.summary(true),reactions.summary(true)"
    : "id,message,created_time,permalink_url";

  const contentParams = {
    fields: contentFields,
    limit: 25,
  };
  const pagePostsResult = await tryGraphGetAny("recent Page content", [
    { pathname: `${pageId}/posts`, params: contentParams },
    { pathname: `${pageId}/feed`, params: contentParams },
    { pathname: `${pageId}/published_posts`, params: contentParams },
  ], pageToken);
  const pagePosts = pagePostsResult.data;
  if (pagePostsResult.ok) {
    files.push(await saveJson(`${stamp}-page-posts.json`, pagePosts));
  } else {
    errors.push(`Recent Page content: ${pagePostsResult.error}`);
  }

  const pageInsights = { data: [] };
  for (const metric of pageMetricNames) {
    const pageInsightsResult = await tryGraphGet(`Page insight ${metric}`, `${pageId}/insights`, {
      metric,
      period: "day",
      date_preset: "last_28d",
    }, pageToken);
    if (pageInsightsResult.ok) {
      pageInsights.data.push(...(pageInsightsResult.data.data ?? []));
    } else {
      errors.push(`Page insight ${metric}: ${pageInsightsResult.error}`);
    }
  }
  if (pageInsights.data.length) {
    files.push(await saveJson(`${stamp}-page-insights.json`, pageInsights));
  }

  let adAccountInfo = null;
  let adInsights = null;

  if (adAccountId) {
    const adAccountInfoResult = await tryGraphGet("ad account info", adAccountId, {
      fields: "id,name,account_status,currency,timezone_name,amount_spent,balance",
    }, adToken);
    adAccountInfo = adAccountInfoResult.data;
    if (adAccountInfoResult.ok) {
      files.push(await saveJson(`${stamp}-ad-account-info.json`, adAccountInfo));
    } else {
      errors.push(`Ad account info: ${adAccountInfoResult.error}`);
    }

    const adInsightsResult = await tryGraphGet("ad insights", `${adAccountId}/insights`, {
      fields: "date_start,date_stop,spend,reach,impressions,clicks,cpc,cpm,ctr",
      date_preset: "last_30d",
      time_increment: 1,
    }, adToken);
    adInsights = adInsightsResult.data;
    if (adInsightsResult.ok) {
      files.push(await saveJson(`${stamp}-ad-insights.json`, adInsights));
    } else {
      errors.push(`Ad insights: ${adInsightsResult.error}`);
    }
  }

  const summaryPath = await writeSummary({
    pageInfo,
    pageInsights,
    pagePosts,
    adAccountInfo,
    adInsights,
    files,
    errors,
  });

  console.log(`Saved Meta summary to ${summaryPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
