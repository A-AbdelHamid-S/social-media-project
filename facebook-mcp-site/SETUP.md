# Facebook Page Analytics MCP setup

The hosted server is read-only. It uses Sites authentication for the OpenAI connection and protected runtime secrets for Meta credentials.

## Recommended durable Meta credential

For a Page and ad account owned by your Meta Business Portfolio, create a **Business System User** and generate its access token after assigning the Page and ad account to that system user. This is more suitable for unattended server-to-server analytics than repeatedly generating a Graph API Explorer user token.

Request only the permissions needed for the enabled tools:

- `pages_show_list`
- `pages_read_engagement`
- `pages_read_user_content`
- `read_insights`
- `ads_read` when ad reporting is needed

Do not grant publishing, engagement-management, or ad-management scopes to this read-only MCP.

## Hosted runtime settings

Configure these once in the Site's protected environment settings:

| Key | Secret | Purpose |
| --- | --- | --- |
| `META_GRAPH_API_VERSION` | No | Pinned Graph API version; start with the locally tested `v23.0` and upgrade deliberately |
| `META_PAGE_ID` | No | Page ID |
| `META_PAGE_ACCESS_TOKEN` | Yes | Page-capable system-user or long-lived Page token |
| `META_AD_ACCOUNT_ID` | No | Optional ID in `act_123...` form |
| `META_AD_ACCESS_TOKEN` | Yes | Optional ads-capable token; omit when the Page token also has `ads_read` |

Never paste access tokens into chat or commit them to source control.

## Reliability limits

No Facebook credential can be guaranteed forever. Meta can invalidate access when a token is revoked, an asset assignment changes, a Business/App is disabled, a required review lapses, or an API version/metric is retired. The MCP includes `meta_connection_status` so failures are visible and actionable.

## Verification sequence

1. Run `meta_connection_status`.
2. Run `get_page_overview`.
3. Run `list_page_content` with a small limit.
4. Run `get_page_insights` for a recent date range.
5. If ads are configured, run `get_ad_insights`.
6. Run `save_analytics_snapshot`, then `list_analytics_snapshots`.
