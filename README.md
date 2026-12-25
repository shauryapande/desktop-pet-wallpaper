# Walking Girl — Desktop Pet Wallpaper

An interactive Windows desktop pet and live wallpaper featuring a custom-designed cartoon girl who walks around your desktop, sits anywhere (screen corners, open app windows, or wallpaper benches), reacts visibly when disturbed, and supports **modular mix-and-match outfits with live color tinting**.

## Character Concept

![Character Concept Sheet](assets/concepts/character_concept_sheet.jpg)

- **Design:** Small, expressive 2D cartoon girl with long flowing chestnut hair, cozy woolen knitwear, and a draped scarf.
- **Core Poses:** Walking, sitting/perching (window edges, screen corners, wallpaper benches), and a "disturbed" reaction pose (crossed arms, pouting, and puff mark FX before walking away).

## Wardrobe Inspiration

![Outfit Wardrobe Sheet](assets/concepts/outfit_wardrobe_sheet.jpg)

The app uses the **modular mix-and-match + color-tinting system**, allowing independent selection and hex color tinting for:
- **Top Outfit:** Cable-Knit Sweater, Oversized Hoodie, Hooded Raincoat, Starry Pajama Top
- **Bottoms:** Dark Leggings, Pleated Skirt, Pajama Pants
- **Shoes:** Winter Boots, Sneakers, Rain Boots, Fluffy Slippers
- **Accessory:** None, Knitted Scarf, Neck Headphones

## Quick Start

```bash
npm install
npm start
```

### Controls
- **Click / Poke her:** Triggers a visible startled/pouting **disturbed** reaction with a puff mark, then she walks briskly away to a new spot.
- **Drag & Drop:** Carry her anywhere and drop her onto a screen corner, the top edge of an open app window, or a wallpaper bench spot.
- **Right-click her** (or click the **system tray icon**): Open the **Wardrobe Customizer** to mix-and-match outfits, tint colors, resize her, toggle window perching, or show wallpaper bench guides.

### Custom Wallpaper Benches
Edit [`wardrobe/benches.json`](wardrobe/benches.json) to define normalized `(xRatio, yRatio, widthRatio)` ledges that match benches or empty spaces drawn in your wallpaper. Turn on **Show Wallpaper Bench Guides** from the tray menu or Wardrobe Customizer to preview them directly on screen.

## Testing & Verification

```bash
npm run check   # Syntax-check all JS files
npm test        # Unit tests for state machine, surfaces, wardrobe engine & renderer
npx electron . --smoke-test   # Launch overlay + wardrobe UI and verify zero errors
```

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the layer stack, state machine, and Win32 window-ledge detection design.
