(() => {
  if (window.__notubeContentLoaded) return;
  window.__notubeContentLoaded = true;

  let iframe = null;
  let currentMode = null;
  let currentTab = 'sites';
  let pendingArticle = null;
  let outsideClickHandler = null;

  function getMetaContent(selectors) {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const value = el?.getAttribute('content')?.trim();
      if (value) return value;
    }
    return '';
  }

  function normalizeWhitespace(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function truncateText(text, maxLength) {
    const clean = normalizeWhitespace(text);
    if (clean.length <= maxLength) return clean;
    return clean.slice(0, maxLength - 1).trimEnd() + '…';
  }

  function resolveHttpUrl(rawUrl, baseUrl) {
    if (!rawUrl) return null;
    try {
      const parsed = new URL(rawUrl, baseUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {
      // Ignore malformed URLs
    }
    return null;
  }

  function extractPageArticle(overrideArticle) {
    if (overrideArticle && overrideArticle.url) {
      let source = 'Saved';
      try {
        source = new URL(overrideArticle.url).hostname.replace(/^www\./, '') || 'Saved';
      } catch {
        // Fallback to 'Saved'
      }
      return {
        url: overrideArticle.url,
        title: normalizeWhitespace(overrideArticle.title) || overrideArticle.url,
        description: '',
        source,
        imageUrl: null,
      };
    }

    const url = window.location.href;
    const title =
      normalizeWhitespace(
        getMetaContent(['meta[property="og:title"]', 'meta[name="twitter:title"]']) ||
          document.title ||
          window.location.hostname
      ) || url;

    const description = truncateText(
      getMetaContent([
        'meta[property="og:description"]',
        'meta[name="description"]',
        'meta[name="twitter:description"]',
      ]),
      280
    );

    const rawImage = getMetaContent([
      'meta[property="og:image"]',
      'meta[name="twitter:image"]',
    ]);
    const imageUrl = resolveHttpUrl(rawImage, url);

    const source =
      normalizeWhitespace(
        getMetaContent([
          'meta[property="og:site_name"]',
          'meta[name="application-name"]',
        ])
      ) ||
      window.location.hostname.replace(/^www\./, '') ||
      'Saved';

    return {
      url,
      title,
      description,
      source,
      imageUrl,
    };
  }

  function closeIframe() {
    if (outsideClickHandler) {
      document.removeEventListener('click', outsideClickHandler);
      outsideClickHandler = null;
    }
    if (iframe) {
      iframe.remove();
      iframe = null;
    }
    currentMode = null;
    currentTab = 'sites';
    pendingArticle = null;
  }

  function openIframe({ mode, article = null, tab = 'sites' }) {
    closeIframe();

    currentMode = mode;
    pendingArticle = article;

    iframe = document.createElement('iframe');
    iframe.id = 'notube-popup-iframe';
    iframe.style.position = 'fixed';
    iframe.style.zIndex = '2147483647';
    iframe.style.border = 'none';
    iframe.style.boxShadow = '0 12px 32px rgba(0, 0, 0, 0.35)';

    const baseUrl = chrome.runtime.getURL('app/dist/index.html');
    if (mode === 'quickSave') {
      iframe.style.top = '16px';
      iframe.style.right = '16px';
      iframe.style.width = '360px';
      iframe.style.height = '96px';
      iframe.style.borderRadius = '14px';
      iframe.style.backgroundColor = 'transparent';
      iframe.style.transition = 'width 0.18s ease, height 0.18s ease';
      iframe.src = `${baseUrl}?mode=quickSave&t=${Date.now()}`;
    } else {
      currentTab = tab === 'articles' ? 'articles' : 'sites';
      iframe.style.top = '20px';
      iframe.style.right = '20px';
      iframe.style.width = '420px';
      iframe.style.height = '600px';
      iframe.style.borderRadius = '15px';
      iframe.style.backgroundColor = '#0f172a';
      iframe.src =
        `${baseUrl}?mode=panel&tab=${currentTab}&t=${Date.now()}` +
        `&currentUrl=${encodeURIComponent(window.location.href)}` +
        `&currentTitle=${encodeURIComponent(document.title)}`;

      outsideClickHandler = (event) => {
        if (iframe && !iframe.contains(event.target)) {
          closeIframe();
        }
      };
      document.addEventListener('click', outsideClickHandler);
    }

    document.body.appendChild(iframe);
  }

  function togglePanel(requestedTab) {
    const targetTab = requestedTab === 'articles'
      ? 'articles'
      : requestedTab === 'sites'
        ? 'sites'
        : null;

    if (iframe && currentMode === 'panel') {
      if (targetTab && targetTab !== currentTab && iframe.contentWindow) {
        currentTab = targetTab;
        const targetOrigin = new URL(iframe.src).origin;
        iframe.contentWindow.postMessage(
          { type: 'NOTUBE_SET_TAB', tab: targetTab },
          targetOrigin
        );
      } else {
        closeIframe();
      }
    } else {
      openIframe({ mode: 'panel', tab: targetTab || 'sites' });
    }
  }

  window.addEventListener('message', (event) => {
    if (!iframe || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'NOTUBE_READY') {
      if (pendingArticle && iframe.contentWindow) {
        const targetOrigin = new URL(iframe.src).origin;
        iframe.contentWindow.postMessage(
          { type: 'NOTUBE_ARTICLE_PAYLOAD', article: pendingArticle },
          targetOrigin
        );
      }
      return;
    }

    if (data.type === 'RESIZE_NOTUBE_POPUP') {
      if (typeof data.width === 'number') {
        const clampedWidth = Math.min(460, Math.max(260, Math.round(data.width)));
        iframe.style.width = `${clampedWidth}px`;
      }
      if (typeof data.height === 'number') {
        const clampedHeight = Math.min(600, Math.max(72, Math.round(data.height)));
        iframe.style.height = `${clampedHeight}px`;
      }
      return;
    }

    if (data.type === 'NOTUBE_TAB_CHANGED' && (data.tab === 'sites' || data.tab === 'articles')) {
      currentTab = data.tab;
      return;
    }

    if (data.type === 'OPEN_NOTUBE_SAVED_SITES' && currentMode === 'quickSave') {
      openIframe({ mode: 'panel' });
      return;
    }

    if (data.type === 'CLOSE_NOTUBE_POPUP') {
      closeIframe();
    }
  });

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request?.action === 'saveCurrentArticle') {
      const article = extractPageArticle(request.overrideArticle);
      openIframe({ mode: 'quickSave', article });
      sendResponse({ ok: true });
      return false;
    }

    if (request?.action === 'openPanel') {
      togglePanel(request.tab);
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
