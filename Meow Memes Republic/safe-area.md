# Facebook Reel safe area

The user wants full 9:16 images with important decorations and main elements inside the safe area while the rest of the image remains fully rendered. The user clarified that the red-shaded area of their reference represents the safe area. The supplied image has no visible coordinate labels or complete frame context, so its precise bounds cannot be measured reliably from the displayed image alone. Do not claim the numbers below were measured from it.

## Reserve space for text

When composing a reel background, plan for the actual title and character labels as well as the platform safe area. Reserve a clear, low-detail region **inside** the usable area for the text; do not place a portrait, faces, signs, or other story-critical details behind it. Arrange those details in a separate visible region, with enough room for the intended text box and a comfortable gap. Keep the surrounding scene fully rendered; do not bake the text, a colored mask, or safe-area lines into the background unless requested. Check the composition with a representative title and character overlays in the target-app preview, and adjust their placement or the background if they overlap.

The principal's office example shows why: a title across the upper center can cover the school portrait even when both are within the shaded safe area. Safe placement alone does not prevent text from obscuring important details.

## Practical starting guide

[Meta's Facebook Reels image ad guide](https://en-gb.facebook.com/business/ads-guide/update/image/facebook-facebook-reels?locale=en_GB) advises leaving approximately 14% at the top, 35% at the bottom, and 6% at each side free of text, logos and other key creative elements. This is **ad placement guidance**, used here as a conservative design starting point for organic Facebook Reels, not a guarantee for all placements or devices. Verify with the current preview and the user's own full-size template if available.

For a 1080 × 1920 frame, with origin at top left, these percentages yield approximate edges:

| Edge | Margin | Key-content boundary |
| --- | ---: | ---: |
| Left | 65 px (6%) | x ≥ 65 |
| Right | 65 px (6%) | x ≤ 1015 |
| Top | 269 px (14%) | y ≥ 269 |
| Bottom | 672 px (35%) | y ≤ 1248 |

The resulting rectangle is approximately 950 × 979 px; values are rounded. For width W and height H, scale boundaries as x = 0.06W to 0.94W and y = 0.14H to 0.65H. At 1440 × 2560 this is roughly x=86–1354, y=358–1664. Keep essential details comfortably inside, but fill all margins with the continuing environment. A large object or room may extend beyond the rectangle; keep its key recognizable parts and story-relevant details inside. This is a composition target, not a crop or blank-frame instruction.

If the user supplies a complete template with interpretable bounds, use its boundaries for the requested placement; document any material conflict with the ad guide rather than silently replacing the user's reference. Different placements, captions and devices may obscure different regions. Check Facebook's current in-app preview; use separate checks for Instagram, TikTok or YouTube rather than assuming identical safe zones.
