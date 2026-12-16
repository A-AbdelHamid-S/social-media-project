# Meta Page Data Access

## How Codex Accesses The Page

Codex does not log in to Facebook with your personal account. Instead, local scripts read API tokens from `.env` and call Meta Graph API endpoints.

The current read-only pull script is:

```powershell
npm run meta:pull
```

It reads these environment variables:

```env
META_GRAPH_API_VERSION=v23.0
META_APP_ID=your_meta_app_id_here
META_APP_SECRET=your_meta_app_secret_here
META_PAGE_ID=your_page_id_here
META_PAGE_ACCESS_TOKEN=your_page_access_token_here
META_BUSINESS_ID=your_business_id_here
META_AD_ACCOUNT_ID=act_your_ad_account_id_here
META_AD_ACCESS_TOKEN=your_system_user_or_marketing_api_token_here
META_INCLUDE_ENGAGEMENT_FIELDS=false
META_SKIP_VIDEO_INSIGHTS=false
```

By default, Page content pulls only simple Page-owned post fields:

```text
id,message,created_time,permalink_url
```

Set `META_INCLUDE_ENGAGEMENT_FIELDS=true` only after the token can access comment, reaction, and share fields.

## What It Pulls

The script saves files into `meta-data/`:

- Page profile information.
- Page-level insight metrics for the last 28 days.
- Ad account information, if `META_AD_ACCOUNT_ID` is present.
- Ad insight metrics for the last 30 days, if the token has ad access.
- A Markdown summary for review.

## Required Permissions

For Page information and insights, the Page token usually needs:

- `pages_show_list`
- `pages_read_engagement`
- `pages_read_user_content`
- `read_insights`

For ad account data, the token usually needs:

- `ads_read`

If your ad token is different from the Page token, add it as `META_AD_ACCESS_TOKEN`.

For later publishing or scheduling, do not add these until you are ready:

- `pages_manage_posts`
- `pages_manage_engagement`

For later ad creation, do not add this until you are ready to spend money:

- `ads_management`

## Safety Rules

- Do not paste tokens into chat.
- Keep tokens only in `.env`.
- Start with read-only permissions.
- Publishing, comment replies, deletion, scheduling, and ad spend should require manual approval.
- If a token fails, regenerate it in Meta Developer tools or create a Business System User token.

## Run It

From this folder:

```powershell
npm run meta:debug
npm run meta:pull
```

If it succeeds, check the `meta-data/` folder. If it fails, the error message usually means one of:

- The token is expired.
- The Page ID is wrong.
- The token is for a user instead of the Page.
- The permission was not granted.
- The app needs App Review for that permission.
- The ad account is not assigned to the same Business/app/system user.
