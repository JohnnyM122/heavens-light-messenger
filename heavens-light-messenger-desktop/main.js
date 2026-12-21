// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Custom Branded Desktop Client (Electron)
// Source code: https://github.com/JohnnyM122/heavens-light-messenger

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
  desktopCapturer
} = require('electron');

const DEFAULT_SERVER_URL = 'https://fluxer.heavenslight.online/app';
const PORTAL_URL = 'https://heavenslight.online';
const DOWNLOADS_URL = 'https://heavenslight.online/downloads/';
const UPDATE_FEED_URL = 'https://heavenslight.online/downloads';
const SOURCE_URL = 'https://github.com/JohnnyM122/heavens-light-messenger';
const ALLOWED_IN_APP_HOSTS = new Set([
  'fluxer.heavenslight.online',
  'messenger.heavenslight.online',
  'heavenslight.online',
  'www.heavenslight.online',
  'social.heavenslight.online'
]);

let mainWindow = null;
let splashWindow = null;
let tray = null;
let isQuitting = false;
let displayMediaSeq = 0;
const pendingDisplayMediaRequests = new Map();

// ============================================================================
// System-Wide Push-to-Talk & Global Keybind Hook (uiohook-napi)
// Runs strictly locally in memory only while Push-to-Talk / global keybinds are active.
// Never logs, stores, or transmits keystrokes.
// ============================================================================
let uiohookModule = null;
let keycodeToNameMap = new Map();
let globalHookListenersBound = false;
let globalHookStarted = false;
const registeredGlobalShortcuts = new Map();
const activeTriggeredShortcutIds = new Set();

const UIOHOOK_MOUSE_TO_DOM = {
  1: 0, // Left
  2: 2, // Right
  3: 1, // Middle
  4: 3, // Side Back (Mouse 4)
  5: 4  // Side Forward (Mouse 5)
};

function ensureUiohookLoaded() {
  if (uiohookModule) return uiohookModule;
  try {
    uiohookModule = require('uiohook-napi');
    const keys = uiohookModule.UiohookKey || {};
    const rev = new Map();
    for (const [name, code] of Object.entries(keys)) {
      if (typeof code === 'number') rev.set(code, name);
    }
    // Match Fluxer's exact DOM modifier key names for modifier-only Push-to-Talk (e.g. Left Ctrl / Left Alt)
    if (typeof keys.Ctrl === 'number') rev.set(keys.Ctrl, 'ControlLeft');
    if (typeof keys.CtrlRight === 'number') rev.set(keys.CtrlRight, 'ControlRight');
    if (typeof keys.Alt === 'number') rev.set(keys.Alt, 'AltLeft');
    if (typeof keys.AltRight === 'number') rev.set(keys.AltRight, 'AltRight');
    if (typeof keys.Shift === 'number') rev.set(keys.Shift, 'ShiftLeft');
    if (typeof keys.ShiftRight === 'number') rev.set(keys.ShiftRight, 'ShiftRight');
    if (typeof keys.Meta === 'number') rev.set(keys.Meta, 'MetaLeft');
    if (typeof keys.MetaRight === 'number') rev.set(keys.MetaRight, 'MetaRight');
    keycodeToNameMap = rev;
    return uiohookModule;
  } catch (err) {
    console.warn('[HLM] uiohook-napi unavailable; falling back to in-window Push-to-Talk:', err && err.message);
    return null;
  }
}

function shortcutModifiersMatch(sc, evt) {
  return (
    Boolean(sc.ctrl) === Boolean(evt.ctrlKey) &&
    Boolean(sc.alt) === Boolean(evt.altKey) &&
    Boolean(sc.shift) === Boolean(evt.shiftKey) &&
    Boolean(sc.meta) === Boolean(evt.metaKey)
  );
}

