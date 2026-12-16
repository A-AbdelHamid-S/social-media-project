---
name: meow-transparent-items
description: Generate or edit isolated item images with genuinely transparent backgrounds for Meow Memes Republic video compositing.
---

# Meow transparent items

For an item or prop intended as a reusable overlay, generate or edit the requested item using the available image generation tool with transparent background enabled. Generate the image when requested, not just a prompt. Use user-supplied references for the object's identity, shape, detail, angle, and style; distinguish an edit target from appearance references and preserve requested details.

- Make the object complete and clearly visible with useful transparent padding; avoid cropping or accidental extra objects. Match the requested view and realism to the intended scene, and do not invent text, logos, characters, or accessories.
- Request actual alpha transparency, not a white, green, or checkerboard backdrop. Prefer PNG with alpha when available; preserve transparency and report the actual format. Do not add a baked-in background or ground shadow unless requested; preserve shadows that are part of the item itself.
- Inspect output for a complete silhouette, edges, transparency, and unwanted artifacts; verify the alpha channel when feasible. If true transparency or the requested format cannot be verified or produced, say so and do not misrepresent a simulated background as transparency.
- Use a reasonable object size and framing unless the user specifies exact dimensions. The reel safe area applies when placing the item into a scene, not as a requirement to make the standalone item 9:16.