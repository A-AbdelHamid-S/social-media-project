# Vercel live analytics operations guide

Last updated: 7 October 2026 (Africa/Cairo)

This document records the production architecture, setup, verification, and maintenance steps for the Facebook and TikTok analytics dashboard. The public app is intended to remain deployed on Vercel, while every click on **Refresh data** requests current provider data from server-side APIs.

## Production design

- The browser sends `POST /api/analytics`; credentials are never sent to client JavaScript.
- The Vercel Function requests Facebook and TikTok concurrently and returns either a full or partial result.
- Responses use `Cache-Control: no-store`, so refreshes are not served from a data cache.
- Vercel Authentication protects the website and API route from anonymous quota consumption.
- Facebook credentials remain encrypted Vercel environment variables; likes, comments, and shares are aggregated from Page post summaries.
- TikTok starts from encrypted Vercel environment variables, then stores refreshed access and refresh tokens in Upstash Redis as an AES-256-GCM encrypted envelope.
- The encryption key stays separately in Vercel as a sensitive environment variable and is never written to Redis.
- A Redis distributed lock prevents two Vercel instances from rotating the same TikTok token concurrently.
- If durable TikTok storage is missing in production, TikTok refresh fails explicitly instead of silently losing a rotated token.

TikTok access tokens expire after 24 hours. TikTok states that a refresh response can contain a different refresh token and that the new value must be stored. Vercel Functions do not provide durable process memory, and edited environment variables only affect new deployments. This is why Redis is required for reliable unattended refreshes.

## One-time Vercel setup

The project is linked as:

- Team: `coldworlds-projects-cbe1687e`
- Project: `facebook-mcp-site`
- Primary alias: `social-media-dashboard-fb-tiktok.vercel.app`

The following production environment variables must exist. Keep all token and secret values marked sensitive:

```text
META_GRAPH_API_VERSION
META_PAGE_ID
META_PAGE_ACCESS_TOKEN
TIKTOK_CLIENT_KEY
TIKTOK_CLIENT_SECRET
TIKTOK_ACCESS_TOKEN
TIKTOK_REFRESH_TOKEN
TIKTOK_ACCESS_TOKEN_EXPIRES_AT
TIKTOK_REFRESH_TOKEN_EXPIRES_AT
TIKTOK_API_BASE_URL
TIKTOK_TOKEN_ENCRYPTION_KEY
TIKTOK_TOKEN_STORE_REQUIRED=true
```

Connect one Upstash Redis database to the Production environment. Vercel then injects:

```text
UPSTASH_REDIS_REST_URL
UPSTASH_REDIS_REST_TOKEN
```

The resource used for this dashboard should be in `iad1`, matching the Vercel Function region. The free plan is enough for the token record and lock; keep automatic paid upgrades disabled unless usage requirements change.

Generate `TIKTOK_TOKEN_ENCRYPTION_KEY` as 32 cryptographically random bytes encoded with base64. Losing this key makes the stored token record unreadable; rotate it only by reconnecting TikTok or by decrypting and re-encrypting the record during a controlled migration.

Never create `NEXT_PUBLIC_` versions of any credential. Never commit `.env`, `.env.local`, `.tokens.json`, or Vercel-downloaded environment files.

## Deployment

From `facebook-mcp-site`:

```powershell
npm.cmd ci
$env:VERCEL='1'
npm.cmd run build
npx.cmd --yes vercel@latest deploy --prod --yes
```

Vercel environment changes apply only to a new deployment. Always redeploy after adding, updating, or rotating an environment variable.

## Production verification

Because Vercel Authentication is enabled, use the authenticated CLI:

```powershell
npx.cmd --yes vercel@latest curl https://social-media-dashboard-fb-tiktok.vercel.app --silent
npx.cmd --yes vercel@latest curl https://social-media-dashboard-fb-tiktok.vercel.app/api/analytics -X POST --silent
```

Verify that:

1. The page loads at the primary alias.
2. Clicking **Refresh data** reaches a success or clearly described partial-success state.
3. The JSON API reports `facebook.ok: true` and `tiktok.ok: true`.
4. Each platform includes a recent `fetchedAt` timestamp.
5. The Redis key `social-analytics:tiktok:tokens:v1` exists after TikTok first needs a token refresh.
6. A second refresh succeeds, demonstrating that the stored token can be read back.

Do not paste API responses into tickets or documents if errors could include account details. The application deliberately returns provider errors for diagnosis but never returns token values.

## Routine operation

