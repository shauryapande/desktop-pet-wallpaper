const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WardrobeEngine = require('../src/core/wardrobe-engine');
const SurfaceBuilder = require('../src/core/surfaces');
const { PetStateMachine, STATES } = require('../src/core/state-machine');

const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'wardrobe', 'manifest.json'), 'utf8')
);
const benchFile = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'wardrobe', 'benches.json'), 'utf8')
);

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('WardrobeEngine builds valid default loadout matching manifest', () => {
  const loadout = WardrobeEngine.buildDefaultLoadout(manifest);
  assert.equal(loadout.top_outfit.id, 'cable_knit_sweater');
  assert.equal(loadout.top_outfit.color, '#EAE0CF');
  assert.equal(loadout.scarf_accessory.id, 'knit_scarf');
  assert.equal(loadout.scarf_accessory.color, '#B85442');
});

test('WardrobeEngine supports modular mix-and-match and custom color tinting', () => {
  let loadout = WardrobeEngine.buildDefaultLoadout(manifest);
  loadout = WardrobeEngine.updateSlot(manifest, loadout, 'top_outfit', {
    id: 'oversized_hoodie',
    color: '#6b7fa3',
  });
  loadout = WardrobeEngine.updateSlot(manifest, loadout, 'scarf_accessory', {
    id: 'none',
  });
  assert.equal(loadout.top_outfit.id, 'oversized_hoodie');
  assert.equal(loadout.top_outfit.color, '#6B7FA3');
  assert.equal(loadout.scarf_accessory.id, 'none');
  assert.equal(loadout.scarf_accessory.color, null);

  // Invalid colors fall back safely
  const sanitized = WardrobeEngine.sanitizeLoadout(manifest, {
    top_outfit: { id: 'hooded_raincoat', color: 'not-a-color' },
    bottoms: { id: 'unknown_item', color: '#112233' },
  });
  assert.equal(sanitized.top_outfit.id, 'hooded_raincoat');
  assert.equal(sanitized.top_outfit.color, '#F2C95D');
  assert.equal(sanitized.bottoms.id, 'dark_leggings');
  assert.equal(sanitized.bottoms.color, '#112233');
});

test('WardrobeEngine shadeHex lightens and darkens safely', () => {
  const base = '#8BA48C';
  const lighter = WardrobeEngine.shadeHex(base, 0.25);
  const darker = WardrobeEngine.shadeHex(base, -0.25);
  assert.ok(WardrobeEngine.isValidHex(lighter));
  assert.ok(WardrobeEngine.isValidHex(darker));
  assert.notEqual(lighter, base);
  assert.notEqual(darker, base);
});

test('WardrobeEngine randomizeLoadout stays valid across 50 rolls', () => {
  const rng = seededRng(42);
  for (let i = 0; i < 50; i++) {
    const loadout = WardrobeEngine.randomizeLoadout(manifest, rng);
    for (const slot of Object.keys(manifest.slots)) {
      const item = WardrobeEngine.findSlotItem(manifest, slot, loadout[slot].id);
      assert.ok(item, `Expected valid item for slot ${slot}`);
      if (item.tintable) {
        assert.ok(WardrobeEngine.isValidHex(loadout[slot].color));
      } else {
        assert.equal(loadout[slot].color, null);
      }
    }
  }
});

test('SurfaceBuilder includes floor, corners, wallpaper benches, and valid open windows', () => {
  const surfaces = SurfaceBuilder.buildSurfaces({
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    benches: benchFile.benches,
    windows: [
      { hwnd: 101, title: 'Code', left: 100, top: 180, right: 1100, bottom: 900 },
      { hwnd: 102, title: 'TooNarrow', left: 50, top: 200, right: 100, bottom: 500 },
      { hwnd: 103, title: 'TooHigh', left: 100, top: 10, right: 800, bottom: 500 },
    ],
  });

  assert.ok(surfaces.some((s) => s.kind === 'floor'));
  assert.equal(surfaces.filter((s) => s.kind === 'corner').length, 4);
  assert.equal(surfaces.filter((s) => s.kind === 'bench').length, benchFile.benches.length + 2);
  const winSurfaces = surfaces.filter((s) => s.kind === 'window');
  assert.equal(winSurfaces.length, 1);
  assert.equal(winSurfaces[0].id, 'win_101');
});

