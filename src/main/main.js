const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  screen,
  nativeImage,
  powerMonitor,
} = require('electron');

const WardrobeEngine = require('../core/wardrobe-engine');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const RESOURCE_ROOT = app.isPackaged ? process.resourcesPath : REPO_ROOT;
const MANIFEST_PATH = path.join(RESOURCE_ROOT, 'wardrobe', 'manifest.json');
const DEFAULT_BENCHES_PATH = path.join(RESOURCE_ROOT, 'wardrobe', 'benches.json');
const SCANNER_SCRIPT = path.join(RESOURCE_ROOT, 'src', 'main', 'window-scanner.ps1');

const SMOKE_TEST = process.argv.includes('--smoke-test');
const ALLOWED_COMMANDS = new Set([
  'disturb',
  'sit-corner',
  'sit-window',
  'sit-bench',
  'walk',
  'show-thought',
  'toggle-edit-benches',
]);
const DEFAULT_MESSAGES = [
  'Take a quick sip of water!',
  'Cozy vibes only...',
  'Stretch your shoulders for a second~',
  'You are doing great!',
  'Blink break? Your eyes will thank you.',
  'Hmm... nice desktop wallpaper.',
];

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let overlayWindow = null;
let wardrobeWindow = null;
let tray = null;
let scanTimer = null;
let scannerProc = null;
let scannerBuffer = '';
let scannerPaused = false;
let scanInFlight = false;
let manifest = null;
let benches = [];
let settings = null;
let latestWindows = [];
let isFullscreenActive = false;
let timeOutfitTimer = null;

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function getUserBenchesPath() {
  return path.join(app.getPath('userData'), 'benches.json');
}

function loadConfig() {
  manifest = readJsonSafe(MANIFEST_PATH, { slots: {}, defaultLoadout: {} });
  const benchFile =
    readJsonSafe(getUserBenchesPath(), null) ||
    readJsonSafe(DEFAULT_BENCHES_PATH, { benches: [] });
  benches = Array.isArray(benchFile.benches) ? benchFile.benches : [];

  const defaultSettings = {
    petName: 'Maya',
    micMuted: true,
    messagesEnabled: true,
    messages: DEFAULT_MESSAGES.slice(),
    scale: 1.0,
    perchOnWindows: false,
    desktopOnly: true,
    staySeated: true,
    pauseOnFullscreen: true,
    autoTimeOutfit: false,
    propMode: 'auto',
    pomodoroMinutes: 0,
    presets: [],
    showBenchMarkers: false,
    showClimbStructures: false,
    soundEnabled: true,
    openAtLogin: false,
    loadout: WardrobeEngine.buildDefaultLoadout(manifest),
  };

  const saved = readJsonSafe(getSettingsPath(), null);
  if (saved && typeof saved === 'object') {
    settings = {
      petName:
        typeof saved.petName === 'string' && saved.petName.trim()
          ? saved.petName.trim().slice(0, 32)
          : 'Maya',
      micMuted:
        typeof saved.micMuted === 'boolean' ? saved.micMuted : true,
      messagesEnabled:
        typeof saved.messagesEnabled === 'boolean' ? saved.messagesEnabled : true,
      messages: Array.isArray(saved.messages)
        ? saved.messages.map((m) => String(m).trim()).filter(Boolean).slice(0, 50)
        : DEFAULT_MESSAGES.slice(),
      scale:
        Number.isFinite(saved.scale)
          ? Math.max(0.65, Math.min(1.6, saved.scale))
          : 1.0,
      perchOnWindows:
        typeof saved.perchOnWindows === 'boolean' ? saved.perchOnWindows : false,
      desktopOnly:
        typeof saved.desktopOnly === 'boolean' ? saved.desktopOnly : true,
      staySeated:
        typeof saved.staySeated === 'boolean' ? saved.staySeated : true,
      pauseOnFullscreen:
        typeof saved.pauseOnFullscreen === 'boolean' ? saved.pauseOnFullscreen : true,
      autoTimeOutfit:
        typeof saved.autoTimeOutfit === 'boolean' ? saved.autoTimeOutfit : false,
      propMode:
        ['auto', 'tea', 'book', 'none'].includes(saved.propMode) ? saved.propMode : 'auto',
      pomodoroMinutes:
        [0, 25, 50].includes(saved.pomodoroMinutes) ? saved.pomodoroMinutes : 0,
      presets: Array.isArray(saved.presets)
        ? saved.presets
            .filter((p) => p && typeof p.name === 'string' && p.name.trim() && p.loadout)
            .slice(0, 20)
            .map((p) => ({
              name: p.name.trim().slice(0, 28),
              loadout: WardrobeEngine.sanitizeLoadout(manifest, p.loadout),
            }))
        : [],
      showBenchMarkers:
        typeof saved.showBenchMarkers === 'boolean'
          ? saved.showBenchMarkers
          : false,
      showClimbStructures:
        typeof saved.showClimbStructures === 'boolean'
          ? saved.showClimbStructures
          : false,
      soundEnabled:
        typeof saved.soundEnabled === 'boolean' ? saved.soundEnabled : true,
      openAtLogin:
        typeof saved.openAtLogin === 'boolean' ? saved.openAtLogin : false,
      loadout: WardrobeEngine.sanitizeLoadout(manifest, saved.loadout),
    };
  } else {
    settings = defaultSettings;
  }

  // Reconcile actual OS startup state when packaged
  if (app.isPackaged && process.platform === 'win32') {
    try {
      const loginOpts = process.env.PORTABLE_EXECUTABLE_FILE
        ? { path: process.env.PORTABLE_EXECUTABLE_FILE }
        : undefined;
      settings.openAtLogin = Boolean(app.getLoginItemSettings(loginOpts).openAtLogin);
    } catch {
      // ignore
    }
  }
}