No deployment is needed for ordinary analytics updates. Open the protected production website and click **Refresh data**. The displayed values update in the current browser session from live Facebook and TikTok responses.

Deploy again only when application code or Vercel environment configuration changes. If source control is connected to Vercel, use the production branch as the deployment source; otherwise run the production deploy command above from the linked directory.

## Token and permission maintenance

- TikTok access tokens refresh automatically near expiry. The refresh grant itself is normally valid for up to 365 days, after which the account must be authorized again.
- If TikTok reports that the refresh token is expired or revoked, run the OAuth login flow in `../tiktok-mcp-server`, then update the initial TikTok environment variables and redeploy. Do not overwrite the Redis record with older tokens.
- If Facebook reports an authorization error, renew the long-lived Page/user token, update `META_PAGE_ACCESS_TOKEN`, and redeploy.
- Preserve TikTok scopes `user.info.basic` and `video.list` and the Meta Page read/engagement permissions used by the existing collector.
- Review provider app status and permissions after any Facebook or TikTok developer-platform policy change.

## Failure behavior

- One provider can succeed while the other fails. The UI retains the previous values for the failed provider and explains the partial refresh.
- API calls have bounded timeouts, and the browser keeps existing values on timeout.
- The endpoint accepts POST only to avoid refreshes from crawlers, previews, or link checks.
- Redis failures stop TikTok token rotation rather than returning success while discarding replacement credentials.
- The dashboard shows TikTok saves as unavailable because the connected Display API does not return a reliable save-total field.

## Files maintained for this feature

| File | Purpose |
| --- | --- |
| `app/page.tsx` | Refresh UI and live-value merge behavior |
| `app/api/analytics/route.ts` | Uncached production API route |
| `lib/live-analytics.ts` | Meta/TikTok API clients and aggregation |
| `lib/tiktok-token-store.ts` | Durable token record and distributed refresh lock |
| `.env.example` | Variable names without secret values |
| `vercel.json` | Vercel build settings |
| `VERCEL_LIVE_ANALYTICS.md` | This runbook |

## Security checklist

- Keep Vercel Authentication enabled unless another authenticated access layer replaces it.
- Grant the least provider scopes required for read-only analytics.
- Keep Redis attached only to the environments that need live TikTok access.
- Keep `TIKTOK_TOKEN_ENCRYPTION_KEY` separate from Redis; the free Redis tier should contain ciphertext only.
- Mark production credentials sensitive in Vercel.
- Rotate immediately if a token appears in logs, source control, screenshots, or chat.
- Periodically review Vercel project members and Upstash access.

## Production completion record

Completed and verified on 7 October 2026 (Africa/Cairo):

- Provisioned `social-analytics-token-store` on the free Upstash plan in `iad1`, connected only to Production, with automatic paid upgrades disabled.
- Added all Meta, TikTok, encryption, and token-store enforcement variables to Vercel Production. Sensitive values were sent through process stdin and were not written to repository files or command output.
- Generated a dedicated 256-bit encryption key and stored it separately as the sensitive `TIKTOK_TOKEN_ENCRYPTION_KEY` Vercel variable.
- Deployed successfully with Node.js 24, Next.js 16, and Vercel Authentication enabled.
- Assigned `social-media-dashboard-fb-tiktok.vercel.app` to the verified production deployment.
- Verified the protected page returns HTTP 200.
- Verified two live refreshes, including a second read after TikTok token rotation and Redis persistence.
- Verified Redis stores an `aes-256-gcm` version 1 ciphertext envelope with no plaintext `accessToken` or `refreshToken` fields.
- Final live check succeeded for both platforms: Facebook reported 20,810 followers and 68 posts; TikTok reported 868 followers and 41 videos. These values are expected to change on future refreshes.

### Refresh-control visibility update

Verified on 7 October 2026 (Africa/Cairo):

- Confirmed all production aliases contained the original refresh control in their server-rendered HTML; the reported problem was visibility/interaction rather than an absent route or stale alias.
- Replaced the low-contrast control with a prominent blue **Refresh live data** button that spans the available width on mobile.
- Added one automatic live refresh when the dashboard opens, so an ordinary page visit retrieves current provider data without requiring VS Code or a manual first click.
- Added a 60-second per-tab session cache. Reloading the same tab shortly after a successful refresh restores those recent values without duplicating Facebook and TikTok traffic; the manual button always requests a new live refresh.
- Rebuilt, redeployed, and reassigned the permanent alias.
- Verified the permanent page contains the new button and loading status, and verified both live providers again. The check returned 20,831 Facebook followers and 868 TikTok followers.