function emitShortcutMatches(kind, evt, keyName, domButton) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  for (const [id, sc] of registeredGlobalShortcuts.entries()) {
    const isMouseShortcut = sc.mouseButton != null;
    if (isMouseShortcut) {
      if (domButton == null || domButton !== sc.mouseButton) continue;
      if (kind === 'mousedown') {
        if (shortcutModifiersMatch(sc, evt) && !activeTriggeredShortcutIds.has(id)) {
          activeTriggeredShortcutIds.add(id);
          mainWindow.webContents.send('hlm:global-keybind-triggered', { id, type: 'keydown' });
        }
      } else if (kind === 'mouseup' && activeTriggeredShortcutIds.delete(id)) {
        mainWindow.webContents.send('hlm:global-keybind-triggered', { id, type: 'keyup' });
      }
      continue;
    }

    if (domButton != null) continue;
    const keyMatches =
      (sc.keycode != null && sc.keycode === evt.keycode) ||
      (sc.keyName && keyName && sc.keyName === keyName) ||
      (sc.physicalKeyName && keyName && sc.physicalKeyName === keyName);
    if (!keyMatches) continue;

    if (kind === 'keydown') {
      if (shortcutModifiersMatch(sc, evt) && !activeTriggeredShortcutIds.has(id)) {
        activeTriggeredShortcutIds.add(id);
        mainWindow.webContents.send('hlm:global-keybind-triggered', { id, type: 'keydown' });
      }
    } else if (kind === 'keyup' && activeTriggeredShortcutIds.delete(id)) {
      mainWindow.webContents.send('hlm:global-keybind-triggered', { id, type: 'keyup' });
    }
  }
}

function bindGlobalHookListeners(mod) {
  if (globalHookListenersBound) return;
  globalHookListenersBound = true;
  const hook = mod.uIOhook;

  hook.on('keydown', (e) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const keyName = keycodeToNameMap.get(e.keycode) || null;
    const payload = {
      type: 'keydown',
      keycode: e.keycode,
      keyName,
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey),
      metaKey: Boolean(e.metaKey),
      backend: 'native'
    };
    mainWindow.webContents.send('hlm:global-key-event', payload);
    emitShortcutMatches('keydown', payload, keyName, null);
  });

  hook.on('keyup', (e) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const keyName = keycodeToNameMap.get(e.keycode) || null;
    const payload = {
      type: 'keyup',
      keycode: e.keycode,
      keyName,
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey),
      metaKey: Boolean(e.metaKey),
      backend: 'native'
    };
    mainWindow.webContents.send('hlm:global-key-event', payload);
    emitShortcutMatches('keyup', payload, keyName, null);
  });

  hook.on('mousedown', (e) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const button = UIOHOOK_MOUSE_TO_DOM[e.button];
    if (button === undefined) return;
    const payload = {
      type: 'mousedown',
      button,
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey),
      metaKey: Boolean(e.metaKey)
    };
    mainWindow.webContents.send('hlm:global-mouse-event', payload);
    emitShortcutMatches('mousedown', payload, null, button);
  });

  hook.on('mouseup', (e) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const button = UIOHOOK_MOUSE_TO_DOM[e.button];
    if (button === undefined) return;
    const payload = {
      type: 'mouseup',
      button,
      ctrlKey: Boolean(e.ctrlKey),
      altKey: Boolean(e.altKey),
      shiftKey: Boolean(e.shiftKey),
      metaKey: Boolean(e.metaKey)
    };
    mainWindow.webContents.send('hlm:global-mouse-event', payload);
    emitShortcutMatches('mouseup', payload, null, button);
  });
}

function stopGlobalKeyHookSafe() {
  activeTriggeredShortcutIds.clear();
  if (!globalHookStarted || !uiohookModule) return;
  try {
    uiohookModule.uIOhook.stop();
  } catch {
    // ignore
  }
  globalHookStarted = false;
}

// ============================================================================
// Auto-Updater & Manual Update Support (electron-updater -> heavenslight.online/downloads)
// Users can toggle automatic background updates on/off anytime from the System Tray,
// or trigger a manual check/download/install whenever they want.
// ============================================================================
let autoUpdaterInstance = null;
let updateCheckTimer = null;
let manualCheckRequested = false;
let updateState = {
  status: 'idle', // idle | checking | available | downloading | downloaded | up-to-date | error | unsupported
  currentVersion: app.getVersion(),
  availableVersion: null,
  progress: 0,
  autoUpdate: true,
  error: null
};

function isAutoUpdateEnabled() {
  const cfg = loadConfig();
  return cfg.autoUpdate !== false;
}

function canUseNativeAutoUpdater() {
  return app.isPackaged && !isPortableBuild() && process.platform === 'win32';
}

