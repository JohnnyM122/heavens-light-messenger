// SPDX-License-Identifier: AGPL-3.0-or-later
// Heaven's Light Messenger — Client-side Trademark Replacement & AGPL-3.0 Source Notice
// Source: https://github.com/JohnnyM122/heavens-light-messenger

(function () {
  const BRAND_NAME = "Heaven's Light Messenger";
  const SOURCE_URL = 'https://github.com/JohnnyM122/heavens-light-messenger';

  function updateTitle() {
    if (document.title && /fluxer/i.test(document.title)) {
      document.title = document.title.replace(/fluxer/gi, BRAND_NAME);
    } else if (!document.title) {
      document.title = BRAND_NAME;
    }
  }

  function replaceFluxerTextNodes(root) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent) continue;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || parent.isContentEditable) {
        continue;
      }
      // Do not rewrite user chat messages — only UI labels/headings/titles outside message content
      if (parent.closest('[data-message-id], [class*="messageContent"], [class*="markup"]')) {
        continue;
      }
      if (node.nodeValue && /\bFluxer\b/.test(node.nodeValue)) {
        node.nodeValue = node.nodeValue.replace(/\bFluxer\b/g, BRAND_NAME);
      }
    }
  }

  function ensureBrandBadge() {
    // Only show floating badge when opened standalone (not embedded inside heavenslight.online/chat which already displays its own bar)
    if (window.self !== window.top) return;
    if (document.getElementById('hlm-brand-badge')) return;
    const a = document.createElement('a');
    a.id = 'hlm-brand-badge';
    a.href = SOURCE_URL;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = "Heaven's Light Messenger — Open-Source AGPL-3.0 Fork";
    a.innerHTML =
      '<img src="/hl-brand/logo.svg" alt="" />' +
      '<span>Heaven\'s Light Messenger</span>' +
      '<span class="hlm-gold">AGPL-3.0 Source ↗</span>';
    document.body.appendChild(a);
  }

  function runBrandPass() {
    updateTitle();
    replaceFluxerTextNodes(document.body);
    ensureBrandBadge();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runBrandPass);
  } else {
    runBrandPass();
  }

  let debounceTimer = null;
  const observer = new MutationObserver(() => {
    updateTitle();
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      replaceFluxerTextNodes(document.body);
      ensureBrandBadge();
    }, 180);
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }
})();
