# Browser follow screens

From the workspace root, run:

    node follow-web-server.mjs

Keep that terminal open. In Chrome or Edge, open this project's assets/follow-web/index.html via http://127.0.0.1:8765/ (not file://), choose a platform, then press Play. Use Full screen for recording, then click the video or press Space to start or replay; Escape exits full screen. The controls sit outside the video frame. Use a screen recorder configured to capture system audio if you want the source video's sound.

The original supplied videos are copied beside the page. Their footage is keyed and scaled for display. Because the cursor is embedded in that footage, the entire animation is scaled down to make the cursor smaller. TikTok uses the single-follow segment (about 3.8–7.05 s). The Arab watermark is drawn repeatedly to strengthen partially transparent pixels. Reels overlays vary, so check the result in the target app.


Each platform plays for 3.6 seconds. On the 1080 x 1920 canvas, the logo, handle and animation fit inside the conservative Facebook key-content rectangle (x=65–1015, y=269–1248). Preview separately on each platform because its overlays can differ.
