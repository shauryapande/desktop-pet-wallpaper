/**
 * Modular mix-and-match wardrobe engine and color-tint utilities.
 * Works identically in Node.js (tests / main process) and browser renderers.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WardrobeEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

  function isValidHex(color) {
    return typeof color === 'string' && HEX_COLOR_RE.test(color.trim());
  }

  function normalizeHex(color, fallback) {
    if (isValidHex(color)) {
      return color.trim().toUpperCase();
    }
    return isValidHex(fallback) ? fallback.trim().toUpperCase() : '#CCCCCC';
  }

  function hexToRgb(hex) {
    const clean = normalizeHex(hex, '#CCCCCC').slice(1);
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }

  function shadeHex(hex, factor) {
    const { r, g, b } = hexToRgb(hex);
    if (factor >= 0) {
      return rgbToHex(
        r + (255 - r) * factor,
        g + (255 - g) * factor,
        b + (255 - b) * factor
      );
    }
    const mult = 1 + factor;
    return rgbToHex(r * mult, g * mult, b * mult);
  }

  function getSlotItems(manifest, slotName) {
    if (!manifest || !manifest.slots || !Array.isArray(manifest.slots[slotName])) {
      return [];
    }
    return manifest.slots[slotName];
  }

  function findSlotItem(manifest, slotName, itemId) {
    const items = getSlotItems(manifest, slotName);
    return items.find((item) => item.id === itemId) || items[0] || null;
  }

  function buildDefaultLoadout(manifest) {
    const loadout = {};
    const slotNames = Object.keys((manifest && manifest.slots) || {});
    for (const slot of slotNames) {
      const preferred = manifest.defaultLoadout && manifest.defaultLoadout[slot];
      const item = findSlotItem(manifest, slot, preferred && preferred.id);
      if (item) {
        loadout[slot] = {
          id: item.id,
          color: item.tintable
            ? normalizeHex(preferred && preferred.color, item.defaultColor)
            : null,
        };
      }
    }
    return loadout;
  }

  function sanitizeLoadout(manifest, candidate) {
    const base = buildDefaultLoadout(manifest);
    if (!candidate || typeof candidate !== 'object') {
      return base;
    }
    for (const slot of Object.keys(base)) {
      const entry = candidate[slot];
      if (!entry || typeof entry !== 'object') continue;
      const item = findSlotItem(manifest, slot, entry.id);
      if (!item) continue;
      base[slot] = {
        id: item.id,
        color: item.tintable
          ? normalizeHex(entry.color, item.defaultColor)
          : null,
      };
    }
    return base;
  }

  function updateSlot(manifest, currentLoadout, slotName, patch) {
    const safe = sanitizeLoadout(manifest, currentLoadout);
    if (!manifest || !manifest.slots || !manifest.slots[slotName]) {
      return safe;
    }
    const existing = safe[slotName] || {};
    const nextId = patch && patch.id !== undefined ? patch.id : existing.id;
    const item = findSlotItem(manifest, slotName, nextId);
    if (!item) return safe;
    const nextColor =
      patch && patch.color !== undefined
        ? patch.color
        : patch && patch.id !== undefined && patch.id !== existing.id
          ? item.defaultColor
          : existing.color;
    safe[slotName] = {
      id: item.id,
      color: item.tintable ? normalizeHex(nextColor, item.defaultColor) : null,
    };
    return safe;
  }

  const COLOR_SWATCHES = [
    '#EAE0CF',
    '#8BA48C',
    '#F2C95D',
    '#CBBBE0',
    '#B85442',
    '#5E8B8A',
    '#D98A9C',
    '#6B7FA3',
    '#3F3B3A',
    '#8B5E3C',
  ];

  function randomizeLoadout(manifest, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const result = {};
    for (const slot of Object.keys((manifest && manifest.slots) || {})) {
      const items = getSlotItems(manifest, slot);
      if (!items.length) continue;
      const item = items[Math.floor(rand() * items.length) % items.length];
      const useDefault = rand() < 0.45;
      const pickedColor = useDefault
        ? item.defaultColor
        : COLOR_SWATCHES[Math.floor(rand() * COLOR_SWATCHES.length) % COLOR_SWATCHES.length];
      result[slot] = {
        id: item.id,
        color: item.tintable ? normalizeHex(pickedColor, item.defaultColor) : null,
      };
    }
    return result;
  }

  function getTimeOfDayLoadout(manifest, hour, month) {
    const now = new Date();
    const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : now.getHours();
    const m = Number.isFinite(month) ? ((month % 12) + 12) % 12 : now.getMonth(); // 0=Jan..11=Dec

    // Night (21:00–05:59): always Sleepy Pajamas
    if (h >= 21 || h < 6) {
      return sanitizeLoadout(manifest, {
        top_outfit: { id: 'starry_pajama_top', color: '#CBBBE0' },
        bottoms: { id: 'pajama_pants', color: '#CBBBE0' },
        shoes: { id: 'fluffy_slippers', color: '#EFE5D1' },
        scarf_accessory: { id: 'none', color: null },
      });
    }
    // Daytime seasonal outfits!
    // Winter (Dec–Feb): Cozy cable-knit sweater + terracotta scarf + boots
    if (m === 11 || m === 0 || m === 1) {
      return buildDefaultLoadout(manifest);
    }
    // Spring (Mar–May): Fresh sage oversized hoodie + pleated skirt + sneakers
    if (m >= 2 && m <= 4) {
      return sanitizeLoadout(manifest, {
        top_outfit: { id: 'oversized_hoodie', color: '#8BA48C' },
        bottoms: { id: 'pleated_skirt', color: '#454246' },
        shoes: { id: 'sneakers', color: '#A58A70' },
        scarf_accessory: { id: 'neck_headphones', color: '#5B4F4A' },
      });
    }
    // Monsoon / Rainy season (Jun–Sep): Sunny raincoat + rain boots
    if (m >= 5 && m <= 8) {
      return sanitizeLoadout(manifest, {
        top_outfit: { id: 'hooded_raincoat', color: '#F2C95D' },
        bottoms: { id: 'dark_leggings', color: '#3F3B3A' },
        shoes: { id: 'rain_boots', color: '#5E8B8A' },
        scarf_accessory: { id: 'none', color: null },
      });
    }
    // Autumn (Oct–Nov): Warm dusty-rust knit sweater + boots
    return sanitizeLoadout(manifest, {
      top_outfit: { id: 'cable_knit_sweater', color: '#D49A7A' },
      bottoms: { id: 'dark_leggings', color: '#3F3B3A' },
      shoes: { id: 'winter_boots', color: '#8B5E3C' },
      scarf_accessory: { id: 'knit_scarf', color: '#8C4D3B' },
    });
  }

  return {
    COLOR_SWATCHES,
    isValidHex,
    normalizeHex,
    hexToRgb,
    rgbToHex,
    shadeHex,
    getSlotItems,
    findSlotItem,
    buildDefaultLoadout,
    sanitizeLoadout,
    updateSlot,
    randomizeLoadout,
    getTimeOfDayLoadout,
  };
});