function applyLoginSetting() {
  if (!app.isPackaged) return;
  try {
    const opts = { openAtLogin: Boolean(settings.openAtLogin) };
    if (process.env.PORTABLE_EXECUTABLE_FILE) {
      opts.path = process.env.PORTABLE_EXECUTABLE_FILE;
    }
    app.setLoginItemSettings(opts);
  } catch (err) {
    console.warn('Could not update login item setting:', err.message);
  }
}

function persistSettings() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist settings:', err);
  }
}

function getPrimaryWorkArea() {
  const display = screen.getPrimaryDisplay();
  return display.workArea;
}

function broadcastState() {
  const payload = {
    manifest,
    settings,
    benches,
    workArea: getPrimaryWorkArea(),
  };
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('pet:state-updated', payload);
  }
  if (wardrobeWindow && !wardrobeWindow.isDestroyed()) {
    wardrobeWindow.webContents.send('pet:state-updated', payload);
  }
}

function sendCommand(cmd, payload) {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('pet:command', { cmd, payload });
  }
}

function createTrayIcon() {
  const iconPath = path.join(RESOURCE_ROOT, 'assets', 'icon.png');
  if (fs.existsSync(iconPath)) {
    return nativeImage.createFromPath(iconPath);
  }
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">',
    '<circle cx="16" cy="14" r="10" fill="#6F4C3A"/>',
    '<circle cx="16" cy="15" r="7" fill="#FFE6D5"/>',
    '<circle cx="13.5" cy="14.5" r="1.3" fill="#4A352A"/>',
    '<circle cx="18.5" cy="14.5" r="1.3" fill="#4A352A"/>',
    '<rect x="9" y="21" width="14" height="5" rx="2.5" fill="#B85442"/>',
    '<rect x="10" y="25" width="12" height="5" rx="2" fill="#EAE0CF"/>',
    '</svg>',
  ].join('');
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  return nativeImage.createFromDataURL(dataUrl);
}

