import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(SERVER_DIR, ".env");
const TOKEN_CACHE_PATH = path.join(SERVER_DIR, ".tokens.json");
const REDIRECT_URI = "http://127.0.0.1:3455/callback/";
const SCOPES = "user.info.basic,user.info.profile,user.info.stats,video.list";

function parseEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const values = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

function requireValue(values, key) {
  const value = values[key]?.trim();
  if (!value || value.startsWith("replace_with_")) {
    throw new Error(`Fill ${key} in ${ENV_PATH} before running OAuth.`);
  }
  return value;
}

function updateEnv(updates) {
  let text = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf8") : "";
  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    text = pattern.test(text)
      ? text.replace(pattern, line)
      : `${text}${text.endsWith("\n") || !text ? "" : "\n"}${line}\n`;
  }
  fs.writeFileSync(ENV_PATH, text, { mode: 0o600 });
  if (fs.existsSync(TOKEN_CACHE_PATH)) fs.unlinkSync(TOKEN_CACHE_PATH);
}

function openBrowser(url) {
  if (process.platform === "win32") {
    execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url], () => {});
    return;
  }
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  execFile(command, [url], () => {});
}

async function exchangeCode({ clientKey, clientSecret, code, codeVerifier }) {
  const body = new URLSearchParams({
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  });
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    throw new Error(payload.error_description || payload.message || payload.error || `Token exchange failed with HTTP ${response.status}`);
  }
  return payload;
}

const env = parseEnv(ENV_PATH);
const clientKey = requireValue(env, "TIKTOK_CLIENT_KEY");
const clientSecret = requireValue(env, "TIKTOK_CLIENT_SECRET");
const state = crypto.randomBytes(32).toString("hex");
const codeVerifier = crypto.randomBytes(64).toString("base64url");
const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("hex");
const authorizationUrl = new URL("https://www.tiktok.com/v2/auth/authorize/");
authorizationUrl.search = new URLSearchParams({
  client_key: clientKey,
  response_type: "code",
  scope: SCOPES,
  redirect_uri: REDIRECT_URI,
  state,
  code_challenge: codeChallenge,
  code_challenge_method: "S256",
  disable_auto_auth: "1",
}).toString();

let finished = false;
const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url || "/", REDIRECT_URI);
  if (requestUrl.pathname !== "/callback/") {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  if (finished) {
    response.writeHead(409, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("This authorization attempt has already completed.");
    return;
  }
  finished = true;

  try {
    const returnedState = requestUrl.searchParams.get("state");
    if (!returnedState || !crypto.timingSafeEqual(Buffer.from(returnedState), Buffer.from(state))) {
      throw new Error("OAuth state mismatch. Authorization was rejected for safety.");
    }
    const oauthError = requestUrl.searchParams.get("error");
    if (oauthError) throw new Error(requestUrl.searchParams.get("error_description") || oauthError);
    const code = requestUrl.searchParams.get("code");
    if (!code) throw new Error("TikTok callback did not contain an authorization code.");

    const tokens = await exchangeCode({ clientKey, clientSecret, code, codeVerifier });
    const now = Date.now();
    updateEnv({
      TIKTOK_ACCESS_TOKEN: tokens.access_token,
      TIKTOK_REFRESH_TOKEN: tokens.refresh_token,
      TIKTOK_ACCESS_TOKEN_EXPIRES_AT: new Date(now + Number(tokens.expires_in) * 1000).toISOString(),
      TIKTOK_REFRESH_TOKEN_EXPIRES_AT: new Date(now + Number(tokens.refresh_expires_in) * 1000).toISOString(),
      TIKTOK_OPEN_ID: tokens.open_id || "",
      TIKTOK_SCOPES: tokens.scope || SCOPES,
      TIKTOK_REDIRECT_URI: REDIRECT_URI,
    });

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end("<!doctype html><meta charset=utf-8><title>TikTok connected</title><h1>TikTok connected</h1><p>Tokens were saved locally. You may close this tab and return to Codex.</p>");
    process.stdout.write("TikTok authorization succeeded. Tokens were saved to the ignored .env file.\n");
    setTimeout(() => server.close(), 100);
  } catch (error) {
    response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><meta charset=utf-8><title>TikTok authorization failed</title><h1>Authorization failed</h1><p>${String(error.message).replace(/[&<>"']/g, "")}</p>`);
    process.stderr.write(`TikTok authorization failed: ${error.message}\n`);
    setTimeout(() => server.close(), 100);
  }
});

server.listen(3455, "127.0.0.1", () => {
  process.stdout.write("Waiting for TikTok authorization at http://127.0.0.1:3455/callback/\n");
  process.stdout.write("Your browser should open. If it does not, copy this URL into the browser:\n");
  process.stdout.write(`${authorizationUrl.toString()}\n`);
  openBrowser(authorizationUrl.toString());
});

const timeout = setTimeout(() => {
  if (!finished) {
    process.stderr.write("Authorization timed out after five minutes. Run npm.cmd run oauth:login again.\n");
    server.close();
  }
}, 5 * 60 * 1000);
timeout.unref();