test('PetStateMachine climbs UP and steps DOWN using random ladder or home stairs', () => {
  const surfaces = [
    { id: 'floor', kind: 'floor', x1: 0, x2: 1280, y: 720 },
    { id: 'upper', kind: 'bench', x1: 400, x2: 650, y: 260 },
  ];

  const seenStyles = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const pet = new PetStateMachine({ x: 180, y: 720, rng: seededRng(seed) });
    pet.commandGoToKind(surfaces, 'bench', true);
    let snap = pet.getSnapshot();
    for (let step = 0; step < 120 && snap.state !== STATES.CLIMB; step++) {
      snap = pet.update(0.05, surfaces);
    }
    if (snap.state === STATES.CLIMB) {
      seenStyles.add(snap.climbStyle);
    }
  }
  assert.ok(seenStyles.has('ladder'), 'Expected ladder climbing to occur');
  assert.ok(seenStyles.has('stairs'), 'Expected home staircase climbing to occur');

  // Verify descending from upper perch randomly uses fly, ladder, or home stairs
  const downStyles = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const descPet = new PetStateMachine({ x: 500, y: 260, rng: seededRng(seed) });
    descPet.surfaceId = 'upper';
    descPet.surfaceKind = 'bench';
    descPet.commandGoToKind(surfaces, 'floor', true);
    let dSnap = descPet.getSnapshot();
    for (let step = 0; step < 120 && dSnap.state !== STATES.CLIMB && dSnap.state !== STATES.FLY; step++) {
      dSnap = descPet.update(0.05, surfaces);
    }
    if (dSnap.state === STATES.FLY) downStyles.add('fly');
    else if (dSnap.state === STATES.CLIMB) downStyles.add(dSnap.climbStyle);
    for (let step = 0; step < 360 && dSnap.groundY !== 720; step++) {
      dSnap = descPet.update(0.05, surfaces);
    }
    assert.equal(dSnap.groundY, 720);
  }
  assert.ok(downStyles.has('fly'), 'Expected flying descent to occur');
  assert.ok(downStyles.has('ladder') || downStyles.has('stairs'), 'Expected ladder or stair descent to occur');
});

test('PetStateMachine triggers visible disturbed reaction then walks away to a new spot', () => {
  const surfaces = SurfaceBuilder.buildSurfaces({
    workArea: { x: 0, y: 0, width: 1280, height: 720 },
    benches: benchFile.benches,
    windows: [{ hwnd: 1, title: 'Browser', left: 200, top: 220, right: 900, bottom: 680 }],
  });

  const pet = new PetStateMachine({
    x: 300,
    y: 720,
    rng: seededRng(7),
  });

  pet.disturb(surfaces);
  let snap = pet.getSnapshot();
  assert.equal(snap.state, STATES.DISTURBED);
  assert.equal(snap.expression, 'disturbed_pout');
  assert.equal(snap.puffFx, true);
  assert.equal(snap.fleeing, true);
  assert.equal(snap.disturbedCount, 1);

  // Advance through disturbed pause into fleeing walk
  for (let i = 0; i < 40; i++) {
    snap = pet.update(0.05, surfaces);
  }
  assert.ok(
    Math.hypot(snap.x - 300, snap.groundY - 720) > 60,
    `Expected character to move away after disturbance, got (${snap.x}, ${snap.groundY})`
  );
});

test('PetStateMachine drops safely to nearest surface when window disappears', () => {
  const withWin = SurfaceBuilder.buildSurfaces({
    workArea: { x: 0, y: 0, width: 1280, height: 720 },
    windows: [{ hwnd: 55, title: 'Notes', left: 200, top: 260, right: 700, bottom: 600 }],
  });
  const withoutWin = SurfaceBuilder.buildSurfaces({
    workArea: { x: 0, y: 0, width: 1280, height: 720 },
    windows: [],
  });

  const pet = new PetStateMachine({ x: 600, y: 260, rng: seededRng(9) });
  pet.surfaceId = 'win_55';
  pet.surfaceKind = 'window';
  pet.state = STATES.SIT;

  // Window closes -> falls and lands softly on the taskbar floor
  let snap = pet.update(0.05, withoutWin);
  assert.equal(snap.state, STATES.FALL);

  for (let i = 0; i < 60; i++) {
    snap = pet.update(0.05, withoutWin);
  }
  assert.equal(snap.groundY, 720);
  assert.equal(snap.surfaceKind, 'floor');
  assert.equal(snap.state, STATES.SIT);
});