function getOverlayHwndBigInt() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return null;
  const buf = overlayWindow.getNativeWindowHandle();
  if (buf.length >= 8) return buf.readBigUInt64LE(0).toString();
  if (buf.length >= 4) return String(buf.readUInt32LE(0));
  return null;
}

function sendOverlayToBottom() {
  if (!overlayWindow || overlayWindow.isDestroyed() || !settings || !settings.desktopOnly) return;
  overlayWindow.setAlwaysOnTop(false);
  if (process.platform !== 'win32') return;
  const hwnd = getOverlayHwndBigInt();
  if (!hwnd) return;
  ensureScannerProcess();
  if (scannerProc && !scannerProc.killed && scannerProc.stdin.writable) {
    try {
      scannerProc.stdin.write(`BOTTOM ${hwnd}\n`);
    } catch {
      // ignore
    }
  }
}

function applyDesktopOnlyMode() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (settings.desktopOnly) {
    overlayWindow.setAlwaysOnTop(false);
    sendOverlayToBottom();
  } else {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  }
}

function buildContextMenu() {
  const petLabel = (settings && settings.petName) || 'Maya';
  return Menu.buildFromTemplate([
    { label: `${petLabel} — Desktop Pet`, enabled: false },
    { type: 'separator' },
    { label: 'Open Wardrobe Customizer...', click: () => openWardrobeWindow() },
    {
      label: settings.micMuted ? 'Unmute Microphone (Listen)' : 'Mute Microphone',
      type: 'checkbox',
      checked: settings.micMuted,
      click: (item) => {
        settings.micMuted = item.checked;
        persistSettings();
        broadcastState();
      },
    },
    { type: 'separator' },
    { label: 'Show Thought Bubble', click: () => sendCommand('show-thought') },
    { label: 'Disturb Her!', click: () => sendCommand('disturb') },
    { label: 'Sit on a Screen Corner', click: () => sendCommand('sit-corner') },
    { label: 'Sit on an App Window', click: () => sendCommand('sit-window') },
    { label: 'Sit on a Wallpaper Bench', click: () => sendCommand('sit-bench') },
    { label: 'Walk Around', click: () => sendCommand('walk') },
    { type: 'separator' },
    {
      label: 'Stay at Spot (Sit/Stand Pattern)',
      type: 'checkbox',
      checked: settings.staySeated,
      click: (item) => {
        settings.staySeated = item.checked;
        persistSettings();
        broadcastState();
      },
    },
    {
      label: 'Stay on Desktop Only (Behind Apps)',
      type: 'checkbox',
      checked: settings.desktopOnly,
      click: (item) => {
        settings.desktopOnly = item.checked;
        applyDesktopOnlyMode();
        persistSettings();
        broadcastState();
      },
    },
    {
      label: 'Perch on Open Windows',
      type: 'checkbox',
      checked: settings.perchOnWindows,
      click: (item) => {
        settings.perchOnWindows = item.checked;
        persistSettings();
        if (!item.checked) {
          latestWindows = [];
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('pet:windows-updated', []);
          }
        } else {
          scanOpenWindows();
        }
        broadcastState();
      },
    },
    {
      label: 'Show Wallpaper Bench Guides',
      type: 'checkbox',
      checked: settings.showBenchMarkers,
      click: (item) => {
        settings.showBenchMarkers = item.checked;
        persistSettings();
        broadcastState();
      },
    },
    {
      label: 'Climbing & Flying Sound Effects',
      type: 'checkbox',
      checked: settings.soundEnabled,
      click: (item) => {
        settings.soundEnabled = item.checked;
        persistSettings();
        broadcastState();
      },
    },
    {
      label: 'Show Visible Stairs / Ladder',
      type: 'checkbox',
      checked: settings.showClimbStructures,
      click: (item) => {
        settings.showClimbStructures = item.checked;
        persistSettings();
        broadcastState();
      },
    },
    {
      label: 'Launch on Windows Startup',
      type: 'checkbox',
      checked: settings.openAtLogin,
      click: (item) => {
        settings.openAtLogin = item.checked;
        applyLoginSetting();
        persistSettings();
        broadcastState();
      },
    },
    { type: 'separator' },
    { label: 'Quit Walking Girl', click: () => app.quit() },
  ]);
}

