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
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env first.`);
  }
  return value;
}

async function graphGet(pathname, params) {
  const graphVersion = process.env.META_GRAPH_API_VERSION || "v23.0";
  const url = new URL(`https://graph.facebook.com/${graphVersion}/${pathname}`);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url);
  const data = await response.json();

  if (!response.ok) {
    const message = data?.error?.message || `Graph API request failed with HTTP ${response.status}`;
    const code = data?.error?.code ? ` code ${data.error.code}` : "";
    throw new Error(`${message}${code}`);
  }

  return data;
}

function printCheck(label, ok) {
  console.log(`${ok ? "OK" : "MISSING"} ${label}`);
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const appId = requiredEnv("META_APP_ID");
  const appSecret = requiredEnv("META_APP_SECRET");
  const pageToken = requiredEnv("META_PAGE_ACCESS_TOKEN");
  const pageId = requiredEnv("META_PAGE_ID");
  const appAccessToken = `${appId}|${appSecret}`;

  console.log("Checking Page token identity...");
  const me = await graphGet("me", {
    fields: "id,name",
    access_token: pageToken,
  });
  console.log(`Token identity: ${me.name} (${me.id})`);
  printCheck(`Token identity matches META_PAGE_ID (${pageId})`, me.id === pageId);

  console.log("");
  console.log("Inspecting token scopes...");
  const debug = await graphGet("debug_token", {
    input_token: pageToken,
    access_token: appAccessToken,
  });

  const data = debug.data ?? {};
  const scopes = new Set(data.scopes ?? []);
  const granularScopes = data.granular_scopes ?? [];
  const requiredScopes = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_read_user_content",
    "read_insights",
  ];

  console.log(`App ID: ${data.app_id ?? "N/A"}`);
  console.log(`Type: ${data.type ?? "N/A"}`);
  console.log(`Valid: ${data.is_valid ?? "N/A"}`);
  console.log(`Expires at: ${data.expires_at ? new Date(data.expires_at * 1000).toISOString() : "N/A"}`);
  console.log("");

  for (const scope of requiredScopes) {
    const hasScope = scopes.has(scope) || granularScopes.some((item) => item.scope === scope);
    printCheck(scope, hasScope);
  }

  console.log("");
  console.log("Available scopes:");
  for (const scope of [...scopes].sort()) {
    console.log(`- ${scope}`);
  }

  if (granularScopes.length) {
    console.log("");
    console.log("Granular scopes:");
    for (const item of granularScopes) {
      const targets = item.target_ids?.join(", ") || "all/unspecified";
      console.log(`- ${item.scope}: ${targets}`);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