function broadcastUpdateState(patch) {
  updateState = {
    ...updateState,
    ...patch,
    currentVersion: app.getVersion(),
    autoUpdate: isAutoUpdateEnabled()
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('hlm:update-state', updateState);
  }
  refreshTrayMenu();
}

function setAutoUpdatePreference(enabled) {
  const next = Boolean(enabled);
  saveConfig({ autoUpdate: next });
  if (autoUpdaterInstance) {
    autoUpdaterInstance.autoDownload = next;
    autoUpdaterInstance.autoInstallOnAppQuit = next;
  }
  broadcastUpdateState({ autoUpdate: next });
}

function triggerInstallDownloadedUpdate() {
  if (!autoUpdaterInstance || updateState.status !== 'downloaded') return false;
  isQuitting = true;
  stopGlobalKeyHookSafe();
  autoUpdaterInstance.quitAndInstall(true, true);
  return true;
}

function triggerDownloadAvailableUpdate() {
  if (!autoUpdaterInstance) return Promise.resolve(false);
  broadcastUpdateState({ status: 'downloading', progress: 0, error: null });
  return autoUpdaterInstance
    .downloadUpdate()
    .then(() => true)
    .catch((err) => {
      broadcastUpdateState({ status: 'error', error: (err && err.message) || 'Download failed' });
      return false;
    });
}

function checkForUpdates(isManual = false) {
  if (!canUseNativeAutoUpdater()) {
    if (isManual) {
      dialog
        .showMessageBox(mainWindow || undefined, {
          type: 'info',
          title: "Heaven's Light Messenger Updates",
          message: isPortableBuild()
            ? 'Auto-updates require the Windows Setup Installer'
            : 'Auto-updates are only active in installed Windows releases',
          detail:
            isPortableBuild()
              ? `You are currently running the Portable build (v${app.getVersion()}).\n\nInstall HeavensLight-Messenger-Setup.exe from our Downloads page to get automatic background updates and Desktop/Start Menu shortcuts.`
              : `Current version: v${app.getVersion()}`,
          buttons: ['Open Downloads Page', 'OK'],
          defaultId: 1
        })
        .then((res) => {
          if (res.response === 0) shell.openExternal(DOWNLOADS_URL);
        });
    }
    return Promise.resolve({ supported: false });
  }

  if (!autoUpdaterInstance) {
    setupAutoUpdater();
  }
  if (!autoUpdaterInstance) {
    return Promise.resolve({ supported: false });
  }

  if (updateState.status === 'downloaded') {
    if (isManual) {
      promptInstallDownloadedUpdate(updateState.availableVersion || 'latest');
    }
    return Promise.resolve({ status: 'downloaded', version: updateState.availableVersion });
  }

  manualCheckRequested = Boolean(isManual);
  autoUpdaterInstance.autoDownload = isAutoUpdateEnabled();
  autoUpdaterInstance.autoInstallOnAppQuit = isAutoUpdateEnabled();
  broadcastUpdateState({ status: 'checking', error: null });

  return autoUpdaterInstance
    .checkForUpdates()
    .then((result) => ({ status: updateState.status, version: result?.updateInfo?.version || null }))
    .catch((err) => {
      const msg = (err && err.message) || 'Could not check for updates right now.';
      broadcastUpdateState({ status: 'error', error: msg });
      if (manualCheckRequested) {
        manualCheckRequested = false;
        dialog.showMessageBox(mainWindow || undefined, {
          type: 'warning',
          title: 'Update Check Failed',
          message: "Unable to check for Heaven's Light Messenger updates.",
          detail: msg
        });
      }
      return { status: 'error', error: msg };
    });
}

function promptInstallDownloadedUpdate(version) {
  dialog
    .showMessageBox(mainWindow || undefined, {
      type: 'info',
      title: 'Update Ready to Install',
      message: `Heaven's Light Messenger v${version} is ready!`,
      detail:
        'The update has finished downloading. Restart now to install it automatically, or install it the next time you quit the app.',
      buttons: ['Restart & Update Now', 'Install on Next Quit'],
      defaultId: 0,
      cancelId: 1
    })
    .then((res) => {
      if (res.response === 0) {
        triggerInstallDownloadedUpdate();
      }
    });
}