function createOverlayWindow() {
  const wa = getPrimaryWorkArea();
  overlayWindow = new BrowserWindow({
    x: wa.x,
    y: wa.y,
    width: wa.width,
    height: wa.height,
    transparent: true,
    frame: false,
    alwaysOnTop: !settings.desktopOnly,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.loadFile(path.join(REPO_ROOT, 'src', 'renderer', 'index.html'));

  overlayWindow.once('ready-to-show', () => {
    overlayWindow.showInactive();
    applyDesktopOnlyMode();
  });

  overlayWindow.on('focus', () => {
    if (settings.desktopOnly) sendOverlayToBottom();
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  // Reposition if screen resolution or taskbar changes
  screen.on('display-metrics-changed', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const nextWa = getPrimaryWorkArea();
    overlayWindow.setBounds(nextWa);
    broadcastState();
  });
}

function openWardrobeWindow() {
  if (wardrobeWindow && !wardrobeWindow.isDestroyed()) {
    wardrobeWindow.show();
    wardrobeWindow.focus();
    return;
  }

  wardrobeWindow = new BrowserWindow({
    width: 440,
    height: 670,
    title: 'Walking Girl — Wardrobe Customizer',
    resizable: true,
    minWidth: 380,
    minHeight: 540,
    autoHideMenuBar: true,
    backgroundColor: '#FAF5EE',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  wardrobeWindow.loadFile(path.join(REPO_ROOT, 'src', 'renderer', 'wardrobe.html'));
  wardrobeWindow.on('closed', () => {
    wardrobeWindow = null;
  });
}

function applyTimeOfDayOutfit() {
  if (!settings || !settings.autoTimeOutfit || !manifest) return;
  const next = WardrobeEngine.getTimeOfDayLoadout(manifest);
  if (JSON.stringify(next) !== JSON.stringify(settings.loadout)) {
    settings.loadout = next;
    persistSettings();
    broadcastState();
  }
}

function broadcastFullscreen(active) {
  if (isFullscreenActive === active) return;
  isFullscreenActive = active;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('pet:fullscreen-changed', active);
  }
}

function ensureScannerProcess() {
  if (scannerProc || process.platform !== 'win32') return;
  try {
    scannerProc = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        SCANNER_SCRIPT,
        '-ExcludePid',
        String(process.pid),
        '-Server',
      ],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
    );
    scannerBuffer = '';
    scannerProc.stdout.setEncoding('utf8');
    scannerProc.stdout.on('data', (chunk) => {
      scannerBuffer += chunk;
      let nlIdx;
      while ((nlIdx = scannerBuffer.indexOf('\n')) !== -1) {
        const line = scannerBuffer.slice(0, nlIdx).trim();
        scannerBuffer = scannerBuffer.slice(nlIdx + 1);
        scanInFlight = false;
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          const rawFs = parsed && !Array.isArray(parsed) ? Boolean(parsed.fullscreen) : false;
          const rawList = parsed && !Array.isArray(parsed) && Array.isArray(parsed.windows)
            ? parsed.windows
            : Array.isArray(parsed)
              ? parsed
              : [parsed];
          broadcastFullscreen(rawFs);
          const arr = rawList;
          const wa = getPrimaryWorkArea();
          const filtered = arr
            .filter((w) => w && Number.isFinite(w.left) && Number.isFinite(w.top) && Number.isFinite(w.right) && Number.isFinite(w.bottom))
            .map((w) => {
              const dip = screen.screenToDipRect(null, {
                x: Math.round(w.left),
                y: Math.round(w.top),
                width: Math.max(0, Math.round(w.right - w.left)),
                height: Math.max(0, Math.round(w.bottom - w.top)),
              });
              return {
                hwnd: w.hwnd,
                title: w.title,
                left: dip.x,
                top: dip.y,
                right: dip.x + dip.width,
                bottom: dip.y + dip.height,
              };
            })
            .filter((w) => {
              const width = w.right - w.left;
              const height = w.bottom - w.top;
              return width >= 140 && height >= 90 && w.top >= wa.y + 40 && w.top <= wa.y + wa.height - 50;
            });
          latestWindows = filtered;
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('pet:windows-updated', latestWindows);
          }
        } catch {
          // Ignore transient malformed line
        }
      }
    });
    scannerProc.on('exit', () => {
      scannerProc = null;
      scanInFlight = false;
    });
  } catch {
    scannerProc = null;
    scanInFlight = false;
  }
}

