import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const assetsDir = path.join(rootDir, 'assets');
const webIconsDir = path.join(rootDir, 'web-icons');
fs.mkdirSync(webIconsDir, { recursive: true });

const svg = fs.readFileSync(path.join(assetsDir, 'logo.svg'), 'utf8');

function renderPng(size) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: size } });
  return resvg.render().asPng();
}

// Write PNG icons for Desktop App & Web Branding Overlay
const sizes = [
  { size: 16, files: [path.join(webIconsDir, 'favicon-16x16.png')] },
  { size: 32, files: [path.join(webIconsDir, 'favicon-32x32.png'), path.join(assetsDir, 'tray.png')] },
  { size: 150, files: [path.join(webIconsDir, 'mstile-150x150.png')] },
  { size: 180, files: [path.join(webIconsDir, 'apple-touch-icon.png')] },
  { size: 192, files: [path.join(webIconsDir, 'android-chrome-192x192.png')] },
  { size: 256, files: [path.join(assetsDir, 'icon-256.png')] },
  { size: 512, files: [path.join(webIconsDir, 'android-chrome-512x512.png'), path.join(assetsDir, 'icon.png')] }
];

const pngMap = new Map();
for (const entry of sizes) {
  const buf = renderPng(entry.size);
  pngMap.set(entry.size, buf);
  for (const out of entry.files) {
    fs.writeFileSync(out, buf);
  }
}

// Build valid multi-resolution Windows ICO (16, 32, 48, 256) with embedded PNG frames
const icoSizes = [16, 32, 48, 256];
const frames = icoSizes.map((s) => ({ size: s, data: pngMap.get(s) || renderPng(s) }));
const headerSize = 6 + frames.length * 16;
let offset = headerSize;
const header = Buffer.alloc(headerSize);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // ICO type
header.writeUInt16LE(frames.length, 4);

frames.forEach((f, idx) => {
  const pos = 6 + idx * 16;
  header.writeUInt8(f.size >= 256 ? 0 : f.size, pos);
  header.writeUInt8(f.size >= 256 ? 0 : f.size, pos + 1);
  header.writeUInt8(0, pos + 2);
  header.writeUInt8(0, pos + 3);
  header.writeUInt16LE(1, pos + 4);
  header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(f.data.length, pos + 8);
  header.writeUInt32LE(offset, pos + 12);
  offset += f.data.length;
});

const icoBuf = Buffer.concat([header, ...frames.map((f) => f.data)]);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), icoBuf);
fs.writeFileSync(path.join(webIconsDir, 'favicon.ico'), icoBuf);

console.log('Generated Heaven\'s Light Messenger PNG & ICO icon assets successfully.');
