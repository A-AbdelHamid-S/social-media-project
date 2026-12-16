import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

async function loadEnv() {
  const contents = await readFile(path.join(root, ".env"), "utf8");
  return Object.fromEntries(contents.split(/\r?\n/).flatMap((line) => {
    const value = line.trim();
    if (!value || value.startsWith("#") || !value.includes("=")) return [];
    const index = value.indexOf("=");
    return [[value.slice(0, index).trim(), value.slice(index + 1).trim().replace(/^['"]|['"]$/g, "")]];
  }));
}

async function main() {
  const config = await loadEnv();
  const token = config.META_PAGE_ACCESS_TOKEN;
  const version = config.META_GRAPH_API_VERSION || "v23.0";
  const pageId = config.META_PAGE_ID;
  if (!token || !pageId) throw new Error("Missing META_PAGE_ACCESS_TOKEN or META_PAGE_ID.");

  async function query(pathname, fields = "id,name,access_token,tasks", accessToken = token, params = {}) {
    const url = new URL(`https://graph.facebook.com/${version}/${pathname}`);
    if (fields) url.searchParams.set("fields", fields);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    const body = await response.json();
    return {
      status: response.status,
      error: body.error ? { code: body.error.code, message: body.error.message } : null,
      rows: (body.data || [body]).map((row) => ({
        id: row.id,
        name: row.name,
        hasPageToken: Boolean(row.access_token),
        tasks: row.tasks || [],
      })),
    };
  }

  const accountsUrl = new URL(`https://graph.facebook.com/${version}/me/accounts`);
  accountsUrl.searchParams.set("fields", "id,name,access_token,tasks");
  const accountsResponse = await fetch(accountsUrl, { headers: { Authorization: `Bearer ${token}` } });
  const accountsBody = await accountsResponse.json();
  const page = accountsBody.data?.find((item) => String(item.id) === String(pageId));
  if (!page?.access_token) throw new Error("Meta did not return a Page access token for the assigned Page.");
  const pageToken = page.access_token;

  const pageChecks = {
    overview: await query(pageId, "id,name,category,link,followers_count,fan_count,talking_about_count", pageToken),
    posts: await query(`${pageId}/posts`, "id,message,created_time,permalink_url", pageToken, { limit: 2 }),
    videos: await query(`${pageId}/videos`, "id,title,description,created_time,permalink_url,views", pageToken, { limit: 2 }),
    mediaViews: await query(`${pageId}/insights`, null, pageToken, { metric: "page_total_media_view_unique", period: "day", date_preset: "last_28d" }),
    postEngagements: await query(`${pageId}/insights`, null, pageToken, { metric: "page_post_engagements", period: "day", date_preset: "last_28d" }),
    pageViews: await query(`${pageId}/insights`, null, pageToken, { metric: "page_views_total", period: "day", date_preset: "last_28d" }),
  };

  const adId = config.META_AD_ACCOUNT_ID
    ? (config.META_AD_ACCOUNT_ID.startsWith("act_") ? config.META_AD_ACCOUNT_ID : `act_${config.META_AD_ACCOUNT_ID}`)
    : null;
  const ads = adId ? {
    account: await query(adId, "id,name,account_status,currency,timezone_name", token),
    insights: await query(`${adId}/insights`, "date_start,date_stop,spend,reach,impressions,clicks,cpc,cpm,ctr", token, { date_preset: "last_30d", time_increment: 1, limit: 2 }),
  } : null;

  console.log(JSON.stringify({
    tokenExchange: { pageFound: true, pageId: page.id, pageName: page.name, tasks: page.tasks || [] },
    pageChecks,
    ads,
  }, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