function stopScannerProcess() {
  if (!scannerProc) return;
  try {
    scannerProc.stdin.write('QUIT\n');
    scannerProc.stdin.end();
  } catch {
    // ignore
  }
  try {
    scannerProc.kill();
  } catch {
    // ignore
  }
  scannerProc = null;
  scanInFlight = false;
}

function scanOpenWindows() {
  if (settings && settings.desktopOnly) {
    sendOverlayToBottom();
  }
  if (
    scannerPaused ||
    scanInFlight ||
    !settings ||
    (!settings.perchOnWindows && !settings.pauseOnFullscreen) ||
    process.platform !== 'win32'
  ) {
    return;
  }
  ensureScannerProcess();
  if (!scannerProc || scannerProc.killed || !scannerProc.stdin.writable) return;
  scanInFlight = true;
  try {
    scannerProc.stdin.write('SCAN\n');
  } catch {
    scanInFlight = false;
  }
}

function registerIpc() {
  ipcMain.handle('pet:get-initial-state', () => ({
    manifest,
    settings,
    benches,
    windows: latestWindows,
    workArea: getPrimaryWorkArea(),
  }));

  ipcMain.handle('pet:save-settings', (_event, patch) => {
    if (patch && typeof patch === 'object') {
      if (typeof patch.petName === 'string') {
        const cleaned = patch.petName.trim().slice(0, 32);
        settings.petName = cleaned || 'Maya';
        if (tray) tray.setToolTip(`${settings.petName} — Desktop Pet`);
      }
      if (typeof patch.micMuted === 'boolean') {
        settings.micMuted = patch.micMuted;
      }
      if (typeof patch.messagesEnabled === 'boolean') {
        settings.messagesEnabled = patch.messagesEnabled;
      }
      if (Array.isArray(patch.messages)) {
        settings.messages = patch.messages
          .map((m) => String(m).trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 50);
      }
      if (Number.isFinite(patch.scale)) {
        settings.scale = Math.max(0.65, Math.min(1.6, patch.scale));
      }
      if (typeof patch.perchOnWindows === 'boolean') {
        settings.perchOnWindows = patch.perchOnWindows;
        if (!settings.perchOnWindows) {
          latestWindows = [];
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.webContents.send('pet:windows-updated', []);
          }
        } else {
          scanOpenWindows();
        }
      }
      if (typeof patch.staySeated === 'boolean') {
        settings.staySeated = patch.staySeated;
      }
      if (typeof patch.pauseOnFullscreen === 'boolean') {
        settings.pauseOnFullscreen = patch.pauseOnFullscreen;
        if (!settings.pauseOnFullscreen) broadcastFullscreen(false);
      }
      if (typeof patch.autoTimeOutfit === 'boolean') {
        settings.autoTimeOutfit = patch.autoTimeOutfit;
        if (settings.autoTimeOutfit) applyTimeOfDayOutfit();
      }
      if (['auto', 'tea', 'book', 'none'].includes(patch.propMode)) {
        settings.propMode = patch.propMode;
      }
      if ([0, 25, 50].includes(patch.pomodoroMinutes)) {
        settings.pomodoroMinutes = patch.pomodoroMinutes;
      }
      if (Array.isArray(patch.presets)) {
        settings.presets = patch.presets
          .filter((p) => p && typeof p.name === 'string' && p.name.trim() && p.loadout)
          .slice(0, 20)
          .map((p) => ({
            name: p.name.trim().slice(0, 28),
            loadout: WardrobeEngine.sanitizeLoadout(manifest, p.loadout),
          }));
      }
      if (typeof patch.desktopOnly === 'boolean') {
        settings.desktopOnly = patch.desktopOnly;
        applyDesktopOnlyMode();
      }
      if (typeof patch.showBenchMarkers === 'boolean') {
        settings.showBenchMarkers = patch.showBenchMarkers;
      }
      if (typeof patch.showClimbStructures === 'boolean') {
        settings.showClimbStructures = patch.showClimbStructures;
      }
      if (typeof patch.soundEnabled === 'boolean') {
        settings.soundEnabled = patch.soundEnabled;
      }
      if (typeof patch.openAtLogin === 'boolean') {
        settings.openAtLogin = patch.openAtLogin;
        applyLoginSetting();
      }
      if (patch.loadout) {
        settings.loadout = WardrobeEngine.sanitizeLoadout(manifest, patch.loadout);
      }
      persistSettings();
      broadcastState();
    }
    return { manifest, settings, benches, workArea: getPrimaryWorkArea() };
  });

  ipcMain.handle('pet:save-benches', (_event, nextBenches) => {
    if (Array.isArray(nextBenches)) {
      benches = nextBenches
        .filter((b) => b && Number.isFinite(b.xRatio) && Number.isFinite(b.yRatio))
        .map((b, idx) => ({
          id: typeof b.id === 'string' && b.id ? b.id : `bench_${idx + 1}`,
          label: typeof b.label === 'string' && b.label ? b.label : `Wallpaper Spot ${idx + 1}`,
          xRatio: Math.max(0.02, Math.min(0.92, b.xRatio)),
          yRatio: Math.max(0.1, Math.min(0.98, b.yRatio)),
          widthRatio: Math.max(0.08, Math.min(0.4, Number.isFinite(b.widthRatio) ? b.widthRatio : 0.14)),
        }));
      try {
        fs.mkdirSync(app.getPath('userData'), { recursive: true });
        fs.writeFileSync(
          getUserBenchesPath(),
          JSON.stringify(
            {
              description:
                'Normalized wallpaper anchor spots (0..1 relative to primary work area) where the character can sit.',
              benches,
            },
            null,
            2
          ),
          'utf8'
        );
      } catch (err) {
        console.error('Failed to save benches:', err);
      }
      broadcastState();
    }
    return benches;
  });

  ipcMain.on('pet:set-ignore-mouse', (_event, ignore) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    overlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on('pet:open-wardrobe', () => {
    openWardrobeWindow();
  });

  ipcMain.on('pet:show-context-menu', () => {
    const menu = buildContextMenu();
    menu.popup({ window: overlayWindow || undefined });
  });

  ipcMain.on('pet:command', (_event, data) => {
    if (data && typeof data.cmd === 'string' && ALLOWED_COMMANDS.has(data.cmd)) {
      sendCommand(data.cmd, data.payload);
    }
  });
}

