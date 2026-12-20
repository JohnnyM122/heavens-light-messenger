// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Windows Build & Code Signing Configuration
// Supports:
//   1. Microsoft Azure Trusted Signing (recommended for Windows 11 Smart App Control)
//   2. Standard Authenticode .pfx / Hardware Token via CSC_LINK + CSC_KEY_PASSWORD
//   3. Unsigned local dev builds when no signing credentials are provided

const hasAzureSigning = Boolean(
  process.env.AZURE_SIGNING_ENDPOINT &&
    process.env.AZURE_SIGNING_ACCOUNT &&
    process.env.AZURE_CERT_PROFILE &&
    process.env.AZURE_PUBLISHER_NAME
);

const hasPfxSigning = Boolean(process.env.CSC_LINK);

const winConfig = {
  icon: 'assets/icon.ico',
  requestedExecutionLevel: 'asInvoker',
  target: [
    {
      target: 'nsis',
      arch: ['x64']
    },
    {
      target: 'portable',
      arch: ['x64']
    }
  ]
};

if (hasAzureSigning) {
  winConfig.azureSignOptions = {
    publisherName: process.env.AZURE_PUBLISHER_NAME,
    endpoint: process.env.AZURE_SIGNING_ENDPOINT,
    codeSigningAccountName: process.env.AZURE_SIGNING_ACCOUNT,
    certificateProfileName: process.env.AZURE_CERT_PROFILE,
    fileDigest: 'SHA256',
    timestampRfc3161: 'http://timestamp.acs.microsoft.com',
    timestampDigest: 'SHA256'
  };
} else if (hasPfxSigning) {
  winConfig.signtoolOptions = {
    publisherName: process.env.SIGN_PUBLISHER_NAME || undefined,
    signingHashAlgorithms: ['sha256'],
    rfc3161TimeStampServer: process.env.SIGN_TIMESTAMP_URL || 'http://timestamp.digicert.com'
  };
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
  electronVersion: '35.7.5',
  appId: 'online.heavenslight.messenger',
  productName: "Heaven's Light Messenger",
  copyright: "Copyright © 2026 Heaven's Light Community (AGPL-3.0-or-later)",
  directories: {
    output: 'dist-win'
  },
  files: [
    'main.js',
    'preload.js',
    'splash.html',
    'offline.html',
    'assets/**/*'
  ],
  win: winConfig,
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "Heaven's Light Messenger",
    artifactName: 'HeavensLight-Messenger-Setup.exe'
  },
  portable: {
    artifactName: 'HeavensLight-Messenger-Windows.exe'
  }
};