function promptManualDownloadUpdate(version) {
  dialog
    .showMessageBox(mainWindow || undefined, {
      type: 'info',
      title: 'Update Available',
      message: `Heaven's Light Messenger v${version} is available (you have v${app.getVersion()}).`,
      detail:
        'Would you like to download and install this update now? You can also turn on automatic updates so future updates happen in the background.',
      buttons: ['Download & Update Now', 'Turn On Auto-Updates & Download', 'Later'],
      defaultId: 0,
      cancelId: 2
    })
    .then((res) => {
      if (res.response === 0) {
        triggerDownloadAvailableUpdate();
      } else if (res.response === 1) {
        setAutoUpdatePreference(true);
        triggerDownloadAvailableUpdate();
      }
    });
}

function setupAutoUpdater() {
  if (autoUpdaterInstance || !canUseNativeAutoUpdater()) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdaterInstance = autoUpdater;
  } catch (err) {
    console.warn('[HLM] electron-updater unavailable:', err && err.message);
    return;
  }

  autoUpdaterInstance.autoDownload = isAutoUpdateEnabled();
  autoUpdaterInstance.autoInstallOnAppQuit = isAutoUpdateEnabled();
  autoUpdaterInstance.allowPrerelease = false;
  try {
    autoUpdaterInstance.setFeedURL({
      provider: 'generic',
      url: UPDATE_FEED_URL
    });
  } catch {
    // Ignore if already configured from app-update.yml
  }

  autoUpdaterInstance.on('checking-for-update', () => {
    broadcastUpdateState({ status: 'checking', error: null });
  });

  autoUpdaterInstance.on('update-available', (info) => {
    const version = (info && info.version) || 'new';
    const wasManual = manualCheckRequested;
    manualCheckRequested = false;
    broadcastUpdateState({
      status: isAutoUpdateEnabled() ? 'downloading' : 'available',
      availableVersion: version,
      progress: 0,
      error: null
    });
    if (!isAutoUpdateEnabled()) {
      promptManualDownloadUpdate(version);
    } else if (wasManual) {
      dialog.showMessageBox(mainWindow || undefined, {
        type: 'info',
        title: 'Downloading Update',
        message: `Downloading Heaven's Light Messenger v${version}...`,
        detail: "The update is downloading in the background. You'll be prompted to restart once it's ready."
      });
    }
  });

  autoUpdaterInstance.on('update-not-available', () => {
    const wasManual = manualCheckRequested;
    manualCheckRequested = false;
    broadcastUpdateState({ status: 'up-to-date', availableVersion: null, progress: 0, error: null });
    if (wasManual) {
      dialog.showMessageBox(mainWindow || undefined, {
        type: 'info',
        title: "You're Up to Date",
        message: `Heaven's Light Messenger v${app.getVersion()} is the latest version.`
      });
    }
  });

  autoUpdaterInstance.on('download-progress', (progressObj) => {
    const pct = Math.max(0, Math.min(100, Math.round((progressObj && progressObj.percent) || 0)));
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(pct / 100);
    }
    broadcastUpdateState({ status: 'downloading', progress: pct });
  });

  autoUpdaterInstance.on('update-downloaded', (info) => {
    const version = (info && info.version) || updateState.availableVersion || 'latest';
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(-1);
    }
    broadcastUpdateState({ status: 'downloaded', availableVersion: version, progress: 100, error: null });
    promptInstallDownloadedUpdate(version);
  });

  autoUpdaterInstance.on('error', (err) => {
    const msg = (err && err.message) || 'Update error';
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(-1);
    }
    broadcastUpdateState({ status: 'error', error: msg });
  });

  // Check 12 seconds after launch and every 4 hours thereafter
  setTimeout(() => {
    checkForUpdates(false);
  }, 12000);

  updateCheckTimer = setInterval(() => {
    checkForUpdates(false);
  }, 4 * 60 * 60 * 1000);
}

function isPortableBuild() {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE);
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'messenger-config.json');
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const serverUrl =
        typeof parsed.serverUrl === 'string' && /^https?:\/\//i.test(parsed.serverUrl)
          ? parsed.serverUrl
          : DEFAULT_SERVER_URL;
      return { ...parsed, serverUrl };
    }
  } catch {
    // ignore
  }
  return { serverUrl: DEFAULT_SERVER_URL };
}

