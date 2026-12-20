// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Branded Web Gateway & Iframe-Safe Reverse Proxy
// Source: https://github.com/JohnnyM122/heavens-light-messenger

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8082);
const UPSTREAM_HOST = process.env.UPSTREAM_HOST || '127.0.0.1';
const UPSTREAM_PORT = Number(process.env.UPSTREAM_PORT || 8080);
const UPSTREAM_PUBLIC_HOST = process.env.UPSTREAM_PUBLIC_HOST || 'fluxer.heavenslight.online';
const ALLOWED_FRAME_ANCESTORS =
  process.env.ALLOWED_FRAME_ANCESTORS ||
  "'self' https://heavenslight.online https://www.heavenslight.online https://social.heavenslight.online";

const STATIC_DIR = path.join(__dirname, 'static');
const WEB_ICONS_DIR = path.join(STATIC_DIR, 'web');

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function serveLocalFile(res, filePath, cacheControl = 'public, max-age=3600') {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

function rewriteCsp(rawCsp) {
  if (!rawCsp || typeof rawCsp !== 'string') return rawCsp;
  let csp = rawCsp;

  // Allow embedding inside heavenslight.online & social.heavenslight.online
  if (/frame-ancestors\s+[^;]+/i.test(csp)) {
    csp = csp.replace(/frame-ancestors\s+[^;]+/i, `frame-ancestors ${ALLOWED_FRAME_ANCESTORS}`);
  } else {
    csp += `; frame-ancestors ${ALLOWED_FRAME_ANCESTORS}`;
  }

  // Allow our branded messenger subdomain alongside fluxer subdomain on each directive
  const extraHttp = 'https://messenger.heavenslight.online';
  const extraWs = 'wss://messenger.heavenslight.online';
  for (const dir of ['script-src', 'style-src', 'img-src', 'font-src', 'worker-src', 'manifest-src']) {
    const re = new RegExp(`(${dir}\\s+[^;]+)`, 'i');
    csp = csp.replace(re, (match) => (match.includes(extraHttp) ? match : `${match} ${extraHttp}`));
  }
  csp = csp.replace(/(connect-src\s+[^;]+)/i, (match) =>
    match.includes(extraWs) ? match : `${match} ${extraHttp} ${extraWs}`
  );
  return csp;
}

function rewriteHtml(html) {
  let out = html
    .replace(/<title>[^<]*<\/title>/i, "<title>Heaven's Light Messenger</title>")
    .replace(
      /content="Fluxer is a free and open source[^"]*"/gi,
      'content="Heaven\'s Light Messenger — Christ-centered fellowship chat, voice, and video platform (AGPL-3.0 open-source fork of Fluxer)."'
    )
    .replace(/name="apple-mobile-web-app-title"\s+content="Fluxer"/gi, 'name="apple-mobile-web-app-title" content="Heaven\'s Light Messenger"')
    .replace(/name="theme-color"\s+content="[^"]*"/gi, 'name="theme-color" content="#172554"')
    .replace(/name="msapplication-TileColor"\s+content="[^"]*"/gi, 'name="msapplication-TileColor" content="#172554"')
    .replace(/name="msapplication-navbutton-color"\s+content="[^"]*"/gi, 'name="msapplication-navbutton-color" content="#172554"');

  const injection = [
    '<link rel="stylesheet" href="/hl-brand/branding.css">',
    '<script src="/hl-brand/branding.js" defer></script>'
  ].join('\n');

  if (out.includes('</head>')) {
    out = out.replace('</head>', `${injection}\n</head>`);
  } else {
    out += `\n${injection}`;
  }
  return out;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // 1. Serve our original Heaven's Light Messenger branding assets & icons
  if (urlPath === '/hl-brand/branding.css') {
    if (serveLocalFile(res, path.join(STATIC_DIR, 'branding.css'), 'public, max-age=300')) return;
  }
  if (urlPath === '/hl-brand/branding.js') {
    if (serveLocalFile(res, path.join(STATIC_DIR, 'branding.js'), 'public, max-age=300')) return;
  }
  if (urlPath === '/hl-brand/logo.svg') {
    if (serveLocalFile(res, path.join(STATIC_DIR, 'logo.svg'), 'public, max-age=86400')) return;
  }
  if (urlPath === '/manifest.json') {
    if (serveLocalFile(res, path.join(STATIC_DIR, 'manifest.json'), 'public, max-age=300')) return;
  }
  if (urlPath === '/favicon.ico') {
    if (serveLocalFile(res, path.join(WEB_ICONS_DIR, 'favicon.ico'), 'public, max-age=86400')) return;
  }
  if (urlPath.startsWith('/web/') || urlPath.startsWith('/static/web/')) {
    const base = path.basename(urlPath);
    if (serveLocalFile(res, path.join(WEB_ICONS_DIR, base), 'public, max-age=86400')) return;
  }

  // 2. Proxy everything else cleanly to upstream Fluxer container
  const forwardHeaders = { ...req.headers };
  // Keep upstream public host consistent so Fluxer's internal host/origin checks stay happy
  forwardHeaders.host = UPSTREAM_PUBLIC_HOST;

  const accept = String(req.headers.accept || '');
  const likelyHtml =
    req.method === 'GET' &&
    (accept.includes('text/html') || urlPath === '/' || urlPath === '/app' || urlPath.startsWith('/channels') || urlPath.startsWith('/login') || urlPath.startsWith('/register'));

  if (likelyHtml) {
    // Request uncompressed HTML so we can safely inject Heaven's Light Messenger branding
    forwardHeaders['accept-encoding'] = 'identity';
  }

  const upstreamReq = http.request(
    {
      hostname: UPSTREAM_HOST,
      port: UPSTREAM_PORT,
      path: req.url,
      method: req.method,
      headers: forwardHeaders
    },
    (upstreamRes) => {
      const headers = { ...upstreamRes.headers };
      delete headers['x-frame-options'];

      if (headers['content-security-policy']) {
        headers['content-security-policy'] = rewriteCsp(headers['content-security-policy']);
      }
      headers['permissions-policy'] =
        'camera=(self "https://heavenslight.online" "https://social.heavenslight.online"), microphone=(self "https://heavenslight.online" "https://social.heavenslight.online"), display-capture=(self "https://heavenslight.online" "https://social.heavenslight.online"), autoplay=(self "https://heavenslight.online" "https://social.heavenslight.online"), clipboard-write=(self "https://heavenslight.online" "https://social.heavenslight.online")';

      // Rewrite cookies to SameSite=None; Secure when embedded cross-subdomain so login works inside heavenslight.online/chat!
      if (Array.isArray(headers['set-cookie'])) {
        headers['set-cookie'] = headers['set-cookie'].map((c) => {
          let next = c;
          if (/samesite=lax/i.test(next)) {
            next = next.replace(/samesite=lax/i, 'SameSite=None');
          } else if (!/samesite=/i.test(next)) {
            next += '; SameSite=None';
          }
          if (!/;\s*secure/i.test(next)) {
            next += '; Secure';
          }
          return next;
        });
      }

      const contentType = String(headers['content-type'] || '').toLowerCase();
      const contentEncoding = String(headers['content-encoding'] || '').toLowerCase();
      if (contentType.includes('text/html') && (!contentEncoding || contentEncoding === 'identity')) {
        const chunks = [];
        upstreamRes.on('data', (chunk) => chunks.push(chunk));
        upstreamRes.on('end', () => {
          const original = Buffer.concat(chunks).toString('utf8');
          const rewritten = Buffer.from(rewriteHtml(original), 'utf8');
          delete headers['content-length'];
          delete headers['etag'];
          headers['content-length'] = String(rewritten.length);
          res.writeHead(upstreamRes.statusCode || 200, headers);
          res.end(rewritten);
        });
        return;
      }

      res.writeHead(upstreamRes.statusCode || 200, headers);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end(`Heaven's Light Messenger upstream unavailable: ${err.message}`);
  });

  req.pipe(upstreamReq);
});

// Transparent WebSocket upgrade pass-through for real-time Gateway & LiveKit voice/video
server.on('upgrade', (req, clientSocket, head) => {
  const upstreamSocket = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
    const rawHeaders = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const v = req.rawHeaders[i + 1];
      if (k.toLowerCase() === 'host') {
        rawHeaders.push(`${k}: ${UPSTREAM_PUBLIC_HOST}`);
      } else {
        rawHeaders.push(`${k}: ${v}`);
      }
    }
    upstreamSocket.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${rawHeaders.join('\r\n')}\r\n\r\n`);
    if (head && head.length) upstreamSocket.write(head);
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  upstreamSocket.on('error', () => clientSocket.destroy());
  clientSocket.on('error', () => upstreamSocket.destroy());
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Heaven's Light Messenger Branded Gateway listening on http://127.0.0.1:${PORT} -> ${UPSTREAM_HOST}:${UPSTREAM_PORT}`);
});
