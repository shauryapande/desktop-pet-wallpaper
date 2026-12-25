/**
 * Surface builder combining:
 * - Screen floor & bottom/top corners
 * - Open application window top edges (from Win32 scanner)
 * - Customizable wallpaper benches / empty spots
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SurfaceBuilder = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function buildSurfaces(options) {
    const workArea = options.workArea || { x: 0, y: 0, width: 1280, height: 720 };
    const windows = Array.isArray(options.windows) ? options.windows : [];
    const benches = Array.isArray(options.benches) ? options.benches : [];
    const minLedgeWidth = typeof options.minLedgeWidth === 'number' ? options.minLedgeWidth : 90;

    const minX = workArea.x;
    const maxX = workArea.x + workArea.width;
    const minY = workArea.y;
    const floorY = workArea.y + workArea.height;

    const surfaces = [
      {
        id: 'taskbar_floor',
        kind: 'floor',
        label: 'Desktop Floor',
        x1: minX,
        x2: maxX,
        y: floorY,
      },
      {
        id: 'corner_bottom_left',
        kind: 'corner',
        label: 'Bottom-Left Corner',
        x1: minX,
        x2: minX + Math.min(140, workArea.width * 0.2),
        y: floorY,
      },
      {
        id: 'corner_bottom_right',
        kind: 'corner',
        label: 'Bottom-Right Corner',
        x1: maxX - Math.min(140, workArea.width * 0.2),
        x2: maxX,
        y: floorY,
      },
      {
        id: 'corner_top_left',
        kind: 'corner',
        label: 'Upper-Left Corner',
        x1: minX + 16,
        x2: minX + Math.min(170, workArea.width * 0.2),
        y: minY + Math.max(150, Math.round(workArea.height * 0.22)),
      },
      {
        id: 'corner_top_right',
        kind: 'corner',
        label: 'Upper-Right Corner',
        x1: maxX - Math.min(170, workArea.width * 0.2),
        x2: maxX - 16,
        y: minY + Math.max(150, Math.round(workArea.height * 0.22)),
      },
      {
        id: 'mid_perch_left',
        kind: 'bench',
        label: 'Mid-Left Perch',
        x1: minX + Math.round(workArea.width * 0.14),
        x2: minX + Math.round(workArea.width * 0.3),
        y: minY + Math.round(workArea.height * 0.48),
      },
      {
        id: 'mid_perch_right',
        kind: 'bench',
        label: 'Mid-Right Perch',
        x1: minX + Math.round(workArea.width * 0.68),
        x2: minX + Math.round(workArea.width * 0.85),
        y: minY + Math.round(workArea.height * 0.42),
      },
    ];

    for (const bench of benches) {
      if (!bench || typeof bench.xRatio !== 'number' || typeof bench.yRatio !== 'number') {
        continue;
      }
      const wRatio = typeof bench.widthRatio === 'number' ? bench.widthRatio : 0.14;
      const x1 = clamp(minX + bench.xRatio * workArea.width, minX + 10, maxX - minLedgeWidth);
      const x2 = clamp(x1 + wRatio * workArea.width, x1 + minLedgeWidth, maxX - 10);
      const y = clamp(minY + bench.yRatio * workArea.height, minY + 90, floorY);
      surfaces.push({
        id: bench.id || `bench_${surfaces.length}`,
        kind: 'bench',
        label: bench.label || 'Wallpaper Bench',
        x1,
        x2,
        y,
      });
    }

    for (const win of windows) {
      if (!win || typeof win.left !== 'number' || typeof win.top !== 'number' || typeof win.right !== 'number') {
        continue;
      }
      // Keep top edges that are visibly inside the work area with headroom for the girl
      if (win.top < minY + 60 || win.top > floorY - 40) {
        continue;
      }
      const x1 = clamp(win.left + 12, minX, maxX);
      const x2 = clamp(win.right - 12, minX, maxX);
      if (x2 - x1 < minLedgeWidth) {
        continue;
      }
      surfaces.push({
        id: `win_${win.hwnd || surfaces.length}`,
        kind: 'window',
        label: win.title || 'App Window',
        x1,
        x2,
        y: win.top,
      });
    }

    return surfaces;
  }

  function pickNearestSurfaceBelow(surfaces, x, footY, toleranceY) {
    const tol = typeof toleranceY === 'number' ? toleranceY : 18;
    let best = null;
    let bestDist = Infinity;

    for (const s of surfaces) {
      if (x < s.x1 - 24 || x > s.x2 + 24) continue;
      const dy = s.y - footY;
      if (dy >= -tol && dy < bestDist) {
        bestDist = dy;
        best = s;
      }
    }

    if (best) return best;
    return surfaces.find((s) => s.kind === 'floor') || surfaces[0];
  }

  function pickSpotOnSurface(surface, pad, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const p = typeof pad === 'number' ? pad : 36;
    const lo = surface.x1 + Math.min(p, (surface.x2 - surface.x1) * 0.2);
    const hi = surface.x2 - Math.min(p, (surface.x2 - surface.x1) * 0.2);
    if (hi <= lo) {
      return { x: (surface.x1 + surface.x2) / 2, y: surface.y, surfaceId: surface.id, surfaceKind: surface.kind };
    }
    return {
      x: lo + rand() * (hi - lo),
      y: surface.y,
      surfaceId: surface.id,
      surfaceKind: surface.kind,
    };
  }

  return {
    buildSurfaces,
    pickNearestSurfaceBelow,
    pickSpotOnSurface,
  };
});
