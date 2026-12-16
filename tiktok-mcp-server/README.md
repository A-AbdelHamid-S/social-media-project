# TikTok Analytics MCP

Local, read-only MCP server for the TikTok account already authorized through Login Kit. It exposes profile statistics and public-video engagement metrics to Codex without exposing OAuth credentials as tool output.

## 1. Install

From `G:\web-dev\fbMeme\tiktok-mcp-server`:

```powershell
npm.cmd install
Copy-Item .env.example .env
```

Use `npm.cmd` on this machine because the PowerShell execution policy blocks `npm.ps1`.

## 2. Fill `.env`

Open `.env` and fill the values copied from the protected n8n/TikTok OAuth setup:

- `TIKTOK_CLIENT_KEY`
- `TIKTOK_CLIENT_SECRET`
- `TIKTOK_ACCESS_TOKEN`
- `TIKTOK_REFRESH_TOKEN`
- preferably both expiry timestamps and `TIKTOK_OPEN_ID`

Do not send those values in chat. The required scopes are already listed in the template. If the OAuth token was issued before all four scopes were requested, reauthorize TikTok and use the new token response.

The server first uses `.env`, then writes refreshed credentials to ignored `.tokens.json`. Delete `.tokens.json` if you intentionally replace the credentials in `.env`.

## 3. Validate

For a fresh TikTok login without n8n, first enable Desktop Login Kit and register exactly `http://127.0.0.1:3455/callback/`, then run:

```powershell
npm.cmd run oauth:login
```

Approve all four permissions in the browser. The helper validates OAuth state, uses TikTok Desktop PKCE, exchanges the one-time code, and writes the tokens directly to the ignored `.env` file.

Then validate:

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run test:config
```

The smoke test starts the MCP protocol and confirms all five tools are advertised. The config test checks required values and timestamp formatting without calling TikTok. A live connection is tested after Codex loads the MCP by calling `tiktok_connection_status`.

## 4. Codex connection

The repository contains `.codex/config.toml` configured to start this server over stdio. Close and reopen the project, or start a new Codex session, after installing dependencies and filling `.env`. Existing sessions do not dynamically gain newly configured MCP tools.

Verify locally:

```powershell
codex mcp list
```

Then ask Codex:

```text
Use tiktok_connection_status, then summarize my recent TikTok performance.
```

## Tools

- `tiktok_connection_status`
- `tiktok_get_profile`
- `tiktok_list_videos`
- `tiktok_get_video_details`
- `tiktok_get_analytics_summary`

All tools are read-only. The API only provides public profile totals and public-video views, likes, comments, and shares; it does not provide native TikTok Studio metrics such as audience demographics, traffic sources, retention, or watch time.

## Troubleshooting

- `Missing TIKTOK_...`: fill `.env`, not `.env.example`.
- Scope error: reauthorize with `user.info.basic,user.info.profile,user.info.stats,video.list`.
- Redirect mismatch: the authorization request and token exchange must use exactly `https://n8n.digi-x.site/webhook/tiktok-oauth`.
- Refresh failure: retrieve the current refresh token from n8n, replace `.env`, delete `.tokens.json`, and restart Codex.
- No tools in Codex: ensure dependencies are installed, run the two validation commands, and begin a new Codex session.