function createTray() {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('Walking Girl — Desktop Pet');
    tray.on('click', () => openWardrobeWindow());
    tray.on('right-click', () => {
      tray.popUpContextMenu(buildContextMenu());
    });
  } catch (err) {
    console.warn('Tray creation skipped:', err.message);
  }
}

async function runSmokeTest() {
  const errors = [];
  const attachListeners = (win, label) => {
    win.webContents.on('console-message', (details) => {
      if (details && (details.level === 'error' || details.level >= 3)) {
        errors.push(`${label} console error: ${details.message}`);
      }
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      errors.push(`${label} crashed: ${details.reason}`);
    });
  };

  attachListeners(overlayWindow, 'overlay');
  openWardrobeWindow();
  attachListeners(wardrobeWindow, 'wardrobe');

  await new Promise((resolve) => setTimeout(resolve, 2500));

  try {
    const overlayCheck = await overlayWindow.webContents.executeJavaScript(`
      (() => {
        const canvas = document.getElementById('pet-canvas');
        return {
          hasCanvas: !!canvas,
          width: canvas ? canvas.width : 0,
          height: canvas ? canvas.height : 0,
          hasCharacterRenderer: !!window.CharacterRenderer,
          hasStateMachine: !!window.PetStateMachine,
          state: window.__petDebug ? window.__petDebug.getSnapshot() : null,
        };
      })()
    `);

    // Trigger disturb reaction and verify state flips immediately!
    const afterDisturb = await overlayWindow.webContents.executeJavaScript(`
      (() => {
        window.__petDebug.disturb();
        return window.__petDebug.getSnapshot();
      })()
    `);

    const wardrobeCheck = await wardrobeWindow.webContents.executeJavaScript(`
      (() => ({
        hasPreview: !!document.getElementById('preview-canvas'),
        slotCount: document.querySelectorAll('.slot-card').length,
      }))()
    `);

    console.log('SMOKE_OVERLAY:', JSON.stringify(overlayCheck));
    console.log('SMOKE_DISTURB:', JSON.stringify(afterDisturb));
    console.log('SMOKE_WARDROBE:', JSON.stringify(wardrobeCheck));

    if (!overlayCheck.hasCanvas || !overlayCheck.hasCharacterRenderer || !overlayCheck.hasStateMachine) {
      errors.push('Overlay missing required canvas/modules');
    }
    if (!afterDisturb || afterDisturb.state !== 'disturbed' || !afterDisturb.puffFx) {
      errors.push('Disturbed reaction failed to trigger puff FX and state');
    }
    if (!wardrobeCheck.hasPreview || wardrobeCheck.slotCount < 4) {
      errors.push('Wardrobe window missing preview canvas or modular slots');
    }
  } catch (err) {
    errors.push(`Smoke JS error: ${err.message}`);
  }

  if (errors.length > 0) {
    console.error('SMOKE_FAILED:', errors.join(' | '));
    app.exit(1);
    return;
  }

  console.log('SMOKE_PASSED: All checks succeeded with zero errors.');
  app.exit(0);
}