test('PetStateMachine keeps disturbed reaction visible while airborne and uses stairs on diagonal climbs', () => {
  const narrowSurfaces = [
    { id: 'floor', kind: 'floor', x1: 0, x2: 1280, y: 720 },
    { id: 'win_a', kind: 'window', x1: 120, x2: 260, y: 420 },
    { id: 'win_b', kind: 'window', x1: 720, x2: 960, y: 200 },
  ];

  // Diagonal ("hypotenuse") climb from narrow elevated ledge MUST use 'stairs' (NO moving hands!)
  const pet = new PetStateMachine({ x: 190, y: 420, rng: seededRng(2) });
  pet.surfaceId = 'win_a';
  pet.surfaceKind = 'window';
  pet.state = STATES.SIT;
  pet.target = { x: 840, y: 200, surfaceId: 'win_b', surfaceKind: 'window', thenSit: true, climbStyle: 'ladder' };
  pet.state = STATES.WALK;
  pet.stateDuration = 30;
  let snap = pet.getSnapshot();
  for (let i = 0; i < 60 && snap.state === STATES.WALK; i++) {
    snap = pet.update(0.05, narrowSurfaces);
  }
  assert.equal(snap.state, STATES.CLIMB, 'Expected climb instead of falling off narrow ledge');
  assert.equal(snap.climbStyle, 'stairs', 'Diagonal hypotenuse climb must use stairs so hands stay still');

  // Disturbing while airborne keeps DISTURBED + puffFx visible across frames
  pet.disturb(narrowSurfaces);
  for (let i = 0; i < 6; i++) {
    snap = pet.update(0.05, narrowSurfaces);
    assert.equal(snap.state, STATES.DISTURBED);
    assert.equal(snap.puffFx, true);
  }
});

test('WardrobeEngine seasonal + time-of-day outfits and Pomodoro focus reminder work', () => {
  // Night always switches to pajamas regardless of season
  assert.equal(WardrobeEngine.getTimeOfDayLoadout(manifest, 22, 11).top_outfit.id, 'starry_pajama_top');
  // Winter (Dec = 11) daytime: cozy cable-knit sweater
  assert.equal(WardrobeEngine.getTimeOfDayLoadout(manifest, 10, 11).top_outfit.id, 'cable_knit_sweater');
  // Spring (Apr = 3) daytime: sage oversized hoodie
  assert.equal(WardrobeEngine.getTimeOfDayLoadout(manifest, 10, 3).top_outfit.id, 'oversized_hoodie');
  // Monsoon / Rainy (Jul = 6) daytime: yellow hooded raincoat
  assert.equal(WardrobeEngine.getTimeOfDayLoadout(manifest, 10, 6).top_outfit.id, 'hooded_raincoat');
  // Autumn (Oct = 9) daytime: warm knit sweater
  assert.equal(WardrobeEngine.getTimeOfDayLoadout(manifest, 10, 9).top_outfit.id, 'cable_knit_sweater');

  const surfaces = [{ id: 'floor', kind: 'floor', x1: 0, x2: 1280, y: 720 }];
  const pet = new PetStateMachine({ x: 400, y: 720, staySeated: true, pomodoroMinutes: 25, rng: seededRng(4) });
  pet.pomodoroRemaining = 0.04;
  const snap = pet.update(0.05, surfaces);
  assert.equal(snap.expression, 'excited');
  assert.ok(snap.thought && snap.thought.includes('25 min'));
});

