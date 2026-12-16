import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");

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
  if (!value) throw new Error(`Missing ${name}. Add it to .env first.`);
  return value;
}

async function graphGet(pathname, params, token) {
  const graphVersion = process.env.META_GRAPH_API_VERSION || "v23.0";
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

function compactText(value) {
  if (!value) return null;
  return String(value).replace(/\s+/g, " ").slice(0, 180);
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const pageId = requiredEnv("META_PAGE_ID");
  const pageToken = requiredEnv("META_PAGE_ACCESS_TOKEN");

  const videos = await graphGet(
    `${pageId}/videos`,
    {
      fields: [
        "id",
        "title",
        "description",
        "created_time",
        "updated_time",
        "permalink_url",
        "length",
        "views",
        "post_id",
        "status",
        "picture",
      ].join(","),
      limit: 3,
    },
    pageToken,
  );

  const latest = videos.data?.[0];
  console.log(`Videos visible to token: ${videos.data?.length ?? 0}`);
  if (!latest) {
    console.log("No videos were returned by the Page videos edge.");
    return;
  }

  console.log("Latest video:");
  console.log(JSON.stringify({
    id: latest.id,
    title: compactText(latest.title),
    description: compactText(latest.description),
    created_time: latest.created_time,
    updated_time: latest.updated_time,
    permalink_url: latest.permalink_url ?? null,
    length: latest.length ?? null,
    views: latest.views ?? null,
    post_id: latest.post_id ?? null,
    status: latest.status ?? null,
    picture: latest.picture ?? null,
  }, null, 2));

  try {
    const insights = await graphGet(`${latest.id}/video_insights`, {}, pageToken);
    console.log(`Latest video insights readable: true (${insights.data?.length ?? 0} metrics)`);
    console.log(`First metrics: ${(insights.data ?? []).slice(0, 10).map((row) => row.name).join(", ")}`);
  } catch (error) {
    console.log("Latest video insights readable: false");
    console.log(`Insights error: ${error.message}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
