(async function () {
  const canvas = document.getElementById('pet-canvas');
  const ctx = canvas.getContext('2d');

  const api = window.desktopPetAPI;
  const initial = await api.getInitialState();

  let manifest = initial.manifest;
  let settings = initial.settings;
  let benches = initial.benches || [];
  let rawWindows = initial.windows || [];
  let workArea = initial.workArea || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  let cachedSurfaces = [];

  function localWorkArea() {
    return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function localWindows() {
    return rawWindows.map((w) => ({
      hwnd: w.hwnd,
      title: w.title,
      left: w.left - workArea.x,
      top: w.top - workArea.y,
      right: w.right - workArea.x,
      bottom: w.bottom - workArea.y,
    }));
  }

  function rebuildSurfaces() {
    cachedSurfaces = window.SurfaceBuilder.buildSurfaces({
      workArea: localWorkArea(),
      windows: settings.perchOnWindows ? localWindows() : [],
      benches,
      minLedgeWidth: 90,
    });
    return cachedSurfaces;
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildSurfaces();
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  const pet = new window.PetStateMachine.PetStateMachine({
    x: Math.round(window.innerWidth * 0.65),
    y: window.innerHeight,
    walkSpeed: 96,
    fleeSpeed: 195,
    staySeated: settings.staySeated !== false,
    messagesEnabled: settings.messagesEnabled !== false,
    messages: Array.isArray(settings.messages) ? settings.messages : [],
  });

  // Start by climbing autonomously to an upper perch/corner so roaming feels lively right away!
  const elevatedStart = cachedSurfaces.filter((s) => s.y < window.innerHeight - 120);
  if (elevatedStart.length > 0) {
    pet.commandGoToKind(elevatedStart, elevatedStart[0].kind, true);
  } else {
    pet.commandGoToKind(cachedSurfaces, 'corner', true);
  }

  let isOverPet = false;
  let isDragging = false;
  let dragStartPos = null;
  let grabOffsetY = 0;
  let movedDuringDrag = false;
  let lastPointerTime = performance.now();

  function hitTestPet(mx, my) {
    const snap = pet.getSnapshot();
    const s = settings.scale || 1;
    const halfW = 38 * s;
    const height = 122 * s;
    return (
      mx >= snap.x - halfW &&
      mx <= snap.x + halfW &&
      my >= snap.y - height &&
      my <= snap.y + 8 * s
    );
  }

  function setIgnoreMouse(ignore) {
    if (api && typeof api.setIgnoreMouseEvents === 'function') {
      api.setIgnoreMouseEvents(ignore);
    }
  }

  function finishDrag(mx, my) {
    if (!isDragging) return;
    isDragging = false;
    if (!movedDuringDrag) {
      // Quick click/poke -> trigger clear disturbed reaction directly (works even in mid-air!)
      pet.disturb(cachedSurfaces);
    } else {
      pet.endDrag(cachedSurfaces);
    }
    if (mx === null || my === null || !hitTestPet(mx, my)) {
      isOverPet = false;
      setIgnoreMouse(true);
    }
  }

  window.addEventListener('mousemove', (e) => {
    const mx = e.clientX;
    const my = e.clientY;
    const now = performance.now();
    const dt = (now - lastPointerTime) / 1000;
    lastPointerTime = now;

    if (isDragging) {
      if ((e.buttons & 1) === 0) {
        finishDrag(mx, my);
        return;
      }
      if (dragStartPos && Math.hypot(mx - dragStartPos.x, my - dragStartPos.y) > 6) {
        if (!movedDuringDrag) {
          movedDuringDrag = true;
          pet.startDrag();
        }
      }
      if (movedDuringDrag) {
        pet.moveDrag(mx, my + grabOffsetY, dt);
      }
      return;
    }

    const hit = hitTestPet(mx, my);
    if (hit !== isOverPet) {
      isOverPet = hit;
      setIgnoreMouse(!hit);
      document.body.style.cursor = hit ? 'pointer' : 'default';
    }
  });

  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (!hitTestPet(e.clientX, e.clientY)) return;

    isDragging = true;
    movedDuringDrag = false;
    dragStartPos = { x: e.clientX, y: e.clientY };
    grabOffsetY = pet.getSnapshot().y - e.clientY;
    lastPointerTime = performance.now();
    setIgnoreMouse(false);
  });

  window.addEventListener('mouseup', (e) => {
    finishDrag(e.clientX, e.clientY);
  });

  window.addEventListener('blur', () => {
    finishDrag(null, null);
  });

  window.addEventListener('contextmenu', (e) => {
    if (hitTestPet(e.clientX, e.clientY)) {
      e.preventDefault();
      api.showContextMenu();
    }
  });

  // Lightweight synthesized Web Audio cues (zero external files, zero idle CPU!)
  let audioCtx = null;
  let lastStepSoundAt = 0;
  let wasFlyingSound = false;

  function syncAudioLifecycle() {
    if (!audioCtx) return;
    if (!settings.soundEnabled && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }

  function ensureRunningAudioCtx() {
    if (!settings.soundEnabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    // Never schedule oscillators against a frozen/suspended clock
    return audioCtx.state === 'running' ? audioCtx : null;
  }

  function playClimbCue(style) {
    const ac = ensureRunningAudioCtx();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    if (style === 'ladder') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(290 + Math.random() * 45, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.065);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155 + Math.random() * 25, t);
      osc.frequency.exponentialRampToValueAtTime(62, t + 0.085);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    }
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  function playFlyWhoosh() {
    const ac = ensureRunningAudioCtx();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.35);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.035, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  api.onStateUpdated((next) => {
    if (next.manifest) manifest = next.manifest;
    if (next.settings) {
      settings = next.settings;
      pet.staySeated = settings.staySeated !== false;
      pet.messagesEnabled = settings.messagesEnabled !== false;
      pet.messages = Array.isArray(settings.messages) ? settings.messages : [];
    }
    if (Array.isArray(next.benches)) benches = next.benches;
    if (next.workArea) workArea = next.workArea;
    rebuildSurfaces();
    syncAudioLifecycle();
  });

  api.onWindowsUpdated((nextWins) => {
    rawWindows = Array.isArray(nextWins) ? nextWins : [];
    rebuildSurfaces();
  });

  api.onCommand(({ cmd }) => {
    if (cmd === 'disturb') pet.disturb(cachedSurfaces);
    else if (cmd === 'show-thought') pet.triggerThought();
    else if (cmd === 'sit-corner') pet.commandGoToKind(cachedSurfaces, 'corner', true);
    else if (cmd === 'sit-window') pet.commandGoToKind(cachedSurfaces, 'window', true);
    else if (cmd === 'sit-bench') pet.commandGoToKind(cachedSurfaces, 'bench', true);
    else if (cmd === 'walk') pet.commandGoToKind(cachedSurfaces, 'floor', false);
  });

  // Debug hook for automated smoke test verification
  window.__petDebug = {
    getSnapshot: () => pet.getSnapshot(),
    disturb: () => pet.disturb(cachedSurfaces),
    getSurfaces: () => cachedSurfaces,
  };

  let lastFrame = performance.now();
  let lastDraw = 0;

  function drawBenchGuides(surfaces) {
    if (!settings.showBenchMarkers) return;
    ctx.save();
    for (const s of surfaces) {
      if (s.kind !== 'bench' && s.kind !== 'window') continue;
      ctx.strokeStyle = s.kind === 'bench' ? 'rgba(184, 84, 66, 0.78)' : 'rgba(94, 139, 138, 0.55)';
      ctx.lineWidth = s.kind === 'bench' ? 3 : 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y);
      ctx.lineTo(s.x2, s.y);
      ctx.stroke();

      if (s.kind === 'bench') {
        ctx.fillStyle = 'rgba(74, 53, 42, 0.85)';
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText(s.label, s.x1 + 4, s.y - 6);
      }
    }
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    const snap = pet.update(dt, cachedSurfaces);

    if (settings.soundEnabled) {
      if (snap.state === 'climb') {
        const intervalMs = snap.climbStyle === 'ladder' ? 270 : 320;
        if (now - lastStepSoundAt >= intervalMs) {
          lastStepSoundAt = now;
          playClimbCue(snap.climbStyle);
        }
      }
      if (snap.state === 'fly' && !wasFlyingSound) {
        playFlyWhoosh();
      }
    }
    wasFlyingSound = snap.state === 'fly';

    // Adaptive FPS for low battery usage: ~18 FPS when idle/sitting, 60 FPS when moving/reacting
    const isCalm = snap.state === 'idle' || snap.state === 'sit';
    const minFrameGap = isCalm ? 54 : 0;
    if (now - lastDraw >= minFrameGap) {
      lastDraw = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      drawBenchGuides(cachedSurfaces);
      // Stairs & ladder stay invisible by default unless the user opts to show them
      if (settings.showClimbStructures && window.CharacterRenderer.drawClimbStructure) {
        window.CharacterRenderer.drawClimbStructure(ctx, snap);
      }

      window.CharacterRenderer.drawCharacter(ctx, {
        x: snap.x,
        y: snap.y,
        scale: settings.scale || 1,
        facing: snap.facing,
        state: snap.state,
        climbStyle: snap.climbStyle,
        facingAway: snap.state === 'climb' && snap.climbEndY < snap.climbStartY,
        time: now / 1000,
        expression: snap.expression,
        isBlinking: snap.isBlinking,
        puffFx: snap.puffFx,
        fleeing: snap.fleeing,
        dragTilt: snap.dragTilt,
        loadout: settings.loadout,
      });

      if (snap.thought && window.CharacterRenderer.drawThoughtBubble) {
        window.CharacterRenderer.drawThoughtBubble(
          ctx,
          snap.x,
          snap.y,
          snap.thought,
          settings.scale || 1,
          now / 1000
        );
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
