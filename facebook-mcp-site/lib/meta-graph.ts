import { env } from "cloudflare:workers";

type RuntimeEnv = {
  META_GRAPH_API_VERSION?: string;
  META_PAGE_ID?: string;
  META_PAGE_ACCESS_TOKEN?: string;
  META_AD_ACCOUNT_ID?: string;
  META_AD_ACCESS_TOKEN?: string;
};

export type GraphResponse<T> = {
  data: T;
  paging?: { cursors?: { before?: string; after?: string }; hasNext: boolean };
};

function runtime(): RuntimeEnv {
  return env as unknown as RuntimeEnv;
}

function required(name: keyof RuntimeEnv): string {
  const value = runtime()[name];
  if (!value) throw new Error(`Server configuration is missing ${name}.`);
  return value;
}

export function graphVersion() {
  return runtime().META_GRAPH_API_VERSION || "v26.0";
}

export function pageId() {
  return required("META_PAGE_ID");
}

export function adAccountId() {
  const id = required("META_AD_ACCOUNT_ID");
  return id.startsWith("act_") ? id : `act_${id}`;
}

export function hasAdAccount() {
  return Boolean(runtime().META_AD_ACCOUNT_ID);
}

function token(kind: "page" | "ads") {
  if (kind === "ads") {
    return runtime().META_AD_ACCESS_TOKEN || required("META_PAGE_ACCESS_TOKEN");
  }
  return required("META_PAGE_ACCESS_TOKEN");
}

function cleanPaging(value: unknown): GraphResponse<unknown>["paging"] {
  const paging = value as {
    cursors?: { before?: string; after?: string };
    next?: string;
  } | undefined;
  if (!paging) return undefined;
  return { cursors: paging.cursors, hasNext: Boolean(paging.next) };
}

export async function graphGet<T>(
  pathname: string,
  params: Record<string, string | number | boolean | undefined>,
  kind: "page" | "ads" = "page",
): Promise<GraphResponse<T>> {
  const safePath = pathname.replace(/^\/+/, "");
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${safePath}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token(kind)}` },
  });
  const body = (await response.json()) as {
    data?: T;
    error?: { message?: string; code?: number; error_subcode?: number; type?: string };
    paging?: unknown;
  } & T;

  if (!response.ok || body.error) {
    const code = body.error?.code ? ` (Meta code ${body.error.code})` : "";
    const subcode = body.error?.error_subcode
      ? `, subcode ${body.error.error_subcode}`
      : "";
    throw new Error(`${body.error?.message || `Meta request failed with HTTP ${response.status}`}${code}${subcode}`);
  }

  const data = (Object.prototype.hasOwnProperty.call(body, "data") ? body.data : body) as T;
  return { data, paging: cleanPaging(body.paging) };
}

export function connectionConfig() {
  return {
    graphApiVersion: graphVersion(),
    pageConfigured: Boolean(runtime().META_PAGE_ID && runtime().META_PAGE_ACCESS_TOKEN),
    adAccountConfigured: Boolean(runtime().META_AD_ACCOUNT_ID),
    adTokenConfigured: Boolean(runtime().META_AD_ACCESS_TOKEN),
  };
}
