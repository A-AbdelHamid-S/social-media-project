import "server-only";

import {
  acquireTikTokRefreshLock,
  hasTikTokTokenStore,
  readTikTokTokens,
  releaseTikTokRefreshLock,
  writeTikTokTokens,
  type StoredTikTokTokens,
} from "@/lib/tiktok-token-store";

export type LiveMetric = {
  label: "Total likes" | "Total comments" | "Total shares" | "Total saves" | "Total posts";
  value: number | null;
};

export type LivePost = {
  id: string;
  name: string;
  url: string;
  views: number;
};

export type LiveChannel = {
  platform: "facebook" | "tiktok";
  handle: string;
  followers: number;
  metrics: LiveMetric[];
  posts?: LivePost[];
  fetchedAt: string;
  sourceStatus: "live";
  note: string;
};

type MetaPaging = {
  cursors?: { after?: string };
  next?: string;
};

type MetaResponse<T> = {
  data?: T;
  paging?: MetaPaging;
  error?: { message?: string; code?: number; error_subcode?: number };
};

type MetaBatchItem = {
  code: number;
  body: string;
};

type TikTokTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number | null;
  refreshExpiresAt: number | null;
};

const META_TIMEOUT_MS = 20_000;
const TIKTOK_TIMEOUT_MS = 20_000;
const META_PAGE_LIMIT = 25;
const TIKTOK_PAGE_LIMIT = 10;

let tikTokTokens: TikTokTokens | null = null;
let tikTokRefreshPromise: Promise<string> | null = null;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Server configuration is missing ${name}.`);
  return value;
}

function optionalTimestamp(value: string | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

async function fetchJson<T>(url: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = (await response.json()) as T & {
    error?: { message?: string; code?: number; error_subcode?: number } | string;
    error_description?: string;
    message?: string;
  };

  if (!response.ok) {
    const apiError = typeof body.error === "object" ? body.error : undefined;
    const code = apiError?.code ? ` (code ${apiError.code})` : "";
    throw new Error(body.error_description || apiError?.message || body.message || `API request failed with HTTP ${response.status}${code}`);
  }
  return body;
}

async function metaGet<T>(pathname: string, params: Record<string, string | number | undefined>, token: string) {
  const version = process.env.META_GRAPH_API_VERSION || "v23.0";
  const url = new URL(`https://graph.facebook.com/${version}/${pathname.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  const body = await fetchJson<MetaResponse<T>>(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  }, META_TIMEOUT_MS);
  if (body.error) throw new Error(body.error.message || "Meta API request failed.");
  return body;
}

async function resolvePageToken(pageId: string): Promise<string> {
  const configuredTokens = [
    process.env.META_USER_TOKEN?.trim(),
    process.env.META_PAGE_ACCESS_TOKEN?.trim(),
  ].filter((token, index, tokens): token is string => Boolean(token) && tokens.indexOf(token) === index);
  if (!configuredTokens.length) throw new Error("Server configuration is missing META_PAGE_ACCESS_TOKEN.");

  let lastAccessError: unknown;
  for (const configuredToken of configuredTokens) {
    try {
      const accounts = await metaGet<Array<{ id: string; access_token?: string }>>(
        "me/accounts",
        { fields: "id,access_token", limit: 100 },
        configuredToken,
      );
      const page = accounts.data?.find((item) => String(item.id) === String(pageId));
      if (page?.access_token) {
        await metaGet<Array<{ id: string }>>(`${pageId}/posts`, { fields: "id", limit: 1 }, page.access_token);
        return page.access_token;
      }
    } catch {
      // Page tokens do not expose /me/accounts, so validate them directly below.
    }

    try {
      await metaGet<Array<{ id: string }>>(`${pageId}/posts`, { fields: "id", limit: 1 }, configuredToken);
      return configuredToken;
    } catch (directAccessError) {
      lastAccessError = directAccessError;
    }
  }

  const detail = lastAccessError instanceof Error ? ` ${lastAccessError.message}` : "";
  throw new Error(`The configured Meta token cannot access the requested Facebook Page.${detail}`);
}

async function collectMetaRows<T>(pathname: string, params: Record<string, string | number>, token: string): Promise<T[]> {
  const rows: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < META_PAGE_LIMIT; page += 1) {
    let response: Awaited<ReturnType<typeof metaGet<T[]>>>;
    try {
      response = await metaGet<T[]>(pathname, { ...params, after }, token);
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      try {
        response = await metaGet<T[]>(pathname, { ...params, after }, token);
      } catch (retryError) {
        const message = retryError instanceof Error ? retryError.message : String(retryError);
        throw new Error(`Meta ${pathname} page ${page + 1}: ${message}`);
      }
    }
    rows.push(...(response.data || []));
    if (!response.paging?.next || !response.paging.cursors?.after) break;
    after = response.paging.cursors.after;
  }
  return rows;
}

