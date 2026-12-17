# Follow-screen videos

Three vertical end cards: facebook.mp4, tiktok.mp4 and youtube.mp4. The user-supplied button footage is composited directly with its audio and page logo. Green backgrounds are keyed out, and the black background surrounding the YouTube bar is removed. The TikTok video uses the single-follow segment from approximately 3.8–7.05 seconds. Each exported video lasts exactly 3.6 seconds; the source animation speed is adjusted to fit.

These are opaque 1080 x 1920 MP4s. The logo, handle and animation are within the conservative Facebook key-content rectangle (x=65–1015, y=269–1248); preview in each target app because overlays and crops vary by device and platform. The footage is taken from the user's supplied videos; their titles alone do not verify reuse licensing.

To rebuild, run node render-follow-screens.mjs from the workspace root. The original supplied videos must be present in the Downloads paths listed in that script. Chrome records in real time, with variable frame timing; a final encoding pass is needed to make the exported duration exactly 3.6 seconds.
