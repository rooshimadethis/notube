async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (error) {
    // Tabs already open before extension install/reload need content.js injected first.
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

function isHttpUrl(url) {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
}

async function setBadge(text, color, tabId) {
  const details = tabId != null ? { text, tabId } : { text };
  await chrome.action.setBadgeText(details);
  if (color) {
    const colorDetails = tabId != null ? { color, tabId } : { color };
    await chrome.action.setBadgeBackgroundColor(colorDetails);
  }
}

async function clearBadge(tabId) {
  if (tabId != null) {
    await chrome.action.setBadgeText({ text: '', tabId });
  }
  await chrome.action.setBadgeText({ text: '' });
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: 'open-notube-articles',
    title: 'Open Saved Articles',
    contexts: ['action'],
  });
  chrome.contextMenus.create({
    id: 'open-notube',
    title: 'Open Saved Sites',
    contexts: ['action'],
  });
  chrome.contextMenus.create({
    id: 'save-link',
    title: 'Save link to NoTube',
    contexts: ['link'],
  });
});

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id || !isHttpUrl(tab.url)) {
    await setBadge('!', '#EF4444', tab?.id);
    chrome.alarms.create('clear-badge', { delayInMinutes: 1 });
    return;
  }

  try {
    await sendToTab(tab.id, { action: 'saveCurrentArticle' });
  } catch (error) {
    console.error('Failed to trigger quick save:', error);
    await setBadge('!', '#EF4444', tab.id);
    chrome.alarms.create('clear-badge', { delayInMinutes: 1 });
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'open-notube-articles' || info.menuItemId === 'open-notube') {
      const panelTab = info.menuItemId === 'open-notube-articles' ? 'articles' : 'sites';
      if (tab?.id && isHttpUrl(tab.url)) {
        await sendToTab(tab.id, { action: 'openPanel', tab: panelTab });
      } else {
        await chrome.tabs.create({ url: chrome.runtime.getURL(`app/dist/index.html?mode=panel&tab=${panelTab}`) });
      }
      return;
    }

    if (info.menuItemId === 'save-link') {
      if (!tab?.id || !isHttpUrl(tab.url) || !isHttpUrl(info.linkUrl)) {
        return;
      }
      await sendToTab(tab.id, {
        action: 'saveCurrentArticle',
        overrideArticle: {
          url: info.linkUrl,
          title: (info.selectionText || '').trim() || info.linkUrl,
        },
      });
    }
  } catch (error) {
    console.error('Context menu action failed:', error);
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  (async () => {
    try {
      if (request?.action === 'setBadge') {
        await setBadge(request.text || '', request.color, sender.tab?.id);
        chrome.alarms.create('clear-badge', { delayInMinutes: 1 });
        sendResponse({ ok: true });
        return;
      }

      if (request?.action === 'clearBadge') {
        await clearBadge(sender.tab?.id);
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false });
    } catch (error) {
      console.error('Background message error:', error);
      sendResponse({ ok: false, error: error.message });
    }
  })();
  return true;
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'clear-badge') {
    await chrome.action.setBadgeText({ text: '' });
  }
});