const singleLock = SMOKE_TEST ? true : app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    openWardrobeWindow();
  });

  app.whenReady().then(() => {
    loadConfig();
    registerIpc();
    createOverlayWindow();
    createTray();
    scanOpenWindows();
    // Battery-friendly 3.5s ping to persistent PowerShell worker
    scanTimer = setInterval(scanOpenWindows, 3500);
    // Check time-of-day outfit once per minute when autoTimeOutfit is enabled
    applyTimeOfDayOutfit();
    timeOutfitTimer = setInterval(applyTimeOfDayOutfit, 60000);

    powerMonitor.on('suspend', () => {
      scannerPaused = true;
    });
    powerMonitor.on('resume', () => {
      scannerPaused = false;
      scanOpenWindows();
    });
    powerMonitor.on('lock-screen', () => {
      scannerPaused = true;
    });
    powerMonitor.on('unlock-screen', () => {
      scannerPaused = false;
      scanOpenWindows();
    });

    if (SMOKE_TEST) {
      runSmokeTest();
    }
  });

  app.on('before-quit', () => {
    if (scanTimer) clearInterval(scanTimer);
    if (timeOutfitTimer) clearInterval(timeOutfitTimer);
    stopScannerProcess();
  });

  app.on('window-all-closed', (e) => {
    // Keep alive in tray on Windows
    if (!SMOKE_TEST) {
      e.preventDefault();
    }
  });
}
