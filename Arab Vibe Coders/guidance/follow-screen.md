# Arab Vibe Coders follow-screen guidance

These are the user's stated preferences and the current implementation for this page's video end cards. Apply them to future follow-screen work unless the user asks otherwise.

- Make the screen with HTML and CSS for browser recording. The current implementation also uses JavaScript and canvas to composite the supplied video footage.
- Use a vertical 9:16 frame. Center and align the watermark, `@arabvibecoders`, and platform animation. Keep key elements within x=65–1015 and y=269–1248 on the 1080 x 1920 canvas, following the shared [conservative Facebook guide](../../Meow%20Memes%20Republic/safe-area.md). Check each target app's preview; overlays and crops vary.
- Display the handle in Arial at a medium, readable size. The current design uses bold 68 px Arial in a 1080 x 1920 canvas.
- Increase the Arab Vibe Coders watermark's opacity so it is clear. The current code strengthens partially transparent pixels by drawing it repeatedly.
- Keep the design polished and organized. Do not add “Stay Connected” or other extra text within the recorded screen.
- Use the user's supplied Facebook, TikTok, and YouTube button animations directly, including source audio, rather than replacing them with newly drawn animations. Center each below the handle and make the pointer smaller than in the previous design.
- The pointer is embedded in the source video, so the current implementation reduces the entire animation to 80% size; it does not independently resize the pointer. If a future edit needs only the pointer changed, explain this limitation and use an appropriate source edit.
- Each animation lasts 3.6 seconds, 20% longer than the previous three-second version. The full selected source segment is played at the rate needed to fit.
- The TikTok reference contains a montage; the current screen uses the single-follow segment at approximately 3.8–7.05 seconds.

## Assets and recording

The current browser screen and copies of the three source videos are in [assets/follow-web](../assets/follow-web/). Its [README](../assets/follow-web/README.md) covers local-server, playback, fullscreen, and audio-recording instructions. Run `node follow-web-server.mjs` from the workspace root and open the page through the local server, not directly as a file. The shared server script is [here](../../follow-web-server.mjs).

Current 3.6-second rendered MP4s are in [assets/follow-screens](../assets/follow-screens/); they match the current layout and duration. The older [project index](../index.html) is not the current follow-screen studio.

