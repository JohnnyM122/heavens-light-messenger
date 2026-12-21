// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Windows & Microsoft Store (AppX/MSIX) Build Configuration

const hasESigner = Boolean(
  (process.env.SSL_COM_ESIGNER_USERNAME || process.env.ES_USERNAME) &&
    (process.env.SSL_COM_ESIGNER_PASSWORD || process.env.ES_PASSWORD) &&
    (process.env.SSL_COM_ESIGNER_CREDENTIAL_ID || process.env.CREDENTIAL_ID) &&
    (process.env.SSL_COM_ESIGNER_TOTP_SECRET || process.env.ES_TOTP_SECRET)
);

const hasAzureSigning = Boolean(
  process.env.AZURE_SIGNING_ENDPOINT &&
    process.env.AZURE_SIGNING_ACCOUNT &&
    process.env.AZURE_CERT_PROFILE &&
    process.env.AZURE_PUBLISHER_NAME
);

const hasPfxSigning = Boolean(process.env.CSC_LINK);

const requestedProvider = (process.env.SIGNING_PROVIDER || '').trim().toLowerCase();
const useESigner = requestedProvider ? requestedProvider === 'esigner' : hasESigner;
const useAzure = requestedProvider ? requestedProvider === 'azure' : !useESigner && hasAzureSigning;
const usePfx = requestedProvider ? requestedProvider === 'pfx' : !useESigner && !useAzure && hasPfxSigning;

const winConfig = {
  icon: 'assets/icon.ico',
  requestedExecutionLevel: 'asInvoker',
  target: [
    {
      target: 'appx',
      arch: ['x64']
    },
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

if (useESigner) {
  winConfig.signtoolOptions = {
    sign: './scripts/sign-esigner.cjs',
    publisherName: process.env.SIGN_PUBLISHER_NAME || undefined,
    signingHashAlgorithms: ['sha256']
  };
} else if (useAzure) {
  winConfig.azureSignOptions = {
    publisherName: process.env.AZURE_PUBLISHER_NAME,
    endpoint: process.env.AZURE_SIGNING_ENDPOINT,
    codeSigningAccountName: process.env.AZURE_SIGNING_ACCOUNT,
    certificateProfileName: process.env.AZURE_CERT_PROFILE,
    fileDigest: 'SHA256',
    timestampRfc3161: 'http://timestamp.acs.microsoft.com',
    timestampDigest: 'SHA256'
  };
} else if (usePfx) {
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
    output: 'dist-win',
    buildResources: 'build'
  },
  files: [
    'main.js',
    'preload.js',
    'splash.html',
    'offline.html',
    'assets/**/*',
    'package.json',
    'node_modules/**/*',
    '!node_modules/.cache/**/*',
    '!node_modules/electron/**/*',
    '!node_modules/electron-builder/**/*'
  ],
  asarUnpack: ['node_modules/uiohook-napi/**'],
  publish: [
    {
      provider: 'generic',
      url: 'https://heavenslight.online/downloads'
    }
  ],
  win: winConfig,
  appx: {
    applicationId: 'HeavensLightMessenger',
    displayName: "Heaven's Light Messenger",
    identityName: process.env.MS_STORE_IDENTITY_NAME || 'HeavensLightCommunity.HeavensLightMessenger',
    publisher: process.env.MS_STORE_PUBLISHER || 'CN=00000000-0000-0000-0000-000000000000',
    publisherDisplayName: process.env.MS_STORE_PUBLISHER_DISPLAY_NAME || "Heaven's Light Community",
    backgroundColor: '#172554',
    languages: ['en-US'],
    showNameOnTiles: false,
    artifactName: 'HeavensLight-Messenger-Store.appx'
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "Heaven's Light Messenger",
    installerLanguages: ['en_US'],
    warningsAsErrors: false,
    artifactName: 'HeavensLight-Messenger-Setup.exe'
  },
  portable: {
    artifactName: 'HeavensLight-Messenger-Windows.exe'
  }
};
