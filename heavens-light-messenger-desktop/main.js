// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Custom Branded Desktop Client (Electron)
// Source code: https://github.com/JohnnyM122/heavens-light-messenger

const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
  desktopCapturer
} = require('electron');

const DEFAULT_SERVER_URL = 'https://fluxer.heavenslight.online/app';
const PORTAL_URL = 'https://heavenslight.online';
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

function getConfigPath() {
  return path.join(app.getPath('userData'), 'messenger-config.json');
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.serverUrl === 'string' && /^https?:\/\//i.test(parsed.serverUrl)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return { serverUrl: DEFAULT_SERVER_URL };
}

function saveConfig(cfg) {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), 'utf8');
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
  dialog.showMessageBox(mainWindow || undefined, {
    type: 'info',
    title: "About Heaven's Light Messenger",
    message: "Heaven's Light Messenger v1.0.0",
    detail:
      "Christ-centered real-time chat, voice, and video platform for the Heaven's Light community.\n\n" +
      'License: GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)\n' +
      'Forked from Fluxer with custom Heaven\'s Light branding and artwork.\n' +
      `Public Source Code: ${SOURCE_URL}`,
    buttons: ['Open GitHub Source (AGPL-3.0)', 'OK'],
    defaultId: 1
  }).then((res) => {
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
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        if (sources.length > 0) {
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    });
  }
}

function createAppMenu() {
  const template = [
    {
      label: "Heaven's Light",
      submenu: [
        {
          label: 'Reload Messenger',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow && mainWindow.loadURL(loadConfig().serverUrl)
        },
        {
          label: "Open Heaven's Light Website",
          click: () => shell.openExternal(PORTAL_URL)
        },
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
          label: 'Quit',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: "About Heaven's Light Messenger (AGPL-3.0)", click: showAboutDialog },
        { label: 'View Public Source Code on GitHub', click: () => shell.openExternal(SOURCE_URL) }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip("Heaven's Light Messenger");

  const menu = Menu.buildFromTemplate([
    {
      label: "Open Heaven's Light Messenger",
      click: () => {
        if (mainWindow) {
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
    {
      label: 'About & AGPL-3.0 Source',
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

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 920,
    minHeight: 620,
    show: false,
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

  mainWindow.on('page-title-updated', (event, title) => {
    if (/fluxer/i.test(title)) {
      event.preventDefault();
      mainWindow.setTitle(title.replace(/fluxer/gi, "Heaven's Light Messenger"));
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
  createAppMenu();
  createTray();
  createWindows();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