test('PetStateMachine stays at spot with randomized sit/stand pattern and shows periodic thoughts', () => {
  const surfaces = [{ id: 'floor', kind: 'floor', x1: 0, x2: 1280, y: 720 }];
  const pet = new PetStateMachine({
    x: 400,
    y: 720,
    staySeated: true,
    messagesEnabled: true,
    messages: ['Hello!', 'Sip some water~'],
    rng: seededRng(11),
  });
  pet.state = STATES.SIT;
  pet.stateDuration = 3;

  const seenStates = new Set([pet.getSnapshot().state]);
  const seenExpressions = new Set([pet.getSnapshot().expression]);
  let snap = pet.getSnapshot();
  // Simulate 60 full seconds undisturbed
  for (let i = 0; i < 1200; i++) {
    snap = pet.update(0.05, surfaces);
    assert.ok(snap.state === STATES.SIT || snap.state === STATES.IDLE);
    assert.equal(snap.x, 400);
    seenStates.add(snap.state);
    seenExpressions.add(snap.expression);
  }
  assert.ok(seenStates.has(STATES.SIT) && seenStates.has(STATES.IDLE), 'Expected randomized sit/stand pattern');
  assert.ok(seenExpressions.size >= 2, 'Expected expressions to cycle gently over time');

  // Verify periodic thought bubble triggers and clears after ~5.5s
  const shown = pet.triggerThought();
  assert.ok(shown === 'Hello!' || shown === 'Sip some water~');
  assert.equal(pet.getSnapshot().thought, shown);
  for (let i = 0; i < 120; i++) {
    snap = pet.update(0.05, surfaces);
  }
  assert.equal(snap.thought, null);

  // Disturbing her immediately wakes her up to move away!
  pet.disturb(surfaces);
  assert.equal(pet.getSnapshot().state, STATES.DISTURBED);
});

test('PetStateMachine clamps FALL safely even if y starts below floor', () => {
  const surfaces = [{ id: 'floor', kind: 'floor', x1: 0, x2: 1280, y: 720 }];
  const pet = new PetStateMachine({ x: 500, y: 900, rng: seededRng(5) });
  pet.state = STATES.FALL;
  const snap = pet.update(0.05, surfaces);
  assert.equal(snap.groundY, 720);
  assert.equal(snap.state, STATES.SIT);
});

test('CharacterRenderer draws all outfits and poses without throwing', () => {
  const CharacterRenderer = require('../src/renderer/character-renderer');
  const noop = () => {};
  const fakeCtx = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'fillStyle' || prop === 'strokeStyle' || prop === 'lineWidth' || prop === 'lineJoin' || prop === 'lineCap') {
          return undefined;
        }
        return noop;
      },
      set: () => true,
    }
  );

  const states = ['idle', 'walk', 'climb', 'fly', 'sit', 'disturbed', 'dragged'];
  for (const state of states) {
    const loadout = WardrobeEngine.randomizeLoadout(manifest, seededRng(state.length));
    CharacterRenderer.drawCharacter(fakeCtx, {
      x: 100,
      y: 180,
      scale: 1,
      facing: state === 'walk' ? -1 : 1,
      state,
      climbStyle: 'ladder',
      time: 1.25,
      expression: state === 'disturbed' ? 'disturbed_pout' : 'smile',
      puffFx: state === 'disturbed',
      isBlinking: state === 'idle',
      loadout,
    });
  }
  const expressions = [
    'smile', 'happy_grin', 'wink', 'curious', 'shy',
    'sleepy', 'yawn', 'excited', 'surprised', 'disturbed_pout',
  ];
  for (const expr of expressions) {
    CharacterRenderer.drawCharacter(fakeCtx, {
      x: 100,
      y: 180,
      scale: 1,
      facing: 1,
      state: 'idle',
      time: 0.75,
      expression: expr,
      puffFx: expr === 'disturbed_pout',
      isBlinking: false,
      loadout: WardrobeEngine.buildDefaultLoadout(manifest),
    });
  }
  CharacterRenderer.drawClimbStructure(fakeCtx, {
    state: 'climb',
    climbStyle: 'ladder',
    climbStartX: 100,
    climbStartY: 400,
    climbEndX: 100,
    climbEndY: 160,
  });
  CharacterRenderer.drawClimbStructure(fakeCtx, {
    state: 'climb',
    climbStyle: 'stairs',
    climbStartX: 100,
    climbStartY: 160,
    climbEndX: 320,
    climbEndY: 420,
  });
});