function saveConfig(patch) {
  try {
    const current = loadConfig();
    fs.writeFileSync(getConfigPath(), JSON.stringify({ ...current, ...patch }, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function showAboutDialog() {
  dialog
    .showMessageBox(mainWindow || undefined, {
      type: 'info',
      title: "About Heaven's Light Messenger",
      message: `Heaven's Light Messenger v${app.getVersion()}`,
      detail:
        "Christ-centered real-time chat, voice, and video platform for the Heaven's Light community.\n\n" +
        'License: GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)\n' +
        "Forked from Fluxer with custom Heaven's Light branding and artwork.\n" +
        `Public Source Code: ${SOURCE_URL}`,
      buttons: ['Open GitHub Source (AGPL-3.0)', 'OK'],
      defaultId: 1
    })
    .then((res) => {
      if (res.response === 0) shell.openExternal(SOURCE_URL);
    });
}

function setupPermissions() {
  const allowedPermissions = new Set([
    'media',
    'mediaKeySystem',
    'audioCapture',
    'videoCapture',
    'display-capture',
    'notifications',
    'clipboard-read',
    'clipboard-sanitized-write',
    'fullscreen',
    'speaker-selection'
  ]);

  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });

  if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function') {
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        callback({});
        return;
      }

      const requestId = `dm-${++displayMediaSeq}`;
      const timer = setTimeout(() => {
        const pending = pendingDisplayMediaRequests.get(requestId);
        if (pending) {
          pendingDisplayMediaRequests.delete(requestId);
          pending.callback({});
        }
      }, 60000);

      pendingDisplayMediaRequests.set(requestId, { callback, timer });
      mainWindow.webContents.send('hlm:display-media-requested', requestId, {
        videoRequested: request.videoRequested !== false,
        audioRequested: Boolean(request.audioRequested)
      });
    });
  }
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;

  const updateItems = [];
  if (updateState.status === 'downloaded') {
    updateItems.push({
      label: `Restart to Install Update (v${updateState.availableVersion || 'new'})`,
      click: () => triggerInstallDownloadedUpdate()
    });
  } else if (updateState.status === 'downloading') {
    updateItems.push({
      label: `Downloading Update (${updateState.progress || 0}%)...`,
      enabled: false
    });
  } else if (updateState.status === 'available') {
    updateItems.push({
      label: `Download Update (v${updateState.availableVersion || 'new'})`,
      click: () => triggerDownloadAvailableUpdate()
    });
  }

  updateItems.push(
    {
      label: 'Check for Updates...',
      click: () => checkForUpdates(true)
    },
    {
      label: 'Auto-Update Automatically',
      type: 'checkbox',
      checked: isAutoUpdateEnabled(),
      click: (item) => setAutoUpdatePreference(Boolean(item.checked))
    }
  );

  const menu = Menu.buildFromTemplate([
    {
      label: "Open Heaven's Light Messenger",
      click: () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Reload',
      click: () => mainWindow && mainWindow.reload()
    },
    {
      label: "Heaven's Light Portal",
      click: () => shell.openExternal(PORTAL_URL)
    },
    { type: 'separator' },
    ...updateItems,
    { type: 'separator' },
    {
      label: 'Use Default Server (fluxer.heavenslight.online)',
      click: () => {
        saveConfig({ serverUrl: DEFAULT_SERVER_URL });
        if (mainWindow) mainWindow.loadURL(DEFAULT_SERVER_URL);
      }
    },
    {
      label: 'Use Messenger Domain (messenger.heavenslight.online)',
      click: () => {
        const url = 'https://messenger.heavenslight.online/app';
        saveConfig({ serverUrl: url });
        if (mainWindow) mainWindow.loadURL(url);
      }
    },
    { type: 'separator' },
    {
      label: `About Heaven's Light Messenger (v${app.getVersion()})`,
      click: showAboutDialog
    },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip("Heaven's Light Messenger");

  refreshTrayMenu();
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
  });
}

