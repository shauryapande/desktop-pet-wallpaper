(async function () {
  const api = window.desktopPetAPI;
  const previewCanvas = document.getElementById('preview-canvas');
  const pCtx = previewCanvas.getContext('2d');
  const slotsContainer = document.getElementById('slots-container');
  const presetsContainer = document.getElementById('presets-container');
  const presetNameInput = document.getElementById('preset-name-input');
  const btnSavePreset = document.getElementById('btn-save-preset');
  const propSelect = document.getElementById('prop-select');
  const toggleTimeOutfit = document.getElementById('toggle-time-outfit');
  const pomodoroSelect = document.getElementById('pomodoro-select');
  const toggleFullscreenPause = document.getElementById('toggle-fullscreen-pause');
  const btnEditBenches = document.getElementById('btn-edit-benches');
  const scaleRange = document.getElementById('scale-range');
  const scaleValue = document.getElementById('scale-value');
  const toggleStaySeated = document.getElementById('toggle-stay-seated');
  const toggleDesktopOnly = document.getElementById('toggle-desktop-only');
  const toggleWindows = document.getElementById('toggle-windows');
  const toggleBenches = document.getElementById('toggle-benches');
  const toggleSound = document.getElementById('toggle-sound');
  const toggleClimbStructures = document.getElementById('toggle-climb-structures');
  const toggleStartup = document.getElementById('toggle-startup');
  const expressionSelect = document.getElementById('expression-select');
  const petHeading = document.getElementById('pet-heading');
  const petNameInput = document.getElementById('pet-name-input');
  const toggleMessages = document.getElementById('toggle-messages');
  const messagesInput = document.getElementById('messages-input');
  const btnShowThought = document.getElementById('btn-show-thought');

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
  let previewExpression = 'auto';
  const slotElements = new Map();
  let saveTimer = null;

  const PREVIEW_W = 360;
  const PREVIEW_H = 200;
  function sizePreviewCanvas() {
    const dpr = window.devicePixelRatio || 1;
    previewCanvas.width = Math.round(PREVIEW_W * dpr);
    previewCanvas.height = Math.round(PREVIEW_H * dpr);
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizePreviewCanvas();

  function savePatchDebounced(patch, immediate) {
    if (saveTimer) clearTimeout(saveTimer);
    const run = async () => {
      const next = await api.saveSettings(patch);
      manifest = next.manifest;
      settings = next.settings;
      syncControls();
    };
    if (immediate) {
      run();
    } else {
      saveTimer = setTimeout(run, 120);
    }
  }

  function renderPresets() {
    if (!presetsContainer) return;
    presetsContainer.innerHTML = '';
    const list = Array.isArray(settings.presets) ? settings.presets : [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const chip = document.createElement('div');
      chip.style.display = 'inline-flex';
      chip.style.alignItems = 'center';
      chip.style.gap = '4px';

      const loadBtn = document.createElement('button');
      loadBtn.className = 'btn small';
      loadBtn.textContent = p.name;
      loadBtn.addEventListener('click', () => {
        settings.loadout = window.WardrobeEngine.sanitizeLoadout(manifest, p.loadout);
        syncControls();
        savePatchDebounced({ loadout: settings.loadout, autoTimeOutfit: false }, true);
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'btn small';
      delBtn.textContent = '×';
      delBtn.title = 'Delete preset';
      delBtn.style.padding = '6px 6px';
      delBtn.addEventListener('click', () => {
        const nextPresets = list.filter((_, idx) => idx !== i);
        settings.presets = nextPresets;
        syncControls();
        savePatchDebounced({ presets: nextPresets }, true);
      });

      chip.appendChild(loadBtn);
      chip.appendChild(delBtn);
      presetsContainer.appendChild(chip);
    }
  }

  function buildSlotsOnce() {
    slotsContainer.innerHTML = '';
    slotElements.clear();
    const slotNames = Object.keys(manifest.slots || {});
    for (const slot of slotNames) {
      const items = manifest.slots[slot] || [];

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
        select.appendChild(opt);
      }

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.dataset.slot = slot;

      select.addEventListener('change', () => {
        const nextLoadout = window.WardrobeEngine.updateSlot(
          manifest,
          settings.loadout,
          slot,
          { id: select.value }
        );
        settings.loadout = nextLoadout;
        syncControls();
        savePatchDebounced({ loadout: nextLoadout }, true);
      });

      colorInput.addEventListener('input', () => {
        const nextLoadout = window.WardrobeEngine.updateSlot(
          manifest,
          settings.loadout,
          slot,
          { color: colorInput.value }
        );
        settings.loadout = nextLoadout;
        savePatchDebounced({ loadout: nextLoadout }, false);
      });

      controls.appendChild(select);
      controls.appendChild(colorInput);
      card.appendChild(label);
      card.appendChild(controls);
      slotsContainer.appendChild(card);

      slotElements.set(slot, { select, colorInput });
    }
  }

  function syncControls() {
    if (document.activeElement !== scaleRange) {
      scaleRange.value = String(settings.scale || 1);
    }
    scaleValue.textContent = `${(settings.scale || 1).toFixed(2)}x`;
    if (toggleStaySeated) toggleStaySeated.checked = settings.staySeated !== false;
    if (toggleDesktopOnly) toggleDesktopOnly.checked = settings.desktopOnly !== false;
    if (toggleFullscreenPause) toggleFullscreenPause.checked = settings.pauseOnFullscreen !== false;
    if (toggleTimeOutfit) toggleTimeOutfit.checked = Boolean(settings.autoTimeOutfit);
    if (propSelect && document.activeElement !== propSelect) {
      propSelect.value = settings.propMode || 'auto';
    }
    if (pomodoroSelect && document.activeElement !== pomodoroSelect) {
      pomodoroSelect.value = String(settings.pomodoroMinutes || 0);
    }
    if (petHeading) petHeading.textContent = settings.petName || 'Walking Girl';
    if (petNameInput && document.activeElement !== petNameInput) {
      petNameInput.value = settings.petName || 'Walking Girl';
    }
    if (toggleMessages) toggleMessages.checked = settings.messagesEnabled !== false;
    if (messagesInput && document.activeElement !== messagesInput) {
      messagesInput.value = Array.isArray(settings.messages) ? settings.messages.join('\n') : '';
    }
    toggleWindows.checked = Boolean(settings.perchOnWindows);
    toggleBenches.checked = Boolean(settings.showBenchMarkers);
    if (toggleSound) toggleSound.checked = settings.soundEnabled !== false;
    if (toggleClimbStructures) toggleClimbStructures.checked = Boolean(settings.showClimbStructures);
    if (toggleStartup) toggleStartup.checked = Boolean(settings.openAtLogin);

    for (const [slot, els] of slotElements.entries()) {
      const current = (settings.loadout && settings.loadout[slot]) || {};
      const selectedItem = window.WardrobeEngine.findSlotItem(manifest, slot, current.id);
      if (document.activeElement !== els.select && current.id) {
        els.select.value = current.id;
      }
      els.colorInput.disabled = !selectedItem || !selectedItem.tintable;
      const desiredColor =
        selectedItem && selectedItem.tintable
          ? window.WardrobeEngine.normalizeHex(current.color, selectedItem.defaultColor)
          : '#CCCCCC';
      if (document.activeElement !== els.colorInput) {
        els.colorInput.value = desiredColor;
      }
    }
    renderPresets();
  }

  if (btnSavePreset) {
    btnSavePreset.addEventListener('click', () => {
      const name = (presetNameInput.value || '').trim().slice(0, 28) || `Look ${(settings.presets || []).length + 1}`;
      const list = Array.isArray(settings.presets) ? settings.presets.slice() : [];
      list.push({ name, loadout: settings.loadout });
      presetNameInput.value = '';
      settings.presets = list.slice(0, 20);
      syncControls();
      savePatchDebounced({ presets: settings.presets }, true);
    });
  }

  if (propSelect) {
    propSelect.addEventListener('change', () => {
      savePatchDebounced({ propMode: propSelect.value }, true);
    });
  }

  if (toggleTimeOutfit) {
    toggleTimeOutfit.addEventListener('change', () => {
      savePatchDebounced({ autoTimeOutfit: toggleTimeOutfit.checked }, true);
    });
  }

  if (pomodoroSelect) {
    pomodoroSelect.addEventListener('change', () => {
      savePatchDebounced({ pomodoroMinutes: parseInt(pomodoroSelect.value, 10) || 0 }, true);
    });
  }

  if (toggleFullscreenPause) {
    toggleFullscreenPause.addEventListener('change', () => {
      savePatchDebounced({ pauseOnFullscreen: toggleFullscreenPause.checked }, true);
    });
  }

  if (btnEditBenches) {
    btnEditBenches.addEventListener('click', () => {
      api.sendCommand('toggle-edit-benches');
    });
  }

  if (expressionSelect) {
    expressionSelect.addEventListener('change', () => {
      previewExpression = expressionSelect.value;
    });
  }

  document.getElementById('pose-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-pose]');
    if (!btn) return;
    previewPose = btn.dataset.pose;
    for (const b of document.querySelectorAll('#pose-tabs button')) {
      b.classList.toggle('active', b === btn);
    }
  });

  document.getElementById('btn-randomize').addEventListener('click', () => {
    const nextLoadout = window.WardrobeEngine.randomizeLoadout(manifest);
    settings.loadout = nextLoadout;
    syncControls();
    savePatchDebounced({ loadout: nextLoadout }, true);
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    const nextLoadout = window.WardrobeEngine.buildDefaultLoadout(manifest);
    settings.loadout = nextLoadout;
    syncControls();
    savePatchDebounced({ loadout: nextLoadout }, true);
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
    settings.scale = val;
    scaleValue.textContent = `${val.toFixed(2)}x`;
    savePatchDebounced({ scale: val }, false);
  });

  if (petNameInput) {
    petNameInput.addEventListener('input', () => {
      const name = petNameInput.value.trim().slice(0, 32) || 'Walking Girl';
      if (petHeading) petHeading.textContent = name;
      savePatchDebounced({ petName: name }, false);
    });
  }

  if (toggleMessages) {
    toggleMessages.addEventListener('change', () => {
      savePatchDebounced({ messagesEnabled: toggleMessages.checked }, true);
    });
  }

  if (messagesInput) {
    messagesInput.addEventListener('input', () => {
      const lines = messagesInput.value
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 50);
      savePatchDebounced({ messages: lines }, false);
    });
  }

  if (btnShowThought) {
    btnShowThought.addEventListener('click', () => {
      api.sendCommand('show-thought');
    });
  }

  if (toggleStaySeated) {
    toggleStaySeated.addEventListener('change', () => {
      savePatchDebounced({ staySeated: toggleStaySeated.checked }, true);
    });
  }

  if (toggleDesktopOnly) {
    toggleDesktopOnly.addEventListener('change', () => {
      savePatchDebounced({ desktopOnly: toggleDesktopOnly.checked }, true);
    });
  }

  toggleWindows.addEventListener('change', () => {
    savePatchDebounced({ perchOnWindows: toggleWindows.checked }, true);
  });

  toggleBenches.addEventListener('change', () => {
    savePatchDebounced({ showBenchMarkers: toggleBenches.checked }, true);
  });

  if (toggleSound) {
    toggleSound.addEventListener('change', () => {
      savePatchDebounced({ soundEnabled: toggleSound.checked }, true);
    });
  }

  if (toggleClimbStructures) {
    toggleClimbStructures.addEventListener('change', () => {
      savePatchDebounced({ showClimbStructures: toggleClimbStructures.checked }, true);
    });
  }

  if (toggleStartup) {
    toggleStartup.addEventListener('change', () => {
      savePatchDebounced({ openAtLogin: toggleStartup.checked }, true);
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

  buildSlotsOnce();
  syncControls();

  let rafId = null;
  function drawPreview(now) {
    if (document.hidden) {
      rafId = null;
      return;
    }
    pCtx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);

    if (previewPose === 'sit') {
      pCtx.fillStyle = '#B89474';
      pCtx.strokeStyle = '#4A352A';
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      pCtx.roundRect(105, 160, 150, 14, 5);
      pCtx.fill();
      pCtx.stroke();
    }

    const renderState = previewPose === 'ladder' || previewPose === 'stairs' ? 'climb' : previewPose;
    const renderClimbStyle = previewPose === 'stairs' ? 'stairs' : 'ladder';

    if (renderState === 'climb' && window.CharacterRenderer.drawClimbStructure) {
      window.CharacterRenderer.drawClimbStructure(pCtx, {
        state: 'climb',
        climbStyle: renderClimbStyle,
        climbStartX: renderClimbStyle === 'stairs' ? PREVIEW_W / 2 - 58 : PREVIEW_W / 2,
        climbStartY: 188,
        climbEndX: renderClimbStyle === 'stairs' ? PREVIEW_W / 2 + 58 : PREVIEW_W / 2,
        climbEndY: 66,
      });
    }

    const activeExpr =
      previewExpression !== 'auto'
        ? previewExpression
        : previewPose === 'disturbed'
          ? 'disturbed_pout'
          : previewPose === 'fly'
            ? 'excited'
            : 'smile';

    const previewProp =
      previewPose === 'sit'
        ? (settings.propMode === 'auto' ? 'tea' : settings.propMode || 'none')
        : 'none';

    window.CharacterRenderer.drawCharacter(pCtx, {
      x: PREVIEW_W / 2,
      y: previewPose === 'sit' ? 162 : renderState === 'climb' ? 150 : 180,
      scale: renderState === 'climb' ? 1.12 : 1.35,
      facing: 1,
      state: renderState,
      climbStyle: renderClimbStyle,
      facingAway: renderState === 'climb',
      activeProp: previewProp,
      time: now / 1000,
      expression: activeExpr,
      puffFx: previewPose === 'disturbed' || activeExpr === 'disturbed_pout',
      isBlinking: false,
      loadout: settings.loadout,
    });

    rafId = requestAnimationFrame(drawPreview);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && rafId === null) {
      rafId = requestAnimationFrame(drawPreview);
    }
  });
  rafId = requestAnimationFrame(drawPreview);
})();
