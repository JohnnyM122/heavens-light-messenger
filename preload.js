// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Native Electron Preload Bridge
// Exposes Fluxer's expected `window.electron` desktop API plus Heaven's Light metadata.

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const electronBridge = {
  platform: process.platform,
  arch: process.arch,
  version: '1.0.1',
  buildChannel: 'stable',
  capabilities: {
    // Use browser IndexedDB/localStorage rather than Fluxer's proprietary native SQLite appStore
    appStore: false
  },
  // Required by Fluxer's DesktopAuthRuntimeTargetBoundary on the Sign-In / Auth screens
  desktopRuntimeConfig: {
    initialInput: () => Promise.resolve(window.location.origin || 'https://fluxer.heavenslight.online')
  },

  // Desktop metadata
  getDesktopInfo: () => ipcRenderer.invoke('hlm:get-desktop-info'),
  getGpuInfo: () => ipcRenderer.invoke('hlm:get-gpu-info'),
  getSystemLocale: () => ipcRenderer.invoke('hlm:get-system-locale'),
  getAccessibilitySupportEnabled: () => ipcRenderer.invoke('hlm:get-accessibility'),
  reportInstanceProductName: (name) => ipcRenderer.invoke('hlm:report-product-name', name),
  notifyFirstContentPainted: () => ipcRenderer.send('hlm:first-content-painted'),
  desktopAppRelaunch: () => ipcRenderer.invoke('hlm:relaunch'),

  // Native frameless titlebar window controls
  windowMinimize: () => ipcRenderer.send('hlm:window-minimize'),
  windowMaximize: () => ipcRenderer.send('hlm:window-maximize'),
  windowClose: () => ipcRenderer.send('hlm:window-close'),
  windowIsMaximized: () => ipcRenderer.invoke('hlm:window-is-maximized'),
  onWindowMaximizeChange: (cb) => subscribe('hlm:window-maximize-change', cb),
  onWindowLiveResizeChange: (cb) => subscribe('hlm:window-live-resize', cb),

  // External links, downloads & clipboard
  openExternal: (url) => ipcRenderer.invoke('hlm:open-external', url),
  downloadFile: (url, suggestedName, sha256) =>
    ipcRenderer.invoke('hlm:download-file', { url, suggestedName, sha256 }),
  clipboardWriteText: (text) => ipcRenderer.invoke('hlm:clipboard-write-text', text),

  // Native screen & window sharing picker
  getDesktopSources: (types) => ipcRenderer.invoke('hlm:get-desktop-sources', types),
  onDisplayMediaRequested: (cb) => subscribe('hlm:display-media-requested', cb),
  selectDisplayMediaSource: (requestId, sourceId, includeAudio) =>
    ipcRenderer.send('hlm:select-display-media-source', { requestId, sourceId, includeAudio }),
  isScreenShareEnabled: () => Promise.resolve(true),

  // System-wide global Push-to-Talk & keybinds (works unfocused / in full-screen games via uiohook-napi)
  globalKeyHookStart: () => ipcRenderer.invoke('hlm:global-key-hook-start'),
  globalKeyHookStop: () => ipcRenderer.invoke('hlm:global-key-hook-stop'),
  globalKeyHookRegister: (shortcut) => ipcRenderer.invoke('hlm:global-key-hook-register', shortcut),
  globalKeyHookUnregister: (id) => ipcRenderer.invoke('hlm:global-key-hook-unregister', id),
  globalKeyHookUnregisterAll: () => ipcRenderer.invoke('hlm:global-key-hook-unregister-all'),
  onGlobalKeyEvent: (cb) => subscribe('hlm:global-key-event', cb),
  onGlobalMouseEvent: (cb) => subscribe('hlm:global-mouse-event', cb),
  onGlobalKeybindTriggered: (cb) => subscribe('hlm:global-keybind-triggered', cb),

  // Media permissions (Windows grants access at OS level)
  checkMediaAccess: () => Promise.resolve('granted'),
  requestMediaAccess: () => Promise.resolve(true),
  getScreenRecordingPermissionStatus: () => Promise.resolve('granted'),
  getInputMonitoringPermissionStatus: () => Promise.resolve('granted'),
  checkInputMonitoringAccess: () => Promise.resolve(true),

  // Windows startup (Launch on login)
  autostartIsInitialized: () => ipcRenderer.invoke('hlm:autostart-is-initialized'),
  autostartMarkInitialized: () => ipcRenderer.invoke('hlm:autostart-mark-initialized'),
  autostartIsEnabled: () => ipcRenderer.invoke('hlm:autostart-is-enabled'),
  autostartEnable: () => ipcRenderer.invoke('hlm:autostart-set', true),
  autostartDisable: () => ipcRenderer.invoke('hlm:autostart-set', false),

  // Taskbar badges, progress & window attention
  setBadgeCount: (count) => ipcRenderer.send('hlm:set-badge-count', count),
  setUnreadBadge: (count) => ipcRenderer.send('hlm:set-badge-count', count),
  flashFrame: (flag) => ipcRenderer.send('hlm:flash-frame', Boolean(flag)),
  setTaskbarProgress: (progress) => ipcRenderer.send('hlm:set-taskbar-progress', progress),
  setTrayRuntimeState: () => {},
  setNativeLocale: () => {},
  setPrebootTheme: () => {},
  setDirectMessagesAvailable: () => {},
  setApiAttachmentAuthorization: () => {},
  closeNotifications: () => {},

  // Event hooks expected by Fluxer desktop UI
  onTrayAction: (cb) => subscribe('hlm:tray-action', cb),
  onUpdaterEvent: (cb) => subscribe('hlm:updater-event', cb),
  onPendingUpdateChanged: (cb) => subscribe('hlm:pending-update-changed', cb),
  onOpenSettings: (cb) => subscribe('hlm:open-settings', cb),
  onDeepLink: (cb) => subscribe('hlm:deep-link', cb),
  getInitialDeepLink: () => Promise.resolve(null),
  onZoomIn: (cb) => subscribe('hlm:zoom-in', cb),
  onZoomOut: (cb) => subscribe('hlm:zoom-out', cb),
  onZoomReset: (cb) => subscribe('hlm:zoom-reset', cb),
  onNotificationClick: (cb) => subscribe('hlm:notification-click', cb),
  onAccessibilitySupportChanged: (cb) => subscribe('hlm:a11y-changed', cb),
  onLifecycleEvent: (cb) => subscribe('hlm:lifecycle-event', cb),
  onDownloadsChanged: (cb) => subscribe('hlm:downloads-changed', cb),
  downloadsList: () => Promise.resolve([]),
  downloadsClear: () => Promise.resolve(),
  onJumpListNewDm: (cb) => subscribe('hlm:jump-list-new-dm', cb)
};

contextBridge.exposeInMainWorld('electron', electronBridge);

contextBridge.exposeInMainWorld('hlMessengerDesktop', {
  isDesktopApp: true,
  appName: "Heaven's Light Messenger",
  license: 'AGPL-3.0-or-later',
  sourceUrl: 'https://github.com/JohnnyM122/heavens-light-messenger',
  retry: () => ipcRenderer.invoke('hlm:retry'),
  openExternal: (url) => ipcRenderer.invoke('hlm:open-external', url),
  checkForUpdates: () => ipcRenderer.invoke('hlm:update-check'),
  downloadUpdate: () => ipcRenderer.invoke('hlm:update-download'),
  installUpdate: () => ipcRenderer.invoke('hlm:update-install'),
  getUpdateState: () => ipcRenderer.invoke('hlm:update-get-state'),
  setAutoUpdate: (enabled) => ipcRenderer.invoke('hlm:update-set-auto', Boolean(enabled)),
  onUpdateState: (cb) => subscribe('hlm:update-state', cb)
});