function createWindows() {
  const appIcon = path.join(__dirname, 'assets', 'icon.ico');

  splashWindow = new BrowserWindow({
    width: 440,
    height: 320,
    frame: false,
    resizable: false,
    transparent: false,
    backgroundColor: '#0b1120',
    icon: appIcon,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));

  // Frameless on Windows because Fluxer renders its own native titlebar + window controls when window.electron is present.
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 920,
    minHeight: 620,
    show: false,
    frame: process.platform !== 'win32',
    title: "Heaven's Light Messenger",
    backgroundColor: '#0b1120',
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true
    }
  });

  // Hide default menu bar on Windows since Fluxer provides its native titlebar + Tray menu provides app actions
  if (process.platform === 'win32') {
    Menu.setApplicationMenu(null);
  }

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hlm:window-maximize-change', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hlm:window-maximize-change', false);
    }
  });

  mainWindow.on('page-title-updated', (event, title) => {
    if (/fluxer/i.test(title)) {
      event.preventDefault();
      mainWindow.setTitle(title.replace(/fluxer/gi, "Heaven's Light Messenger"));
    }
  });

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    if ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i') {
      mainWindow.webContents.toggleDevTools();
    } else if ((input.control || input.meta) && !input.shift && input.key.toLowerCase() === 'r') {
      mainWindow.reload();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (ALLOWED_IN_APP_HOSTS.has(parsed.hostname.toLowerCase())) {
        return { action: 'allow' };
      }
    } catch {
      // fall through
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow.show();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _desc, validatedURL) => {
    if (errorCode === -3) return; // aborted navigation
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow.show();
    mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
      query: { url: validatedURL || loadConfig().serverUrl }
    });
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadURL(loadConfig().serverUrl);
}

// ============================================================================
// IPC Handlers for Fluxer Native Desktop Bridge (`window.electron`)
// ============================================================================

ipcMain.handle('hlm:get-desktop-info', () => ({
  platform: process.platform,
  arch: process.arch,
  version: app.getVersion(),
  channel: 'stable',
  osVersion: os.release(),
  systemVersion: typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : os.release(),
  electronVersion: process.versions.electron,
  chromeVersion: process.versions.chrome,
  nodeVersion: process.versions.node,
  portable: isPortableBuild(),
  waylandSession: false,
  flatpak: false,
  shellUpdates: null
}));

ipcMain.handle('hlm:get-gpu-info', async () => {
  try {
    return await app.getGPUInfo('basic');
  } catch {
    return null;
  }
});

ipcMain.handle('hlm:get-system-locale', () => app.getLocale() || 'en-US');
ipcMain.handle('hlm:get-accessibility', () => app.isAccessibilitySupportEnabled());
ipcMain.handle('hlm:report-product-name', () => {});
ipcMain.on('hlm:first-content-painted', () => {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
    splashWindow = null;
  }
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
    mainWindow.show();
  }
});

ipcMain.handle('hlm:relaunch', () => {
  isQuitting = true;
  app.relaunch();
  app.exit(0);
});

// Window controls
ipcMain.on('hlm:window-minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.on('hlm:window-maximize', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('hlm:window-close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle('hlm:window-is-maximized', () => {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized());
});

// Screen & Window sharing picker
ipcMain.handle('hlm:get-desktop-sources', async (_event, types) => {
  const validTypes = Array.isArray(types) && types.length > 0 ? types : ['window', 'screen'];
  try {
    const sources = await desktopCapturer.getSources({
      types: validTypes,
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      display_id: s.display_id || '',
      thumbnailDataUrl: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : undefined,
      appIconDataUrl: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : undefined
    }));
  } catch {
    return [];
  }
});

ipcMain.on('hlm:select-display-media-source', async (_event, payload) => {
  const { requestId, sourceId, includeAudio } = payload || {};
  const pending = pendingDisplayMediaRequests.get(requestId);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingDisplayMediaRequests.delete(requestId);

  if (!sourceId) {
    pending.callback({});
    return;
  }

  try {
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'] });
    const chosen = sources.find((s) => s.id === sourceId);
    if (!chosen) {
      pending.callback({});
      return;
    }
    pending.callback({
      video: chosen,
      audio: includeAudio ? 'loopback' : undefined
    });
  } catch {
    pending.callback({});
  }
});

