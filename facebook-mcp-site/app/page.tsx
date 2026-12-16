"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { AlertCircle, Bookmark, CheckCircle2, ChevronDown, ExternalLink, Eye, Heart, MessageCircle, RefreshCw, Share2, Users, Video } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Platform = "facebook" | "tiktok";

type ChannelData = {
  platform: Platform;
  name: string;
  handle: string;
  updated: string;
  followers: string;
  metrics: {
    label: string;
    value: string;
    icon: typeof Heart;
    unavailable?: boolean;
  }[];
  posts?: PostSummary[];
  note: string;
};

type PostSummary = {
  id: string;
  name: string;
  url: string;
  views: number;
};

type LiveChannelPayload = {
  handle: string;
  followers: number;
  metrics: Array<{ label: string; value: number | null }>;
  posts?: PostSummary[];
  fetchedAt: string;
  note: string;
};

type RefreshResponse = {
  requestedAt: string;
  facebook: { ok: true; data: LiveChannelPayload } | { ok: false; error: string };
  tiktok: { ok: true; data: LiveChannelPayload } | { ok: false; error: string };
};

const initialChannels: Record<Platform, ChannelData> = {
  facebook: {
    platform: "facebook",
    name: "Facebook",
    handle: "Comedy club",
    updated: "Snapshot · 6 Oct 2026",
    followers: "20,239",
    metrics: [
      { label: "Total posts", value: "67", icon: Video },
      { label: "Total comments", value: "2,997", icon: MessageCircle },
      { label: "Total likes", value: "79,140", icon: Heart },
      { label: "Total shares", value: "13,353", icon: Share2 },
      { label: "Total saves", value: "0", icon: Bookmark },
    ],
    note: "Likes are the total available across returned video records. Facebook did not expose like counts for photo posts.",
  },
  tiktok: {
    platform: "tiktok",
    name: "TikTok",
    handle: "@arabvibecoders",
    updated: "Snapshot · 6 Oct 2026",
    followers: "855",
    metrics: [
      { label: "Total likes", value: "21,732", icon: Heart },
      { label: "Total comments", value: "350", icon: MessageCircle },
      { label: "Total shares", value: "16,647", icon: Share2 },
      { label: "Total saves", value: "Not available", icon: Bookmark, unavailable: true },
      { label: "Total posts", value: "39", icon: Video },
    ],
    note: "TikTok does not return save totals through the connected API. The profile reports 39 current videos; 41 analytics records were returned.",
  },
};

const SESSION_CACHE_KEY = "social-analytics:last-live-response:v1";
const SESSION_CACHE_MAX_AGE_MS = 60_000;

function formatLiveValue(value: number | null) {
  return value === null ? "Not available" : new Intl.NumberFormat("en-US").format(value);
}

function formatRefreshTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(new Date(value));
}

function mergeLiveChannel(current: ChannelData, live: LiveChannelPayload): ChannelData {
  return {
    ...current,
    handle: live.handle,
    updated: `Live · ${formatRefreshTime(live.fetchedAt)}`,
    followers: formatLiveValue(live.followers),
    metrics: current.metrics.map((metric) => {
      const freshMetric = live.metrics.find((candidate) => candidate.label === metric.label);
      if (!freshMetric) return metric;
      return {
        ...metric,
        value: formatLiveValue(freshMetric.value),
        unavailable: freshMetric.value === null,
      };
    }),
    posts: live.posts || current.posts,
    note: live.note,
  };
}

function PlatformMark({ platform }: { platform: Platform }) {
  if (platform === "facebook") {
    return (
      <span className="flex size-11 items-end justify-center rounded-[14px] bg-[#1877f2] text-[2rem] font-black leading-[0.9] text-white shadow-[0_10px_28px_rgba(24,119,242,0.32)]">
        f
      </span>
    );
  }

  return (
    <span className="grid size-11 place-items-center rounded-[14px] bg-[#09090b] text-xl font-black text-white ring-1 ring-white/15 shadow-[5px_3px_0_#fe2c55,-4px_-2px_0_#25f4ee]">
      ♪
    </span>
  );
}

