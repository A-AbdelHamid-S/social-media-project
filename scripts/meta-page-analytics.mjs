import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const outputDir = path.join(root, "meta-data");
const reportPath = path.join(root, "Arab Vibe Coders", "analytics", "fb.page.analytics.md");

async function loadDotEnv(filePath) {
  if (!existsSync(filePath)) return;

  const contents = await readFile(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

    const [rawKey, ...valueParts] = trimmed.split("=");
    const key = rawKey.trim();
    const value = valueParts.join("=").trim().replace(/^['"]|['"]$/g, "");

    if (key && !process.env[key]) process.env[key] = value;
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Add it to .env first.`);
  return value;
}

function graphVersion() {
  return process.env.META_GRAPH_API_VERSION || "v23.0";
}

async function graphGet(pathname, params, token) {
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${pathname}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  url.searchParams.set("access_token", token);

  let response;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      response = await fetch(url);
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      console.log(`Network error; retrying ${pathname} (${attempt}/3)...`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 750));
    }
  }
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

async function tryGraphGet(label, pathname, params, token, errors) {
  try {
    console.log(`Pulling ${label}...`);
    return await graphGet(pathname, params, token);
  } catch (error) {
    console.log(`Could not pull ${label}: ${error.message}`);
    errors.push(`${label}: ${error.message}`);
    return null;
  }
}

async function collectPaged(label, pathname, params, token, errors, maxPages = 25) {
  const first = await tryGraphGet(label, pathname, params, token, errors);
  if (!first) return [];

  const rows = [...(first.data ?? [])];
  let next = first.paging?.next;
  let page = 1;

  while (next && page < maxPages) {
    try {
      console.log(`Pulling ${label} page ${page + 1}...`);
      const response = await fetch(next);
      const data = await response.json();
      if (!response.ok) {
        const message = data?.error?.message || `Graph API request failed with HTTP ${response.status}`;
        errors.push(`${label} page ${page + 1}: ${message}`);
        break;
      }
      rows.push(...(data.data ?? []));
      next = data.paging?.next;
      page += 1;
    } catch (error) {
      errors.push(`${label} page ${page + 1}: ${error.message}`);
      break;
    }
  }

  return rows;
}

async function tryInsights(nodeId, metrics, token, errors, label) {
  const insights = {};

  for (const metric of metrics) {
    const data = await tryGraphGet(
      `${label} insight ${metric}`,
      `${nodeId}/insights`,
      { metric, period: "day", date_preset: "last_28d" },
      token,
      errors,
    );

    const row = data?.data?.[0];
    if (row) insights[metric] = row.values?.at(-1)?.value ?? row.values ?? null;
  }

  return insights;
}

async function tryVideoInsights(videoId, token, errors) {
  if (process.env.META_SKIP_VIDEO_INSIGHTS === "true") return {};

  try {
    console.log(`Pulling video ${videoId} insights...`);
    const data = await graphGet(`${videoId}/video_insights`, {}, token);
    return Object.fromEntries(
      (data.data ?? []).map((row) => [
        row.name,
        row.values?.at(-1)?.value ?? row.values ?? null,
      ]),
    );
  } catch (error) {
    errors.push(`video ${videoId} insights: ${error.message}`);
    if (error.message.includes("read_insights permission missing")) {
      process.env.META_SKIP_VIDEO_INSIGHTS = "true";
      errors.push("Skipped remaining video insights because Meta requires read_insights.");
    }
  }
  return {};
}

function numeric(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== "N/A" && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function formatValue(value) {
  if (value === undefined || value === null || value === "") return "N/A";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatNumber(value) {
  const number = numeric(value);
  return number === null ? "N/A" : new Intl.NumberFormat("en-US").format(number);
}

function contentText(item) {
  return item.message || item.story || item.title || item.description || "No text";
}

function contentTitle(item) {
  return contentText(item).replace(/\s+/g, " ").slice(0, 180);
}

function formatPostTime(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Cairo",
  }).format(date);
}

function extractHashtags(item) {
  const text = `${item.message || ""} ${item.story || ""} ${item.title || ""} ${item.description || ""}`;
  const matches = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(matches)];
}

function reactionCount(reactions) {
  if (!reactions || typeof reactions !== "object") return null;
  return Object.values(reactions).reduce((sum, value) => sum + Number(value || 0), 0);
}

function likeCount(reactions) {
  if (!reactions || typeof reactions !== "object") return null;
  return reactions.like ?? reactions.LIKE ?? reactions.REACTION_LIKE ?? 0;
}

function reelIdFromUrl(url) {
  if (!url) return null;
  const match = String(url).match(/\/reel\/([^/?#]+)/);
  return match?.[1] ?? null;
}

function fullFacebookLink(url) {
  if (!url) return "N/A";
  return String(url).startsWith("http") ? url : `https://www.facebook.com${url}`;
}

function createVideoLookup(videos) {
  const lookup = new Map();
  for (const video of videos) {
    if (video.id) lookup.set(String(video.id), video);
    if (video.post_id) lookup.set(String(video.post_id), video);
    const reelId = reelIdFromUrl(video.permalink_url);
    if (reelId) lookup.set(String(reelId), video);
  }
  return lookup;
}

function actionValue(actions, names) {
  if (!actions || typeof actions !== "object") return null;
  for (const name of names) {
    const value = actions[name] ?? actions[name.toUpperCase()];
    if (value !== undefined) return value;
  }
  return null;
}

function postActivity(post, names) {
  return numeric(actionValue(post.insights?.post_activity_by_action_type, names));
}

function postViews(post, matchingVideo) {
  return numeric(
    matchingVideo?.insights?.fb_reels_total_plays,
    matchingVideo?.insights?.blue_reels_play_count,
    matchingVideo?.views,
    post.insights?.post_video_views,
  );
}

function postReactions(post) {
  return numeric(
    post.reactions?.summary?.total_count,
    reactionCount(post.insights?.post_reactions_by_type_total),
  );
}

function postComments(post) {
  return numeric(post.comments?.summary?.total_count, postActivity(post, ["comment"]));
}

function postShares(post) {
  return numeric(post.shares?.count, postActivity(post, ["share"]));
}

function postSaves(post) {
  return numeric(postActivity(post, ["save", "post_save"]));
}

function videoStats(video) {
  return {
    views: numeric(video.insights?.fb_reels_total_plays, video.insights?.blue_reels_play_count, video.views),
    reach: numeric(video.insights?.post_impressions_unique),
    reactions: reactionCount(video.insights?.post_video_likes_by_reaction_type),
    likes: likeCount(video.insights?.post_video_likes_by_reaction_type),
    replays: numeric(video.insights?.fb_reels_replay_count),
    avgWatchMs: numeric(video.insights?.post_video_avg_time_watched),
    watchTimeMs: numeric(video.insights?.post_video_view_time),
    length: video.length ?? null,
  };
}

function total(rows, selector) {
  return rows.reduce((sum, row) => sum + (numeric(selector(row)) ?? 0), 0);
}

function contentLines({ item, index, label, stats }) {
  const hashtags = extractHashtags(item);
  const description = item.description || item.message || item.story || "N/A";

  return [
    `### ${label} ${index + 1}`,
    "",
    `- ${label === "Post" ? "Content" : label} ID: ${formatValue(item.id)}`,
    `- Post ID: ${formatValue(item.post_id || item.id)}`,
    `- Link: ${fullFacebookLink(item.permalink_url)}`,
    `- Views/plays: ${formatNumber(stats.views)}`,
    `- Time: ${formatPostTime(item.created_time)}`,
    `- Status/type: ${formatValue(item.status_type || item.status?.publishing_phase?.publish_status || item.status?.video_status)}`,
    `- Description: ${formatValue(description)}`,
    `- Hashtags: ${hashtags.length ? hashtags.join(", ") : "N/A"}`,
    `- Reach: ${formatNumber(stats.reach)}`,
    `- Reactions: ${formatNumber(stats.reactions)}`,
    `- Likes: ${formatNumber(stats.likes)}`,
    `- Comments: ${formatNumber(stats.comments)}`,
    `- Shares: ${formatNumber(stats.shares)}`,
    `- Saves: ${formatNumber(stats.saves)}`,
    `- Clicks: ${formatNumber(stats.clicks)}`,
    `- Replays: ${formatNumber(stats.replays)}`,
    `- Average watch time: ${formatNumber(stats.avgWatchMs)} ms`,
    `- Total watch time: ${formatNumber(stats.watchTimeMs)} ms`,
    `- Length: ${stats.length ? `${stats.length}s` : "N/A"}`,
    "",
  ];
}

function table(rows, headers) {
  const escapeCell = (value) => formatValue(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${headers.map((header) => escapeCell(row[header])).join(" | ")} |`),
  ];
}

async function writeJson(name, data) {
  await mkdir(outputDir, { recursive: true });
  const filePath = path.join(outputDir, name);
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return filePath;
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const pageId = requiredEnv("META_PAGE_ID");
  const sourceToken = requiredEnv("META_PAGE_ACCESS_TOKEN");
  const pageToken = await resolvePageToken(sourceToken, pageId);
  const errors = [];
  const runStamp = stamp();

  const pageInfo = await tryGraphGet("Page info", pageId, { fields: "id,name,category,link" }, pageToken, errors);

  const followerFields = {};
  for (const field of ["followers_count", "fan_count", "talking_about_count"]) {
    const data = await tryGraphGet(`Page field ${field}`, pageId, { fields: field }, pageToken, errors);
    if (data?.[field] !== undefined) followerFields[field] = data[field];
  }

  const posts = await collectPaged(
    "Page posts",
    `${pageId}/posts`,
    {
      fields: [
        "id",
        "message",
        "story",
        "created_time",
        "permalink_url",
        "status_type",
        "shares",
        "comments.limit(0).summary(true)",
        "reactions.limit(0).summary(true)",
      ].join(","),
      limit: 25,
    },
    pageToken,
    errors,
  );

  const videos = await collectPaged(
    "Page videos",
    `${pageId}/videos`,
    {
      fields: "id,title,description,created_time,updated_time,permalink_url,length,views,post_id,status,picture",
      limit: 25,
    },
    pageToken,
    errors,
  );

  const pageInsightMetrics = [
    "page_total_media_view_unique",
    "page_post_engagements",
    "page_views_total",
  ];
  const pageInsights = await tryInsights(pageId, pageInsightMetrics, pageToken, errors, "Page");

  const postInsightMetrics = [
    "post_clicks",
    "post_clicks_by_type",
    "post_reactions_by_type_total",
    "post_activity_by_action_type",
    "post_video_views",
  ];

  const postsWithInsights = [];
  for (const post of posts) {
    const insights = await tryInsights(post.id, postInsightMetrics, pageToken, errors, `post ${post.id}`);
    postsWithInsights.push({ ...post, insights });
  }

  const videosWithInsights = [];
  for (const video of videos) {
    const insights = await tryVideoInsights(video.id, pageToken, errors);
    videosWithInsights.push({ ...video, insights });
  }

  const rawFile = await writeJson(`${runStamp}-fb-page-analytics-raw.json`, {
    pageInfo,
    followerFields,
    pageInsights,
    posts: postsWithInsights,
    videos: videosWithInsights,
    errors,
  });

  const videoLookup = createVideoLookup(videosWithInsights);
  const sortedVideosWithInsights = [...videosWithInsights].sort((a, b) => (
    (numeric(videoStats(b).views) ?? -1) - (numeric(videoStats(a).views) ?? -1)
  ));
  const reelPosts = postsWithInsights.filter((post) => reelIdFromUrl(post.permalink_url) || post.status_type === "added_video");
  const nonReelPosts = postsWithInsights.filter((post) => !reelIdFromUrl(post.permalink_url) && post.status_type !== "added_video");

  const reelRows = sortedVideosWithInsights.map((video) => {
    const stats = videoStats(video);
    return {
      Date: formatPostTime(video.created_time),
      Views: formatNumber(stats.views),
      Reactions: formatNumber(stats.reactions),
      Link: fullFacebookLink(video.permalink_url),
      Description: contentTitle(video),
    };
  });

  const postRows = postsWithInsights.slice(0, 25).map((post) => {
    const matchingVideo = videoLookup.get(String(reelIdFromUrl(post.permalink_url))) || videoLookup.get(String(post.id));
    return {
      Date: formatPostTime(post.created_time),
      Type: post.status_type || "N/A",
      Views: formatNumber(postViews(post, matchingVideo)),
      Reactions: formatNumber(postReactions(post)),
      Comments: formatNumber(postComments(post)),
      Shares: formatNumber(postShares(post)),
      Link: fullFacebookLink(post.permalink_url),
      Description: contentTitle(post),
    };
  });

  const lines = [
    "# fb.page.analytics",
    "",
    `- Generated: ${new Date().toISOString()}`,
    `- Raw data: \`../../meta-data/${path.basename(rawFile)}\``,
    "",
    "## Page Overview",
    "",
    `- Page name: ${formatValue(pageInfo?.name)}`,
    `- Page ID: ${formatValue(pageInfo?.id)}`,
    `- Category: ${formatValue(pageInfo?.category)}`,
    `- Link: ${formatValue(pageInfo?.link)}`,
    `- Followers count: ${formatNumber(followerFields.followers_count)}`,
    `- Fan count: ${formatNumber(followerFields.fan_count)}`,
    `- Talking about count: ${formatNumber(followerFields.talking_about_count)}`,
    "",
    "## Page Insights",
    "",
    ...Object.entries(pageInsights).map(([metric, value]) => `- ${metric}: ${formatNumber(value)}`),
    ...(Object.keys(pageInsights).length ? [] : ["No Page insight metrics were returned."]),
    "",
    "## Performance Summary",
    "",
    `- Reels/videos returned: ${formatNumber(videosWithInsights.length)}`,
    `- Posts returned: ${formatNumber(postsWithInsights.length)}`,
    `- Total reel/video plays visible through API: ${formatNumber(total(videosWithInsights, (video) => videoStats(video).views))}`,
    `- Total post video views visible through API: ${formatNumber(total(postsWithInsights, (post) => post.insights?.post_video_views))}`,
    `- Total post reactions visible through API: ${formatNumber(total(postsWithInsights, postReactions))}`,
    `- Total post comments visible through API: ${formatNumber(total(postsWithInsights, postComments))}`,
    `- Total post shares visible through API: ${formatNumber(total(postsWithInsights, postShares))}`,
    `- Total post saves visible through API: ${formatNumber(total(postsWithInsights, postSaves))}`,
    "",
    "## Reels Overview",
    "",
    ...(reelRows.length ? table(reelRows, ["Date", "Views", "Reactions", "Link", "Description"]) : ["No videos or reels were returned by the API."]),
    "",
    "## Posts Overview",
    "",
    ...(postRows.length ? table(postRows, ["Date", "Type", "Views", "Reactions", "Comments", "Shares", "Link", "Description"]) : ["No posts were returned by the API."]),
    "",
    "## Reels",
    "",
  ];

  if (sortedVideosWithInsights.length) {
    sortedVideosWithInsights.forEach((video, index) => {
      const post = reelPosts.find((candidate) => (
        String(reelIdFromUrl(candidate.permalink_url)) === String(video.id) ||
        candidate.id.endsWith(`_${video.post_id}`)
      ));
      const stats = {
        ...videoStats(video),
        comments: post ? postComments(post) : null,
        shares: post ? postShares(post) : null,
        saves: post ? postSaves(post) : null,
        clicks: post?.insights?.post_clicks ?? null,
      };
      lines.push(...contentLines({ item: video, index, label: "Reel", stats }));
    });
  } else {
    lines.push("No videos or reels were returned by the API.");
  }

  lines.push("", "## Posts", "");
  if (nonReelPosts.length) {
    nonReelPosts.forEach((post, index) => {
      const stats = {
        views: postViews(post, null),
        reach: post.insights?.post_impressions_unique,
        reactions: postReactions(post),
        likes: likeCount(post.insights?.post_reactions_by_type_total),
        comments: postComments(post),
        shares: postShares(post),
        saves: postSaves(post),
        clicks: post.insights?.post_clicks,
        replays: null,
        avgWatchMs: null,
        watchTimeMs: null,
        length: null,
      };
      lines.push(...contentLines({ item: post, index, label: "Post", stats }));
    });
  } else {
    lines.push("No non-reel posts were returned by the API.");
  }

  lines.push(
    "",
    "## Access Notes",
    "",
    "- The report includes the Page, post, video, and insight fields the current Meta token allowed through Graph API.",
    "- `N/A` means Meta did not return that field or metric for this content/token/API version.",
    "- Saves are inferred from `post_activity_by_action_type` when Meta returns a save-like action; Meta may hide saves for some Page content.",
    "- Shares are read from `shares.count` when available, then from post activity insights when available.",
    "- Reels may appear both as videos and feed posts; the Reels section uses the video object as the canonical entry and merges matching post metrics when possible.",
    "",
    "## API Errors / Missing Data",
    "",
    ...(errors.length ? errors.map((error) => `- ${error}`) : ["No API errors."]),
    "",
  );

  await writeFile(reportPath, lines.join("\n"), "utf8");
  console.log(`Saved analytics report to ${reportPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
