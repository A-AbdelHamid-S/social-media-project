# Meow YouTube Analytics connection

Local, read-only YouTube Analytics MCP server for Windows. It requests only `yt-analytics.readonly` and `youtube.readonly`. Refresh tokens are encrypted for the current Windows user using DPAPI. The client JSON is stored separately and should be treated as sensitive. Neither file belongs in Git or chat.

1. Download the Desktop OAuth client JSON from Google Auth Platform and save it in this directory as `client.json`. Keep the file private.
2. Run `npm.cmd run login` from this directory. Open the URL printed in the terminal and choose the channel. Review the permissions on Google's page. The local callback saves the tokens encrypted as `token.dpapi`.
3. Start a new Codex session configured to run `node server.mjs` with this directory as its working directory. Ask it to use `youtube_channel` first to verify the channel identity. The analytics reports use the currently authorized channel.

OAuth apps in testing may require periodic reauthorization. The server has not been tested against a live channel yet. API availability and data thresholds vary; Google does not provide every Studio insight through the Analytics API. Review or remove authorization at https://myaccount.google.com/connections.
