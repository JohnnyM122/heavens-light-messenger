// SPDX-License-Identifier: AGPL-3.0-or-later
// Generates all Microsoft Store required visual tile assets for MSIX / AppX packaging.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'build', 'appx');
fs.mkdirSync(outDir, { recursive: true });

const squareLogoSvg = fs.readFileSync(path.join(rootDir, 'assets', 'logo.svg'), 'utf8');

function renderSvgToPng(svg, width) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: width } });
  return resvg.render().asPng();
}

// Square Store assets
const squareTargets = [
  ['StoreLogo.png', 50],
  ['Square44x44Logo.png', 44],
  ['Square150x150Logo.png', 150]
];

for (const [filename, size] of squareTargets) {
  fs.writeFileSync(path.join(outDir, filename), renderSvgToPng(squareLogoSvg, size));
}

// Wide 310x150 Store Tile SVG (original Heaven's Light Messenger artwork)
const wideTileSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 300" width="620" height="300">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b1636"/>
      <stop offset="55%" stop-color="#172554"/>
      <stop offset="100%" stop-color="#1e40af"/>
    </linearGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
  </defs>
  <rect width="620" height="300" fill="url(#bg)"/>
  <circle cx="150" cy="150" r="90" fill="#fbbf24" opacity="0.12"/>
  <!-- Speech Bubble -->
  <path d="M84 142c0-36 31-62 70-62s70 26 70 62-31 62-70 62c-10 0-19-2-28-5l-31 22c-4 3-9-1-8-6l7-26c-7-13-10-29-10-47z" fill="#ffffff"/>
  <rect x="145" y="102" width="18" height="80" rx="6" fill="url(#gold)"/>
  <rect x="122" y="125" width="64" height="18" rx="6" fill="url(#gold)"/>
  <text x="255" y="142" fill="#ffffff" font-family="Segoe UI, sans-serif" font-size="38" font-weight="700">Heaven's Light</text>
  <text x="255" y="186" fill="#fbbf24" font-family="Segoe UI, sans-serif" font-size="30" font-weight="700">Messenger</text>
</svg>`;

fs.writeFileSync(path.join(outDir, 'Wide310x150Logo.png'), renderSvgToPng(wideTileSvg, 310));
fs.writeFileSync(path.join(outDir, 'SplashScreen.png'), renderSvgToPng(wideTileSvg, 620));

console.log('Generated all Microsoft Store AppX/MSIX visual assets in build/appx/.');
