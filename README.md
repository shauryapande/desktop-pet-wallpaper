# Desktop Pet Wallpaper

An interactive desktop companion and live wallpaper featuring a custom-designed cartoon girl who walks around your desktop, perches anywhere (screen corners, open app windows, or wallpaper benches), reacts visibly when disturbed, and supports **modular mix-and-match outfits with color tinting**.

## Character Concept

![Character Concept Sheet](assets/concepts/character_concept_sheet.jpg)

- **Design:** Small, expressive 2D cartoon girl with long flowing chestnut hair, cozy woolen knitwear, and a draped scarf.
- **Core Poses:** Walking, sitting/perching (for window edges, screen corners, and wallpaper benches), and a "disturbed" reaction pose (pouting with a puff mark when bothered).

## Wardrobe Inspiration

![Outfit Wardrobe Sheet](assets/concepts/outfit_wardrobe_sheet.jpg)

While the illustration above shows four complete look inspirations (*Cozy Knit*, *Casual Hoodie*, *Rainy Day*, and *Sleepy Pajamas*), the app uses a **modular mix-and-match + color-tinting system** so users can combine tops, bottoms, shoes, and scarves/accessories and tint them to match their mood.

## Planned Features

- **Free Desktop Roaming:** Walks smoothly across the screen and settles on screen corners, the top edges of open application windows, or designated empty spots/benches in the wallpaper.
- **Disturbed Reactions:** Clicking, dragging, or interrupting her triggers a clear startled/annoyed/pouting animation before she moves away to a new spot.
- **Modular Outfit System:**
  - Independent sprite layers: `hair_back`, `base_body`, `bottoms`, `shoes`, `top_outfit`, `head_face`, `hair_front`, `scarf_accessory`, `fx_overlay`.
  - Color tinting per layer (e.g., sweater color, scarf color, hoodie tint).
  - Starter wardrobe manifest defined in [`wardrobe/manifest.json`](wardrobe/manifest.json).

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the layer stack, state machine, and planned desktop runtime options.

## Repository Structure

```text
desktop-pet-wallpaper/
├── assets/
│   └── concepts/
│       ├── character_concept_sheet.jpg
│       └── outfit_wardrobe_sheet.jpg
├── docs/
│   └── architecture.md
├── wardrobe/
│   └── manifest.json
├── .gitignore
└── README.md
```
