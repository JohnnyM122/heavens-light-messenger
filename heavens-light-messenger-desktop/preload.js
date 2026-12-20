// SPDX-License-Identifier: AGPL-3.0-or-later
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hlMessengerDesktop', {
  isDesktopApp: true,
  appName: "Heaven's Light Messenger",
  license: 'AGPL-3.0-or-later',
  sourceUrl: 'https://github.com/JohnnyM122/heavens-light-messenger',
  retry: () => ipcRenderer.invoke('hlm:retry'),
  openExternal: (url) => ipcRenderer.invoke('hlm:open-external', url)
});
