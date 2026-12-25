# Architecture

## 1. Runtime Goal

Run a transparent, click-through-except-character desktop overlay (Windows first) that tracks active window rectangles so the character can:
- Walk along the taskbar, desktop floor, or designated wallpaper benches.
- Climb/jump and sit on the top edge of open application windows.
- Detect hover/click/drag events directly on the character hitbox and react immediately.

## 2. Character State Machine

| State | Trigger | Behavior |
| --- | --- | --- |
| `idle` | Timer expires or arrives at target | Subtle breathing, hair/scarf sway, blinking. |
| `walk` | Patrol timer or leaving disturbed spot | Walks left/right along valid floor or window edge. |
| `sit` | Reaches corner, window top, or wallpaper bench | Dangles legs over edge, occasional happy/sleepy blink. |
| `disturbed` | Click, double-click, or sudden drag | Plays startled/pout animation + puff mark FX, then picks a new spot and walks/runs away. |
| `dragged` | Pointer down + move | Suspended/dangling animation until released; drops back to nearest surface. |

## 3. Modular Wardrobe Layer Stack

All animation frames share a **single fixed canvas size & anchor point** (bottom-center of feet for standing/walking, hip-center for sitting) so layers stay pixel-aligned across every combination:

1. `hair_back` — Long hair behind shoulders and torso
2. `base_body` — Neutral base silhouette (arms, legs, skin tone)
3. `bottoms` — Leggings, pleated skirt, pajama pants
4. `shoes` — Winter boots, sneakers, rain boots, fluffy slippers
5. `top_outfit` — Cable-knit sweater, oversized hoodie, raincoat, pajama top
6. `head_face` — Head + swappable expression layer (`neutral`, `blink`, `smile`, `sleepy`, `disturbed_pout`)
7. `hair_front` — Bangs and side locks framing the face
8. `scarf_accessory` — Draped knitted scarf, headphones, optional hats/hairpins
9. `fx_overlay` — Disturbance puff mark, exclamation icon, sleepy "zZz"

## 4. Color Tinting

Each tintable wardrobe item is stored with a **neutral/light base texture** (or dedicated grayscale mask) and rendered with multiplicative/HSL tinting at runtime using the hex color from `wardrobe/manifest.json` or the user's picker.

- This allows unlimited colorways for sweaters, hoodies, raincoats, and scarves without duplicating artwork.
- Non-tintable details (e.g., skin tone, linework) remain untouched because linework/shading layers are separated or masked.

## 5. Window & Wallpaper Surface Detection

- **Windows overlay (Electron or Python/PyQt6):** Enumerate visible top-level window bounds (`win32gui` / Win32 `GetWindowRect` / DWM extended frame bounds) to build dynamic "ledge" surfaces.
- **Wallpaper benches:** Optional JSON list of static `(x, y, width)` anchor rects defined relative to screen resolution so she can sit on benches or empty spaces drawn in the user's wallpaper.
