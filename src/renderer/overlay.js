(async function () {
  const canvas = document.getElementById('pet-canvas');
  const ctx = canvas.getContext('2d');
  const micMuteBtn = document.getElementById('mic-mute-btn');

  const api = window.desktopPetAPI;
  const initial = await api.getInitialState();

  let manifest = initial.manifest;
  let settings = initial.settings;
  let benches = initial.benches || [];
  let rawWindows = initial.windows || [];
  let workArea = initial.workArea || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  let cachedSurfaces = [];
  let pausedForFullscreen = false;
  let editBenchesMode = false;
  let draggingBenchIdx = -1;
  let benchDragOffsetX = 0;
  let benchDragOffsetY = 0;

  // Eye & lip hover interaction state
  let hoverLeftEye = false;
  let hoverRightEye = false;
  let hoverLips = false;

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
    // Cap DPR at 1.5 so high-DPI / basic laptops keep transparent overlay buffers lean
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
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
    propMode: settings.propMode || 'auto',
    pomodoroMinutes: Number.isFinite(settings.pomodoroMinutes) ? settings.pomodoroMinutes : 0,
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

  function syncMicPill() {
    if (!micMuteBtn) return;
    const muted = settings.micMuted !== false;
    const petName = settings.petName || 'Maya';
    micMuteBtn.classList.toggle('muted', muted);
    micMuteBtn.classList.toggle('listening', !muted);
    micMuteBtn.textContent = muted ? `🔇 ${petName} Muted` : `🎙️ ${petName} Listening`;
    micMuteBtn.title = muted
      ? `${petName} is muted and not listening. Click to unmute.`
      : `${petName} mic ready (local voice model not attached yet). Click to mute.`;
  }
  syncMicPill();

  if (micMuteBtn) {
    micMuteBtn.addEventListener('mouseenter', () => {
      setIgnoreMouse(false);
    });
    micMuteBtn.addEventListener('mouseleave', () => {
      if (!isOverPet && !isDragging && !editBenchesMode) {
        setIgnoreMouse(true);
      }
    });
    micMuteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextMuted = !(settings.micMuted !== false);
      settings.micMuted = nextMuted;
      syncMicPill();
      api.saveSettings({ micMuted: nextMuted });
      pet.triggerThought(
        nextMuted
          ? 'Muted — not listening.'
          : `${settings.petName || 'Maya'} ready! (Local voice model coming soon)`
      );
    });
  }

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

  function updateFaceHoverZones(mx, my) {
    hoverLeftEye = false;
    hoverRightEye = false;
    hoverLips = false;

    const snap = pet.getSnapshot();
    // Skip face hover zones when back-facing on upward climbs or while dragged
    const facingAway = snap.state === 'climb' && snap.climbEndY < snap.climbStartY;
    if (facingAway || snap.state === 'dragged' || editBenchesMode) return;

    const s = settings.scale || 1;
    const torsoBaseY = snap.state === 'sit' ? -26 : -44;
    const headY = torsoBaseY - 38;
    // Transform pointer into character's local flipped space
    const lx = ((mx - snap.x) / s) * snap.facing;
    const ly = (my - snap.y) / s;

    if (Math.hypot(lx - -9.5, ly - (headY + 1.5)) <= 7.8) {
      hoverLeftEye = true;
    } else if (Math.hypot(lx - 10.5, ly - (headY + 1.5)) <= 7.8) {
      hoverRightEye = true;
    } else if (Math.hypot(lx - 0.5, ly - (headY + 11.2)) <= 8.5) {
      hoverLips = true;
    }
  }

  function hitTestBench(mx, my) {
    if (!editBenchesMode) return -1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < benches.length; i++) {
      const b = benches[i];
      const x1 = b.xRatio * w;
      const x2 = x1 + (b.widthRatio || 0.14) * w;
      const y = b.yRatio * h;
      if (mx >= x1 && mx <= x2 && Math.abs(my - y) <= 14) {
        return i;
      }
    }
    return -1;
  }

  function setIgnoreMouse(ignore) {
    if (api && typeof api.setIgnoreMouseEvents === 'function') {
      api.setIgnoreMouseEvents(editBenchesMode ? false : ignore);
    }
  }

  function finishDrag(mx, my) {
    if (draggingBenchIdx !== -1) {
      draggingBenchIdx = -1;
      if (api.saveBenches) api.saveBenches(benches);
      rebuildSurfaces();
      return;
    }
    if (!isDragging) return;
    isDragging = false;
    if (!movedDuringDrag) {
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

    if (draggingBenchIdx !== -1) {
      const b = benches[draggingBenchIdx];
      b.xRatio = Math.max(0.02, Math.min(0.88, (mx - benchDragOffsetX) / window.innerWidth));
      b.yRatio = Math.max(0.12, Math.min(0.96, (my - benchDragOffsetY) / window.innerHeight));
      rebuildSurfaces();
      return;
    }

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
    if (hit) {
      updateFaceHoverZones(mx, my);
    } else {
      hoverLeftEye = false;
      hoverRightEye = false;
      hoverLips = false;
    }

    if (editBenchesMode) {
      const bh = hitTestBench(mx, my);
      document.body.style.cursor = bh !== -1 ? 'grab' : hit ? 'pointer' : 'crosshair';
      return;
    }

    if (hit !== isOverPet) {
      isOverPet = hit;
      setIgnoreMouse(!hit);
      document.body.style.cursor = hit ? 'pointer' : 'default';
    }
  });

  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (editBenchesMode) {
      const bi = hitTestBench(e.clientX, e.clientY);
      if (bi !== -1) {
        draggingBenchIdx = bi;
        benchDragOffsetX = e.clientX - benches[bi].xRatio * window.innerWidth;
        benchDragOffsetY = e.clientY - benches[bi].yRatio * window.innerHeight;
        document.body.style.cursor = 'grabbing';
        return;
      }
    }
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

  // Lightweight synthesized Web Audio cues
  let audioCtx = null;
  let lastStepSoundAt = 0;
  let wasFlyingSound = false;

  function syncAudioLifecycle() {
    if (!audioCtx) return;
    if ((!settings.soundEnabled || pausedForFullscreen) && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }

  function ensureRunningAudioCtx() {
    if (!settings.soundEnabled || pausedForFullscreen) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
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
      pet.propMode = settings.propMode || 'auto';
      const nextPomo = Number.isFinite(settings.pomodoroMinutes) ? settings.pomodoroMinutes : 0;
      if (nextPomo !== pet.pomodoroMinutes) pet.setPomodoroMinutes(nextPomo);
      syncMicPill();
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

  if (api.onFullscreenChanged) {
    api.onFullscreenChanged((active) => {
      pausedForFullscreen = Boolean(settings.pauseOnFullscreen && active);
      syncAudioLifecycle();
    });
  }

  api.onCommand(({ cmd }) => {
    if (cmd === 'disturb') pet.disturb(cachedSurfaces);
    else if (cmd === 'show-thought') pet.triggerThought();
    else if (cmd === 'sit-corner') pet.commandGoToKind(cachedSurfaces, 'corner', true);
    else if (cmd === 'sit-window') pet.commandGoToKind(cachedSurfaces, 'window', true);
    else if (cmd === 'sit-bench') pet.commandGoToKind(cachedSurfaces, 'bench', true);
    else if (cmd === 'walk') pet.commandGoToKind(cachedSurfaces, 'floor', false);
    else if (cmd === 'toggle-edit-benches') {
      editBenchesMode = !editBenchesMode;
      setIgnoreMouse(!editBenchesMode);
      if (!editBenchesMode && api.saveBenches) {
        api.saveBenches(benches);
      }
    }
  });

  window.__petDebug = {
    getSnapshot: () => pet.getSnapshot(),
    disturb: () => pet.disturb(cachedSurfaces),
    getSurfaces: () => cachedSurfaces,
  };

  let lastFrame = performance.now();
  let lastDraw = 0;

  function drawBenchGuides(surfaces) {
    if (!settings.showBenchMarkers && !editBenchesMode) return;
    ctx.save();
    for (const s of surfaces) {
      if (s.kind !== 'bench' && s.kind !== 'window') continue;
      ctx.strokeStyle =
        editBenchesMode && s.kind === 'bench'
          ? 'rgba(184, 84, 66, 0.95)'
          : s.kind === 'bench'
            ? 'rgba(184, 84, 66, 0.78)'
            : 'rgba(94, 139, 138, 0.55)';
      ctx.lineWidth = editBenchesMode && s.kind === 'bench' ? 6 : s.kind === 'bench' ? 3 : 2;
      ctx.setLineDash(editBenchesMode ? [] : [7, 5]);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y);
      ctx.lineTo(s.x2, s.y);
      ctx.stroke();

      if (s.kind === 'bench') {
        ctx.fillStyle = 'rgba(74, 53, 42, 0.9)';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText(editBenchesMode ? `${s.label} (drag me!)` : s.label, s.x1 + 4, s.y - 8);
      }
    }
    if (editBenchesMode) {
      ctx.fillStyle = 'rgba(74, 53, 42, 0.85)';
      ctx.fillRect(16, 16, 360, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('Bench Edit Mode: Drag benches anywhere. Toggle off in Wardrobe.', 28, 36);
    }
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    // Auto-pause rendering & animation when a fullscreen game/app is active
    if (pausedForFullscreen && settings.pauseOnFullscreen) {
      requestAnimationFrame(frame);
      return;
    }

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

    // Low-spec laptop friendly adaptive frame rate:
    // ~12 FPS when calm (idle/sit), ~30 FPS when moving/climbing/flying (60 FPS during active dragging/hover)
    const isCalm = snap.state === 'idle' || snap.state === 'sit';
    const isActivePointer = isDragging || hoverLeftEye || hoverRightEye || hoverLips || editBenchesMode;
    const minFrameGap = isActivePointer ? 16 : isCalm ? 82 : 32;
    if (now - lastDraw >= minFrameGap) {
      lastDraw = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      drawBenchGuides(cachedSurfaces);
      if (settings.showClimbStructures && window.CharacterRenderer.drawClimbStructure) {
        window.CharacterRenderer.drawClimbStructure(ctx, snap);
      }

      const activeExpr = hoverLips ? 'shy' : snap.expression;
      window.CharacterRenderer.drawCharacter(ctx, {
        x: snap.x,
        y: snap.y,
        scale: settings.scale || 1,
        facing: snap.facing,
        state: snap.state,
        climbStyle: snap.climbStyle,
        facingAway: snap.state === 'climb' && snap.climbEndY < snap.climbStartY,
        time: now / 1000,
        expression: activeExpr,
        isBlinking: snap.isBlinking,
        closedLeftEye: hoverLeftEye,
        closedRightEye: hoverRightEye,
        activeProp: snap.activeProp,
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