// System-wide Push-to-Talk & global keybind hook IPC
ipcMain.handle('hlm:global-key-hook-start', () => {
  const mod = ensureUiohookLoaded();
  if (!mod) return false;
  bindGlobalHookListeners(mod);
  if (!globalHookStarted) {
    try {
      mod.uIOhook.start();
      globalHookStarted = true;
    } catch (err) {
      console.warn('[HLM] Failed to start uiohook-napi:', err && err.message);
      return false;
    }
  }
  return true;
});

ipcMain.handle('hlm:global-key-hook-stop', () => {
  stopGlobalKeyHookSafe();
});

ipcMain.handle('hlm:global-key-hook-register', (_event, shortcut) => {
  if (!shortcut || !shortcut.id) return false;
  registeredGlobalShortcuts.set(shortcut.id, shortcut);
  return true;
});

ipcMain.handle('hlm:global-key-hook-unregister', (_event, id) => {
  registeredGlobalShortcuts.delete(id);
  activeTriggeredShortcutIds.delete(id);
  return true;
});

ipcMain.handle('hlm:global-key-hook-unregister-all', () => {
  registeredGlobalShortcuts.clear();
  activeTriggeredShortcutIds.clear();
  return true;
});

// Autostart (Windows login item)
ipcMain.handle('hlm:autostart-is-initialized', () => Boolean(loadConfig().autostartInitialized));
ipcMain.handle('hlm:autostart-mark-initialized', () => {
  saveConfig({ autostartInitialized: true });
});
ipcMain.handle('hlm:autostart-is-enabled', () => {
  if (isPortableBuild()) return false;
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return false;
  }
});
ipcMain.handle('hlm:autostart-set', (_event, enabled) => {
  if (isPortableBuild()) return false;
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    return true;
  } catch {
    return false;
  }
});

// Clipboard, downloads, badges & window attention
ipcMain.handle('hlm:clipboard-write-text', (_event, text) => {
  clipboard.writeText(String(text || ''));
});

ipcMain.handle('hlm:download-file', async (_event, payload) => {
  const { url, suggestedName, sha256 } = payload || {};
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    return { success: false };
  }
  const saveRes = await dialog.showSaveDialog(mainWindow || undefined, {
    defaultPath: path.join(app.getPath('downloads'), suggestedName || 'download')
  });
  if (saveRes.canceled || !saveRes.filePath) {
    return { success: false, canceled: true };
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return { success: false };
    const buf = Buffer.from(await res.arrayBuffer());
    if (sha256) {
      const actual = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
      if (actual !== String(sha256).toLowerCase()) {
        return { success: false, checksumMismatch: true };
      }
    }
    fs.writeFileSync(saveRes.filePath, buf);
    return { success: true, filePath: saveRes.filePath };
  } catch {
    return { success: false };
  }
});

ipcMain.on('hlm:set-badge-count', (_event, count) => {
  const num = Number(count) || 0;
  try {
    app.setBadgeCount(Math.max(0, num));
  } catch {
    // ignore on platforms without native badge count
  }
});

ipcMain.on('hlm:flash-frame', (_event, flag) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.flashFrame(Boolean(flag));
  }
});

ipcMain.on('hlm:set-taskbar-progress', (_event, progress) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const val = typeof progress === 'number' ? progress : -1;
    mainWindow.setProgressBar(val);
  }
});

ipcMain.handle('hlm:update-check', () => checkForUpdates(true));
ipcMain.handle('hlm:update-download', () => triggerDownloadAvailableUpdate());
ipcMain.handle('hlm:update-install', () => triggerInstallDownloadedUpdate());
ipcMain.handle('hlm:update-get-state', () => ({ ...updateState, autoUpdate: isAutoUpdateEnabled() }));
ipcMain.handle('hlm:update-set-auto', (_event, enabled) => {
  setAutoUpdatePreference(Boolean(enabled));
  return isAutoUpdateEnabled();
});

ipcMain.handle('hlm:retry', () => {
  if (mainWindow) mainWindow.loadURL(loadConfig().serverUrl);
});

ipcMain.handle('hlm:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    return shell.openExternal(url);
  }
});

app.whenReady().then(() => {
  app.setAppUserModelId('online.heavenslight.messenger');
  setupPermissions();
  createTray();
  createWindows();
  setupAutoUpdater();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
    updateCheckTimer = null;
  }
  stopGlobalKeyHookSafe();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
