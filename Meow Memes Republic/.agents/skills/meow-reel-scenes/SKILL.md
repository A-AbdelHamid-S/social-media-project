---
name: meow-reel-scenes
description: Create or edit Meow Memes Republic vertical reel backgrounds, including Egyptian rooms and streets, with reference-matched camera framing and safe-area composition.
---

# Meow reel scenes

For a Meow Memes Republic room, home, street, or other reel background, read the project [safe-area guide](../../../safe-area.md), then use the available built-in image generation tool. Generate the image when requested, not just a prompt. The user's current instructions override defaults. The examples are reference examples, not mandatory scene content.

- Default to a full-bleed, portrait 9:16 scene for reels; aim for 1080 × 1920 delivery when the tool supports it, or use a proportional 9:16 output and report the actual dimensions. Do not claim exact dimensions or safe placement unless checked.
- Compose important furniture, decor, focal action, text, and other story-critical elements inside the guide's conservative key-content rectangle. The rest of the frame remains a complete, natural continuation of the scene: no empty bars, blank margins, mask, red overlay, or visible safe-area lines unless asked. Keep important elements comfortably away from boundaries; interface overlays and cropping vary.
- Make settings feel authentic and lived-in Egyptian when the user asks for an Egyptian home or street, using supplied references for architecture, furnishings, materials, and details. Do not assume one neighborhood, class, era, palette, or lighting for every scene.
- Identify the role of each supplied reference. Match camera position, height, angle, perspective, viewing direction, and framing to the designated camera reference; use Egyptian home/street references for setting and decor. Do not copy unwanted subjects or overlays merely because they appear in a camera reference. If references conflict, prioritize the user's explicit directions and ask only when the conflict blocks the composition.
- The shared examples show photorealistic vertical interiors and an exterior; warmth, exact furnishings, green screens, signs, and framing are example-specific rather than permanent defaults. Follow the current request.
- Inspect the generated image for the requested camera and composition. A generative model does not guarantee pixel-exact positioning or canvas dimensions; check actual output and safe-area placement when tools allow, revise if necessary, and disclose unverified limits. Preview the final reel in the target app; UI and placement crops differ.

## Saving and learning from each image

- Before creating a reel image, read the [reel image log](../../../assets/reels-images/README.md) for relevant examples and lessons. Apply lessons only where they fit the current request.
- Save each finished reel image in `assets/reels-images/` with a descriptive, content-specific filename. Give revisions distinct descriptive names unless the user asks to replace a file.
- After each image, update the image log with its filename, subject, reference roles, requested composition and text, and any verified observations, user feedback, or unresolved issues. Record uncertainty honestly; do not present inferred preferences or unverified details as facts. Update this skill when a recurring preference or broadly useful lesson is established.
- Inspect requested Arabic lettering character by character, including dots and diacritics. Image generation can retain a misspelling through multiple edits; do not claim a correction succeeded without verifying it, and log any unresolved error.
- For requested Arabic alphabet posters, check the supplied sequence for missing or repeated letters as well as letter shapes; a past classroom image duplicated غ in place of ع. Use the user's supplied wording and sequence, and verify the final image rather than assuming a generated correction worked.

## Editing and recurring production needs

- For the current playground reel, use `assets/playground-reel-realistic.png` as the latest scene reference. The user prefers the candid, realistic look and ground-level composition of the original reel reference over a polished, artificial-looking render. The supplied seaside playground informs the setting and colorful equipment; the reel reference informs the arrangement (swings left, slide and tower right, low play area in front). Keep the physical Arabic banner reading «ملاهي المياو» and space for characters unless the user requests changes. These details apply to this playground, not every future reel.
- For revisions to an existing image, use it as the edit target. Change the requested elements and preserve its existing atmosphere, composition, decor, lighting, and other details unless the user asks to change them. Carry forward earlier accepted choices across revisions; do not reintroduce removed objects or lose the safe-area composition. For several references, identify which provides camera, decor, lighting, individual objects, or characters.
- For multiple views of the same location, carry over its recognizable colors, furnishings and atmosphere while changing the requested viewpoint or door state; the user has requested matching classroom and corridor views for a continuous scene.
- When a TV is intended for a flat 2D video overlay, arrange the room and camera so the entire screen is plainly visible, large enough to use, and straight-on or nearly straight-on with minimal perspective distortion. Keep its rectangular screen within the safe area and leave it unobstructed. Use a clean green placeholder if requested; do not add a green screen to every TV by default. Arrange seating and camera to satisfy the scene where possible; identify a genuine geometry conflict instead of silently compromising the overlay.
- When the user asks for space for characters to enter or walk, leave usable foreground floor and size or arrange furniture accordingly, while keeping the rest of the room furnished and visually natural rather than empty.
- When matching a lighting reference, replicate the requested light source, direction and mood without adding unwanted sources; if a window is meant to show night, make the darkness outside visibly clear. Match individual decor items, placements, and exact supplied text only when requested.
- When compositing several reference characters into a family photo, include each requested character, keep them recognizable and large enough within the frame, and place the photo where specified. If exact text or small identities are unclear in the result, say so.
- For door or shadow staging, preserve the requested door opening, viewpoint and sightlines; place shadows on the specified side of the doorway with the requested number, identity and pose, and make the light and shadow relationship physically coherent. Make the hall visible when the request requires it.

