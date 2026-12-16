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
  console.log(`GET /${pathname} -> HTTP ${response.status}`);
  console.dir(data, { depth: 8 });
  return data;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Add it to .env first.`);
  return value;
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const token = requiredEnv("META_PAGE_ACCESS_TOKEN");
  const pageId = process.env.META_PAGE_ID;
  const videoId = process.argv[2];
  if (!videoId) {
    throw new Error("Usage: npm run meta:debug-video -- VIDEO_OR_REEL_ID");
  }

  const video = await graphGet(videoId, {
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
      "source",
      "embed_html",
      "thumbnails",
    ].join(","),
  }, token);
  if (video?.post_id) {
    await graphGet(video.post_id, {
      fields: "id,message,created_time,permalink_url,status_type,attachments{media,type,target,url,title,description}",
    }, token);
    if (pageId && !String(video.post_id).includes("_")) {
      await graphGet(`${pageId}_${video.post_id}`, {
        fields: "id,message,created_time,permalink_url,status_type,attachments{media,type,target,url,title,description}",
      }, token);
    }
  }
  await graphGet(`${videoId}/video_insights`, {}, token);
  await graphGet(`${videoId}/video_insights/total_video_views`, {}, token);
  await graphGet(`${videoId}/video_insights/total_video_views/lifetime`, {}, token);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
