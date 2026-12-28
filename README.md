<p align="center">
  <img src="assets/icon.png" width="120" alt="Maya Logo" />
</p>

# Maya — Walking Girl Desktop Pet

An interactive Windows desktop pet and live wallpaper featuring **Maya**, a custom-designed cartoon girl who stays on your desktop wallpaper, alternates sitting/standing in a natural randomized pattern, reacts to cursor hovers (closes each eye when hovered, says *"Don't touch please"* when hovering her lips), climbs stairs/ladders or glides down, and supports **modular mix-and-match outfits with live color tinting**.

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

### Option A: Packaged Windows App (recommended)
Build or run the standalone Windows executables generated in `dist/`:
- `dist/WalkingGirl-Setup-1.0.0.exe` — NSIS installer (adds desktop & Start Menu shortcuts)
- `dist/WalkingGirl-Portable-1.0.0.exe` — Single-file portable app (no install needed)

To launch automatically when you switch on your PC, turn on **Launch on Windows Startup** from the system tray menu or inside the **Wardrobe Customizer**.

### Option B: Run from source
```bash
npm install
npm start
```

### Controls & Behavior
- **Full-screen roaming:** Walks across the desktop floor and can move anywhere — bottom corners, **upper-left & upper-right corners**, **mid-screen perches**, **open app windows**, and custom wallpaper benches.
- **Climbing & flying:** When going **up**, she randomly climbs an invisible **ladder** or **home staircase** with soft synthesized Web Audio footstep/rung sounds. When going **down**, she randomly glides down (**flying effect**) or steps down silently/softly on stairs/ladder. (Toggle *Show visible stairs / ladder* anytime in the tray menu or Wardrobe Customizer.)
- **Click / Poke her:** Triggers a visible startled/pouting **disturbed** reaction with a puff mark, then she moves away to a new spot.
- **Drag & Drop:** Carry her anywhere and drop her onto a corner, window top edge, or wallpaper bench.
- **Right-click her** (or click the **system tray icon**): Open the **Wardrobe Customizer** to mix-and-match outfits, tint colors, preview every pose (*Walk*, *Sit*, *Ladder*, *Stairs*, *Fly*, *Disturb*), resize her, toggle sounds, or enable Windows startup launch.
- **Battery friendly:** Uses adaptive frame throttling (~18 FPS while sitting/idle, 60 FPS while moving/reacting) and lightweight 3.5-second window-ledge scanning.

### Custom Wallpaper Benches
Edit [`wardrobe/benches.json`](wardrobe/benches.json) to define normalized `(xRatio, yRatio, widthRatio)` ledges that match benches or empty spaces drawn in your wallpaper. Turn on **Show Wallpaper Bench Guides** from the tray menu or Wardrobe Customizer to preview them directly on screen.

## Testing & Building

```bash
npm run check   # Syntax-check all JS files
npm test        # Unit tests for state machine, climbing/flying, surfaces, wardrobe engine & renderer
npx electron . --smoke-test   # Launch overlay + wardrobe UI and verify zero errors
npm run dist    # Build Windows portable .exe and NSIS installer in dist/
```

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the layer stack, state machine, and Win32 window-ledge detection design.
