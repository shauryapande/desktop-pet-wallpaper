(async function () {
  const api = window.desktopPetAPI;
  const previewCanvas = document.getElementById('preview-canvas');
  const pCtx = previewCanvas.getContext('2d');
  const slotsContainer = document.getElementById('slots-container');
  const scaleRange = document.getElementById('scale-range');
  const scaleValue = document.getElementById('scale-value');
  const toggleWindows = document.getElementById('toggle-windows');
  const toggleBenches = document.getElementById('toggle-benches');
  const toggleSound = document.getElementById('toggle-sound');
  const toggleClimbStructures = document.getElementById('toggle-climb-structures');
  const toggleStartup = document.getElementById('toggle-startup');

  const SLOT_LABELS = {
    top_outfit: 'Top Outfit',
    bottoms: 'Bottoms',
    shoes: 'Shoes',
    scarf_accessory: 'Accessory',
  };

  let state = await api.getInitialState();
  let manifest = state.manifest;
  let settings = state.settings;
  let previewPose = 'walk';

  async function savePatch(patch) {
    const next = await api.saveSettings(patch);
    manifest = next.manifest;
    settings = next.settings;
    syncControls();
  }

  function renderSlots() {
    slotsContainer.innerHTML = '';
    const slotNames = Object.keys(manifest.slots || {});
    for (const slot of slotNames) {
      const items = manifest.slots[slot] || [];
      const current = settings.loadout[slot] || {};
      const selectedItem = window.WardrobeEngine.findSlotItem(manifest, slot, current.id);

      const card = document.createElement('div');
      card.className = 'slot-card';

      const label = document.createElement('div');
      label.className = 'slot-label';
      label.textContent = SLOT_LABELS[slot] || slot;

      const controls = document.createElement('div');
      controls.className = 'slot-controls';

      const select = document.createElement('select');
      select.dataset.slot = slot;
      for (const item of items) {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.label;
        if (item.id === current.id) opt.selected = true;
        select.appendChild(opt);
      }

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.dataset.slot = slot;
      colorInput.disabled = !selectedItem || !selectedItem.tintable;
      colorInput.value =
        selectedItem && selectedItem.tintable
          ? window.WardrobeEngine.normalizeHex(current.color, selectedItem.defaultColor)
          : '#CCCCCC';

      select.addEventListener('change', async () => {
        const nextLoadout = window.WardrobeEngine.updateSlot(
          manifest,
          settings.loadout,
          slot,
          { id: select.value }
        );
        await savePatch({ loadout: nextLoadout });
      });

      colorInput.addEventListener('input', async () => {
        const nextLoadout = window.WardrobeEngine.updateSlot(
          manifest,
          settings.loadout,
          slot,
          { color: colorInput.value }
        );
        settings.loadout = nextLoadout;
        await savePatch({ loadout: nextLoadout });
      });

      controls.appendChild(select);
      controls.appendChild(colorInput);
      card.appendChild(label);
      card.appendChild(controls);
      slotsContainer.appendChild(card);
    }
  }

  function syncControls() {
    scaleRange.value = String(settings.scale || 1);
    scaleValue.textContent = `${(settings.scale || 1).toFixed(2)}x`;
    toggleWindows.checked = Boolean(settings.perchOnWindows);
    toggleBenches.checked = Boolean(settings.showBenchMarkers);
    if (toggleSound) toggleSound.checked = settings.soundEnabled !== false;
    if (toggleClimbStructures) toggleClimbStructures.checked = Boolean(settings.showClimbStructures);
    if (toggleStartup) toggleStartup.checked = Boolean(settings.openAtLogin);
    renderSlots();
  }

  document.getElementById('pose-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-pose]');
    if (!btn) return;
    previewPose = btn.dataset.pose;
    for (const b of document.querySelectorAll('#pose-tabs button')) {
      b.classList.toggle('active', b === btn);
    }
  });

  document.getElementById('btn-randomize').addEventListener('click', async () => {
    const nextLoadout = window.WardrobeEngine.randomizeLoadout(manifest);
    await savePatch({ loadout: nextLoadout });
  });

  document.getElementById('btn-reset').addEventListener('click', async () => {
    const nextLoadout = window.WardrobeEngine.buildDefaultLoadout(manifest);
    await savePatch({ loadout: nextLoadout });
  });

  document.getElementById('btn-disturb').addEventListener('click', () => {
    previewPose = 'disturbed';
    for (const b of document.querySelectorAll('#pose-tabs button')) {
      b.classList.toggle('active', b.dataset.pose === 'disturbed');
    }
    api.sendCommand('disturb');
  });

  scaleRange.addEventListener('input', () => {
    const val = parseFloat(scaleRange.value);
    scaleValue.textContent = `${val.toFixed(2)}x`;
    savePatch({ scale: val });
  });

  toggleWindows.addEventListener('change', () => {
    savePatch({ perchOnWindows: toggleWindows.checked });
  });

  toggleBenches.addEventListener('change', () => {
    savePatch({ showBenchMarkers: toggleBenches.checked });
  });

  if (toggleSound) {
    toggleSound.addEventListener('change', () => {
      savePatch({ soundEnabled: toggleSound.checked });
    });
  }

  if (toggleClimbStructures) {
    toggleClimbStructures.addEventListener('change', () => {
      savePatch({ showClimbStructures: toggleClimbStructures.checked });
    });
  }

  if (toggleStartup) {
    toggleStartup.addEventListener('change', () => {
      savePatch({ openAtLogin: toggleStartup.checked });
    });
  }

  for (const btn of document.querySelectorAll('button[data-cmd]')) {
    btn.addEventListener('click', () => {
      api.sendCommand(btn.dataset.cmd);
    });
  }

  api.onStateUpdated((next) => {
    if (next.manifest) manifest = next.manifest;
    if (next.settings) settings = next.settings;
    syncControls();
  });

  syncControls();

  function drawPreview(now) {
    const w = previewCanvas.width;
    const h = previewCanvas.height;
    pCtx.clearRect(0, 0, w, h);

    // Subtle wooden bench ledge under her when previewing sitting pose
    if (previewPose === 'sit') {
      pCtx.fillStyle = '#B89474';
      pCtx.strokeStyle = '#4A352A';
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      pCtx.roundRect(105, 166, 150, 14, 5);
      pCtx.fill();
      pCtx.stroke();
    }

    const renderState = previewPose === 'ladder' || previewPose === 'stairs' ? 'climb' : previewPose;
    const renderClimbStyle = previewPose === 'stairs' ? 'stairs' : 'ladder';

    if (renderState === 'climb' && window.CharacterRenderer.drawClimbStructure) {
      window.CharacterRenderer.drawClimbStructure(pCtx, {
        state: 'climb',
        climbStyle: renderClimbStyle,
        climbStartX: renderClimbStyle === 'stairs' ? w / 2 - 58 : w / 2,
        climbStartY: 196,
        climbEndX: renderClimbStyle === 'stairs' ? w / 2 + 58 : w / 2,
        climbEndY: 70,
      });
    }

    window.CharacterRenderer.drawCharacter(pCtx, {
      x: w / 2,
      y: previewPose === 'sit' ? 168 : renderState === 'climb' ? 156 : 186,
      scale: renderState === 'climb' ? 1.15 : 1.38,
      facing: 1,
      state: renderState,
      climbStyle: renderClimbStyle,
      time: now / 1000,
      expression: previewPose === 'disturbed' ? 'disturbed_pout' : 'smile',
      puffFx: previewPose === 'disturbed',
      isBlinking: false,
      loadout: settings.loadout,
    });

    requestAnimationFrame(drawPreview);
  }
  requestAnimationFrame(drawPreview);
})();