function ChannelPanel({ channel }: { channel: ChannelData }) {
  const accent = channel.platform === "facebook" ? "#4c9aff" : "#25f4ee";
  const [postsOpen, setPostsOpen] = useState(false);
  const canExpandPosts = channel.platform === "facebook";

  return (
    <TabsContent value={channel.platform} className="mt-0">
      <section
        className="relative overflow-hidden rounded-[2rem] border border-white/[0.09] bg-[#11151d] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.38)] sm:p-8 lg:p-10"
        style={{ "--accent": accent } as CSSProperties}
      >
        <div className="pointer-events-none absolute -right-28 -top-40 size-96 rounded-full bg-[var(--accent)] opacity-[0.08] blur-3xl" />
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent opacity-70" />

        <header className="relative flex items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <PlatformMark platform={channel.platform} />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-white">{channel.name}</h2>
              <p className="truncate text-sm text-slate-400">{channel.handle}</p>
            </div>
          </div>
          <p className="hidden text-sm text-slate-500 sm:block">{channel.updated}</p>
        </header>

        <div className="relative mt-9 border-b border-white/[0.08] pb-9 sm:mt-12 sm:pb-11">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-400">
            <Users className="size-4 text-[var(--accent)]" aria-hidden="true" />
            Followers
          </div>
          <p className="mt-2 text-[clamp(3.25rem,10vw,6.5rem)] font-semibold leading-none tracking-[-0.065em] text-white">
            {channel.followers}
          </p>
        </div>

        <Collapsible open={postsOpen} onOpenChange={setPostsOpen} disabled={!canExpandPosts}>
          <div className="relative mt-5 grid gap-3 sm:mt-6 sm:grid-cols-2 lg:grid-cols-5">
          {channel.metrics.map((metric) => {
            const Icon = metric.icon;
            const isPostCount = metric.label === "Total posts";
            const isExpandable = canExpandPosts && isPostCount;
            const cardClassName = `group w-full rounded-2xl border p-5 text-left transition-all duration-200 ${
              isExpandable
                ? `cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 ${
                    postsOpen
                      ? "border-[var(--accent)]/50 bg-[var(--accent)]/[0.12] shadow-[0_14px_34px_rgba(0,0,0,0.18)]"
                      : "border-white/[0.08] bg-white/[0.035] hover:-translate-y-0.5 hover:border-[var(--accent)]/35 hover:bg-white/[0.065]"
                  }`
                : "cursor-default border-white/[0.08] bg-white/[0.035]"
            }`;

            const cardContent = (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-slate-400">{metric.label.replace("Total ", "")}</p>
                  <span className="flex items-center gap-2 text-[var(--accent)] opacity-80">
                    <Icon className="size-4" aria-hidden="true" />
                    {isExpandable && (
                      <ChevronDown
                        className={`size-4 transition-transform duration-200 ${postsOpen ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </div>
                <p
                  className={`mt-5 font-semibold tracking-[-0.035em] text-white ${
                    metric.unavailable ? "text-xl text-slate-300" : "text-[1.75rem]"
                  }`}
                >
                  {metric.value}
                </p>
                {isExpandable && (
                  <p className="mt-2 text-xs font-medium text-[var(--accent)]">
                    {postsOpen ? "Hide ranked posts" : "View ranked posts"}
                  </p>
                )}
              </>
            );

            return (
              isExpandable ? (
                <CollapsibleTrigger key={metric.label} className={cardClassName}>
                  {cardContent}
                </CollapsibleTrigger>
              ) : (
                <article key={metric.label} className={cardClassName}>
                  {cardContent}
                </article>
              )
            );
          })}
          </div>

          {canExpandPosts && (
            <CollapsibleContent className="posts-collapsible-content overflow-hidden">
              <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0b0f16]">
                <div className="flex flex-col gap-1 border-b border-white/[0.08] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-semibold text-white">Posts by views</h3>
                    <p className="mt-1 text-sm text-slate-500">Highest viewed first</p>
                  </div>
                  <p className="mt-2 text-sm text-slate-400 sm:mt-0">
                    {channel.posts ? `${channel.posts.length} posts` : "Loading live posts…"}
                  </p>
                </div>

                {channel.posts?.length ? (
                  <div className="max-h-[32rem] overflow-auto scrollbar-thin">
                    <div className="sticky top-0 z-10 hidden grid-cols-[minmax(0,1fr)_9rem_7rem] gap-5 border-b border-white/[0.08] bg-[#0b0f16]/95 px-5 py-3 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500 backdrop-blur sm:grid">
                      <span>Post</span>
                      <span>Link</span>
                      <span className="text-right">Views</span>
                    </div>
                    <ol className="divide-y divide-white/[0.07]">
                      {channel.posts.map((post) => (
                        <li key={post.id} className="grid gap-3 px-5 py-4 transition-colors hover:bg-white/[0.035] sm:grid-cols-[minmax(0,1fr)_9rem_7rem] sm:items-center sm:gap-5">
                          <p className="min-w-0 line-clamp-2 text-[0.95rem] font-medium leading-6 text-slate-200" title={post.name}>
                            {post.name}
                          </p>
                          <a
                            href={post.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--accent)] underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70"
                            aria-label={`Open ${post.name} on Facebook`}
                          >
                            Open post
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </a>
                          <div className="flex items-center gap-2 text-sm font-semibold tabular-nums text-white sm:justify-end">
                            <Eye className="size-4 text-slate-500" aria-hidden="true" />
                            {new Intl.NumberFormat("en-US").format(post.views)}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <div className="px-5 py-8 text-center text-sm text-slate-400">
                    Refresh live data to load the current post ranking.
                  </div>
                )}
              </div>
            </CollapsibleContent>
          )}
        </Collapsible>

        <footer className="relative mt-6 flex flex-col gap-2 border-t border-white/[0.08] pt-5 text-sm leading-6 text-slate-500 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
          <p className="max-w-3xl">{channel.note}</p>
          <p className="shrink-0 sm:hidden">{channel.updated}</p>
        </footer>
      </section>
    </TabsContent>
  );
}

const sidebarWidths = [74, 58, 82, 66, 71, 54];
const articleWidths = [100, 97, 94, 98, 86];

function StarterPlaceholder() {
  return (
    <main className="fixed inset-0 overflow-hidden bg-[#fbfaf8] text-zinc-900">
      <header
        aria-hidden="true"
        className="grid h-[76px] grid-cols-[1fr_auto_1fr] items-center border-b border-stone-200 bg-white/95 px-6 sm:px-14"
      >
        <div className="flex items-center gap-3">
          <span className="h-9 w-9 rounded-full bg-stone-100" />
          <span className="h-3.5 w-28 rounded-full bg-stone-100" />
        </div>
        <span className="hidden h-9 w-[min(30vw,420px)] rounded-xl bg-stone-100 sm:block" />
        <div className="flex items-center justify-end gap-3">
          <span className="hidden h-9 w-9 rounded-full bg-stone-100 sm:block" />
          <span className="h-9 w-24 rounded-xl bg-stone-100" />
        </div>
      </header>

      <div
        aria-hidden="true"
        className="grid h-[calc(100%-76px)] grid-cols-[180px_minmax(0,1fr)_260px] gap-10 px-6 pb-24 pt-10 opacity-55 max-lg:grid-cols-[150px_minmax(0,1fr)] max-sm:grid-cols-1 sm:px-14"
      >
        <aside className="hidden border-r border-stone-200 pr-7 sm:block">
          <div className="mb-6 h-2.5 w-16 rounded-full bg-stone-200" />
          <div className="space-y-4">
            {sidebarWidths.map((width) => (
              <div key={width} className="flex items-center gap-3">
                <span className="h-4 w-4 rounded bg-stone-200" />
                <span
                  className="h-2.5 rounded-full bg-stone-200"
                  style={{ width: `${width}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mb-6 mt-9 h-2.5 w-24 rounded-full bg-stone-200" />
          <div className="space-y-4">
            {sidebarWidths.slice(0, 3).map((width) => (
              <span
                key={width}
                className="block h-2.5 rounded-full bg-stone-200"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        </aside>

        <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
          <div className="space-y-3">
            <div className="h-2.5 w-28 rounded-full bg-stone-200" />
            <div className="h-7 w-4/5 rounded-lg bg-stone-200" />
            <div className="h-7 w-3/5 rounded-lg bg-stone-200" />
          </div>
          <div className="min-h-[240px] flex-1 rounded-2xl bg-stone-200" />
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-full bg-stone-200" />
            <span className="h-2.5 w-28 rounded-full bg-stone-200" />
          </div>
          <div className="space-y-2">
            {articleWidths.map((width) => (
              <span
                key={width}
                className="block h-2.5 rounded-full bg-stone-200"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        </article>

        <aside className="space-y-5 max-lg:hidden">
          {[0, 1].map((card) => (
            <div
              key={card}
              className="space-y-4 rounded-2xl border border-stone-200 bg-white/70 p-6"
            >
              <span className="block h-10 w-10 rounded-full bg-stone-200" />
              <span className="block h-3 w-3/5 rounded-full bg-stone-200" />
              <span className="block h-2.5 w-full rounded-full bg-stone-200" />
              <span className="block h-2.5 w-4/5 rounded-full bg-stone-200" />
              <span className="block h-8 w-24 rounded-lg bg-stone-200" />
            </div>
          ))}
        </aside>
      </div>

      <output
        aria-live="polite"
        aria-atomic="true"
        className="absolute left-1/2 top-[clamp(96px,13vh,122px)] w-[min(620px,calc(100%-40px))] -translate-x-1/2 rounded-[18px] border border-stone-200 bg-white/95 px-5 py-5 shadow-[0_18px_50px_rgb(24_24_27/9%)] backdrop-blur-sm"
      >
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.09em] text-stone-500">
          Building your site
        </p>
        <h1 className="text-xl font-semibold tracking-tight">
          Your site is taking shape
        </h1>
        <p className="mt-1 text-sm text-stone-500">
          Your first version will appear here automatically when it’s ready.
        </p>
      </output>
    </main>
  );
}

export default function Home() {
  const [channels, setChannels] = useState(initialChannels);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState<"idle" | "success" | "partial" | "error">("idle");
  const [refreshMessage, setRefreshMessage] = useState("Checking for the latest live data…");
  const refreshInFlight = useRef(false);

  const applyRefreshResponse = useCallback((body: RefreshResponse, fromSessionCache = false) => {
    const failures: string[] = [];
    const tikTokNotConfigured = !body.tiktok.ok && /missing TIKTOK_[A-Z_]+/i.test(body.tiktok.error);
    setChannels((current) => ({
      facebook: body.facebook.ok
        ? mergeLiveChannel(current.facebook, body.facebook.data)
        : current.facebook,
      tiktok: body.tiktok.ok
        ? mergeLiveChannel(current.tiktok, body.tiktok.data)
        : current.tiktok,
    }));

    if (!body.facebook.ok) failures.push(`Facebook: ${body.facebook.error}`);
    if (!body.tiktok.ok && !tikTokNotConfigured) failures.push(`TikTok: ${body.tiktok.error}`);

    if (body.facebook.ok && body.tiktok.ok) {
      setRefreshStatus("success");
      setRefreshMessage(`${fromSessionCache ? "Latest session data" : "Both platforms refreshed"} at ${formatRefreshTime(body.requestedAt)}`);
    } else if (body.facebook.ok && tikTokNotConfigured) {
      setRefreshStatus("success");
      setRefreshMessage(`Facebook refreshed at ${formatRefreshTime(body.requestedAt)}. TikTok is showing the saved snapshot.`);
    } else if (body.facebook.ok || body.tiktok.ok) {
      setRefreshStatus("partial");
      setRefreshMessage(`One platform refreshed. ${failures.join(" ")}`);
    } else {
      setRefreshStatus("error");
      setRefreshMessage(failures.join(" ") || "Live refresh is not configured yet. The saved dashboard values were kept.");
    }
  }, []);

  const refreshAnalytics = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setIsRefreshing(true);
    setRefreshMessage("Refreshing live data…");

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 70_000);
    try {
      const response = await fetch("/api/analytics", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await response.json() as RefreshResponse;
      applyRefreshResponse(body);
      if (body.facebook.ok || body.tiktok.ok) {
        window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(body));
      }
    } catch (error) {
      setRefreshStatus("error");
      setRefreshMessage(error instanceof Error && error.name === "AbortError"
        ? "Refresh timed out. The existing dashboard values were kept."
        : "Refresh failed. The existing dashboard values were kept.");
    } finally {
      window.clearTimeout(timeout);
      setIsRefreshing(false);
      refreshInFlight.current = false;
    }
  }, [applyRefreshResponse]);

  useEffect(() => {
    try {
      const cachedValue = window.sessionStorage.getItem(SESSION_CACHE_KEY);
      if (cachedValue) {
        const cached = JSON.parse(cachedValue) as RefreshResponse;
        const age = Date.now() - Date.parse(cached.requestedAt);
        if (Number.isFinite(age) && age >= 0 && age < SESSION_CACHE_MAX_AGE_MS) {
          window.queueMicrotask(() => applyRefreshResponse(cached, true));
          return;
        }
      }
    } catch {
      window.sessionStorage.removeItem(SESSION_CACHE_KEY);
    }
    window.queueMicrotask(() => void refreshAnalytics());
  }, [applyRefreshResponse, refreshAnalytics]);

  return (
    <main className="min-h-screen bg-[#080a0f] px-4 py-8 text-slate-100 sm:px-8 sm:py-12 lg:grid lg:place-items-center">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-6 flex flex-col gap-5 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
              Channel overview
            </p>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl">
              Social analytics
            </h1>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Button
              type="button"
              onClick={refreshAnalytics}
              disabled={isRefreshing}
              className="h-12 w-full rounded-xl border border-[#6aafff] bg-[#1877f2] px-6 text-base font-semibold text-white shadow-[0_12px_36px_rgba(24,119,242,0.32)] hover:bg-[#2b84f4] focus-visible:ring-[#4c9aff]/70 sm:w-auto"
              aria-describedby="refresh-status"
            >
              <RefreshCw className={isRefreshing ? "animate-spin" : ""} aria-hidden="true" />
              {isRefreshing ? "Refreshing live data…" : "Refresh live data"}
            </Button>
            <div
              id="refresh-status"
              role="status"
              aria-live="polite"
              className={`flex max-w-md items-start gap-1.5 text-sm leading-5 sm:text-right ${
                refreshStatus === "error" ? "text-red-300"
                  : refreshStatus === "partial" ? "text-amber-300"
                    : refreshStatus === "success" ? "text-emerald-300"
                      : "text-slate-500"
              }`}
            >
              {refreshStatus === "success" && <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              {(refreshStatus === "partial" || refreshStatus === "error") && <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <span>{refreshMessage}</span>
            </div>
          </div>
        </header>

        <Tabs defaultValue="facebook" className="gap-4">
          <TabsList aria-label="Choose a social platform" className="h-auto w-full justify-start gap-1 rounded-2xl border border-white/[0.08] bg-[#11151d] p-1.5 sm:w-fit">
            <TabsTrigger value="facebook" className="h-11 flex-1 rounded-xl px-5 text-[0.95rem] text-slate-400 data-[state=active]:border-[#1877f2]/30 data-[state=active]:bg-[#1877f2]/15 data-[state=active]:text-white sm:flex-none">
              <span className="grid size-5 place-items-center rounded-md bg-[#1877f2] text-sm font-black text-white">f</span>
              Facebook
            </TabsTrigger>
            <TabsTrigger value="tiktok" className="h-11 flex-1 rounded-xl px-5 text-[0.95rem] text-slate-400 data-[state=active]:border-[#25f4ee]/25 data-[state=active]:bg-[#25f4ee]/10 data-[state=active]:text-white sm:flex-none">
              <span className="text-base font-bold text-[#25f4ee]">♪</span>
              TikTok
            </TabsTrigger>
          </TabsList>

          <ChannelPanel channel={channels.facebook} />
          <ChannelPanel channel={channels.tiktok} />
        </Tabs>
      </div>
    </main>
  );
}