function metaRelativeUrl(pathname: string, params: Record<string, string>) {
  const query = new URLSearchParams(params);
  return `${pathname.replace(/^\/+/, "")}?${query.toString()}`;
}

async function metaBatch(relativeUrls: string[], token: string): Promise<MetaBatchItem[]> {
  const version = process.env.META_GRAPH_API_VERSION || "v23.0";
  const chunks: string[][] = [];
  for (let index = 0; index < relativeUrls.length; index += 50) {
    chunks.push(relativeUrls.slice(index, index + 50));
  }
  const responses = await Promise.all(chunks.map((chunk) => {
    const body = new URLSearchParams({
      access_token: token,
      batch: JSON.stringify(chunk.map((relative_url) => ({ method: "GET", relative_url }))),
    });
    return fetchJson<MetaBatchItem[]>(`https://graph.facebook.com/${version}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }, META_TIMEOUT_MS);
  }));
  return responses.flat();
}

function metricValueFromBatch(item: MetaBatchItem, metricName: string): unknown {
  if (item.code < 200 || item.code >= 300) return undefined;
  try {
    const payload = JSON.parse(item.body) as {
      data?: Array<{ name?: string; values?: Array<{ value?: unknown }> }>;
    };
    return payload.data?.find((row) => row.name === metricName)?.values?.at(-1)?.value;
  } catch {
    return undefined;
  }
}

async function mapLimit<T, R>(rows: T[], concurrency: number, worker: (row: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(rows.length);
  let cursor = 0;
  async function run() {
    while (cursor < rows.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = { status: "fulfilled", value: await worker(rows[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, run));
  return results;
}

function numberValue(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function actionValue(value: unknown, names: string[]): number {
  if (!value || typeof value !== "object") return 0;
  const record = value as Record<string, unknown>;
  for (const name of names) {
    if (record[name] !== undefined) return numberValue(record[name]);
    if (record[name.toUpperCase()] !== undefined) return numberValue(record[name.toUpperCase()]);
  }
  return 0;
}

function postName(value: string | undefined, fallback: string): string {
  const compact = value?.replace(/\s+/g, " ").trim();
  if (!compact) return fallback;
  const withoutHashtags = compact.replace(/(^|\s)#[^\s#]+/g, " ").replace(/\s+/g, " ").trim();
  const name = withoutHashtags || compact;
  return name.length > 120 ? `${name.slice(0, 117).trimEnd()}…` : name;
}

export async function getLiveFacebookAnalytics(): Promise<LiveChannel> {
  const pageId = requiredEnv("META_PAGE_ID");
  const token = await resolvePageToken(pageId);
  const [overview, posts, videos] = await Promise.all([
    metaGet<{
      name?: string;
      category?: string;
      followers_count?: number;
    }>(pageId, { fields: "id,name,category,followers_count" }, token),
    collectMetaRows<{
      id: string;
      created_time?: string;
      message?: string;
      story?: string;
      permalink_url?: string;
      reactions?: { summary?: { total_count?: number } };
      comments?: { summary?: { total_count?: number } };
      shares?: { count?: number };
    }>(`${pageId}/posts`, {
      fields: "id,created_time,message,story,permalink_url,reactions.type(LIKE).limit(0).summary(true),comments.limit(0).summary(true),shares",
      limit: 25,
    }, token),
    collectMetaRows<{
      id: string;
      post_id?: string;
      title?: string;
      description?: string;
      permalink_url?: string;
      views?: number;
    }>(`${pageId}/videos`, {
      fields: "id,post_id,title,description,permalink_url,views",
      limit: 25,
    }, token),
  ]);

  const saveResults = await metaBatch(posts.map((post) => metaRelativeUrl(`${post.id}/insights`, {
    metric: "post_activity_by_action_type",
    period: "day",
    date_preset: "last_28d",
  })), token);

  const likes = posts.reduce((sum, post) => sum + numberValue(post.reactions?.summary?.total_count), 0);
  const comments = posts.reduce((sum, post) => sum + numberValue(post.comments?.summary?.total_count), 0);
  const shares = posts.reduce((sum, post) => sum + numberValue(post.shares?.count), 0);
  const saves = saveResults.reduce((sum, result) => (
    sum + actionValue(metricValueFromBatch(result, "post_activity_by_action_type"), ["save", "post_save"])
  ), 0);
  const videosByPostId = new Map<string, (typeof videos)[number]>();
  for (const video of videos) {
    if (video.post_id) videosByPostId.set(String(video.post_id), video);
  }
  const rankedPosts: LivePost[] = posts
    .map((post, index) => {
      const shortPostId = post.id.split("_").at(-1) || post.id;
      const video = videosByPostId.get(post.id) || videosByPostId.get(shortPostId);
      const sourceName = post.message || post.story || video?.description || video?.title;
      const name = postName(sourceName, `Post ${posts.length - index}`);
      return {
        id: post.id,
        name,
        url: post.permalink_url || video?.permalink_url || `https://www.facebook.com/${post.id.replace("_", "/posts/")}`,
        views: numberValue(video?.views),
      };
    })
    .sort((a, b) => b.views - a.views || a.name.localeCompare(b.name));
  const overviewData = (overview.data || overview) as {
    name?: string;
    category?: string;
    followers_count?: number;
  };

  return {
    platform: "facebook",
    handle: overviewData.category || "Facebook Page",
    followers: numberValue(overviewData.followers_count),
    metrics: [
      { label: "Total posts", value: posts.length },
      { label: "Total comments", value: comments },
      { label: "Total likes", value: likes },
      { label: "Total shares", value: shares },
      { label: "Total saves", value: saves },
    ],
    posts: rankedPosts,
    fetchedAt: new Date().toISOString(),
    sourceStatus: "live",
    note: `Likes, comments, and shares are aggregated from ${posts.length} returned Page posts.`,
  };
}

async function currentTikTokTokens(): Promise<TikTokTokens> {
  if (tikTokTokens) return tikTokTokens;
  const configured: TikTokTokens = {
    accessToken: requiredEnv("TIKTOK_ACCESS_TOKEN"),
    refreshToken: requiredEnv("TIKTOK_REFRESH_TOKEN"),
    accessExpiresAt: optionalTimestamp(process.env.TIKTOK_ACCESS_TOKEN_EXPIRES_AT),
    refreshExpiresAt: optionalTimestamp(process.env.TIKTOK_REFRESH_TOKEN_EXPIRES_AT),
  };
  const stored = await readTikTokTokens();
  tikTokTokens = stored
    ? {
        accessToken: stored.accessToken,
        refreshToken: stored.refreshToken,
        accessExpiresAt: stored.accessExpiresAt,
        refreshExpiresAt: stored.refreshExpiresAt,
      }
    : configured;
  return tikTokTokens;
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function performTikTokTokenRefresh(): Promise<string> {
  let current = await currentTikTokTokens();
  if (current.refreshExpiresAt && current.refreshExpiresAt <= Date.now()) {
    throw new Error("The TikTok refresh token has expired and the account must be reconnected.");
  }
  const owner = crypto.randomUUID();
  const acquired = await acquireTikTokRefreshLock(owner);
  if (!acquired) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await sleep(500);
      const stored = await readTikTokTokens();
      if (stored && stored.accessExpiresAt && stored.accessExpiresAt > Date.now() + 5 * 60 * 1000) {
        tikTokTokens = stored;
        return stored.accessToken;
      }
    }
    throw new Error("Another TikTok token refresh is still in progress. Try again in a few seconds.");
  }

  try {
    // Re-read after obtaining the distributed lock in case another instance refreshed first.
    const latest = await readTikTokTokens();
    if (latest && latest.accessExpiresAt && latest.accessExpiresAt > Date.now() + 5 * 60 * 1000) {
      tikTokTokens = latest;
      return latest.accessToken;
    }
    if (latest) current = latest;

    const body = new URLSearchParams({
      client_key: requiredEnv("TIKTOK_CLIENT_KEY"),
      client_secret: requiredEnv("TIKTOK_CLIENT_SECRET"),
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
    });
    const payload = await fetchJson<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      refresh_expires_in?: number;
    }>(`${process.env.TIKTOK_API_BASE_URL || "https://open.tiktokapis.com/v2"}/oauth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }, TIKTOK_TIMEOUT_MS);
    const now = Date.now();
    const refreshed: StoredTikTokTokens = {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token || current.refreshToken,
      accessExpiresAt: now + numberValue(payload.expires_in || 86_400) * 1000,
      refreshExpiresAt: payload.refresh_expires_in
        ? now + numberValue(payload.refresh_expires_in) * 1000
        : current.refreshExpiresAt,
      updatedAt: now,
    };
    await writeTikTokTokens(refreshed);
    tikTokTokens = refreshed;
    return tikTokTokens.accessToken;
  } finally {
    await releaseTikTokRefreshLock(owner).catch(() => undefined);
  }
}

async function refreshTikTokToken(): Promise<string> {
  if (!tikTokRefreshPromise) {
    tikTokRefreshPromise = performTikTokTokenRefresh().finally(() => {
      tikTokRefreshPromise = null;
    });
  }
  return tikTokRefreshPromise;
}

async function tikTokAccessToken(): Promise<string> {
  const current = await currentTikTokTokens();
  if (process.env.VERCEL === "1" && !hasTikTokTokenStore()) {
    throw new Error("TikTok live refresh is not ready: durable token storage is not connected.");
  }
  if (current.accessExpiresAt && current.accessExpiresAt <= Date.now() + 5 * 60 * 1000) {
    return refreshTikTokToken();
  }
  return current.accessToken;
}

async function tikTokRequest<T>(pathname: string, options: {
  method?: "GET" | "POST";
  fields?: string[];
  body?: unknown;
  retry?: boolean;
} = {}): Promise<T> {
  const base = (process.env.TIKTOK_API_BASE_URL || "https://open.tiktokapis.com/v2").replace(/\/+$/, "");
  const url = new URL(`${base}/${pathname.replace(/^\/+/, "")}`);
  if (options.fields?.length) url.searchParams.set("fields", options.fields.join(","));
  const response = await fetch(url, {
    method: options.method || "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(TIKTOK_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${await tikTokAccessToken()}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const payload = await response.json() as {
    data?: T;
    error?: { code?: string; message?: string };
    message?: string;
  };
  const code = String(payload.error?.code || "").toLowerCase();
  const unauthorized = response.status === 401 || code.includes("access_token_invalid") || code.includes("token_invalid");
  if (unauthorized && options.retry !== false) {
    await refreshTikTokToken();
    return tikTokRequest(pathname, { ...options, retry: false });
  }
  if (!response.ok || (payload.error?.code && payload.error.code !== "ok")) {
    throw new Error(payload.error?.message || payload.message || `TikTok API request failed with HTTP ${response.status}.`);
  }
  return payload.data as T;
}

export async function getLiveTikTokAnalytics(): Promise<LiveChannel> {
  const profileFields = [
    "display_name", "username", "follower_count", "likes_count", "video_count",
  ];
  const videoFields = ["id", "like_count", "comment_count", "share_count", "view_count"];
  const profileData = await tikTokRequest<{ user?: Record<string, unknown> } | Record<string, unknown>>(
    "user/info/", { fields: profileFields },
  );
  const profile = ("user" in profileData && profileData.user ? profileData.user : profileData) as Record<string, unknown>;

  const videos: Array<Record<string, unknown>> = [];
  let cursor: number | undefined;
  let hasMore = true;
  for (let page = 0; page < TIKTOK_PAGE_LIMIT && hasMore; page += 1) {
    const data = await tikTokRequest<{
      videos?: Array<Record<string, unknown>>;
      cursor?: number;
      has_more?: boolean;
    }>("video/list/", {
      method: "POST",
      fields: videoFields,
      body: { max_count: 20, ...(cursor ? { cursor } : {}) },
    });
    videos.push(...(data.videos || []));
    cursor = data.cursor;
    hasMore = Boolean(data.has_more);
  }

  const totals = videos.reduce<{ likes: number; comments: number; shares: number }>((sum, video) => ({
    likes: sum.likes + numberValue(video.like_count),
    comments: sum.comments + numberValue(video.comment_count),
    shares: sum.shares + numberValue(video.share_count),
  }), { likes: 0, comments: 0, shares: 0 });

  return {
    platform: "tiktok",
    handle: profile.username ? `@${String(profile.username)}` : "TikTok",
    followers: numberValue(profile.follower_count),
    metrics: [
      { label: "Total likes", value: totals.likes },
      { label: "Total comments", value: totals.comments },
      { label: "Total shares", value: totals.shares },
      { label: "Total saves", value: null },
      { label: "Total posts", value: numberValue(profile.video_count) },
    ],
    fetchedAt: new Date().toISOString(),
    sourceStatus: "live",
    note: `TikTok returned ${videos.length} analytics records and reports ${numberValue(profile.video_count)} current videos. Save totals are not available through the connected Display API.`,
  };
}
