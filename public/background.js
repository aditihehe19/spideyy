// Toolbar button: open the reader. If the current tab is a PDF/PPTX/arXiv (or local file), open that file directly.
const viewer = (qs = '') => chrome.runtime.getURL('index.html') + qs;
const DOC = /\.(pdf|pptx|txt|md|markdown)(?:[?#].*)?$/i;
const WEB = /^https?:\/\//i;

let lastWebTabId = null;

function rememberTab(tab) {
  if (tab && tab.id && tab.url && WEB.test(tab.url)) lastWebTabId = tab.id;
}

async function injectOverlay(tabId) {
  if (!tabId) return { ok: false, message: 'No webpage tab found. Open a website first, then right-click → “Send Spidey here”.' };
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
    return { ok: true, message: 'Spider launched on your tab! Switch to it to watch it crawl (right-click → “Send Spidey here” also works anytime).' };
  } catch (err) {
    const msg = (err && err.message) || String(err);
    if (/Cannot access|chrome:|edge:|extension/i.test(msg)) {
      return { ok: false, message: 'Chrome blocks overlays on internal/PDF-viewer tabs. Open a normal http/https webpage, or open your PDF directly in Spidey.' };
    }
    return { ok: false, message: 'Could not attach to that tab: ' + msg };
  }
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try { rememberTab(await chrome.tabs.get(tabId)); } catch { /* ignore */ }
});

chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (info.status === 'complete') rememberTab(tab);
});

chrome.action.onClicked.addListener((tab) => {
  rememberTab(tab);
  const url = tab && tab.url ? tab.url : '';
  const arx = url.match(/^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/([^?#]+?)(?:\.pdf)?(?:[?#].*)?$/i);
  let target = viewer();
  if (arx) target = viewer('?paper=' + encodeURIComponent(arx[1]));
  else if (DOC.test(url)) target = viewer('?src=' + encodeURIComponent(url));
  chrome.tabs.create({ url: target });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'spidey-link', title: 'Open link in Spidey', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'spidey-extract', title: 'Send Spidey here (floating spider)', contexts: ['page', 'selection'] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'spidey-link' && info.linkUrl) {
    chrome.tabs.create({ url: viewer('?src=' + encodeURIComponent(info.linkUrl)) });
  } else if (info.menuItemId === 'spidey-extract' && tab && tab.id) {
    rememberTab(tab);
    await injectOverlay(tab.id);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'spidey:inject-last-tab') {
    (async () => {
      let targetId = lastWebTabId;
      if (!targetId) {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const web = tabs.find((t) => t.url && WEB.test(t.url) && !t.active);
        if (web) targetId = web.id;
      }
      const res = await injectOverlay(targetId);
      sendResponse(res);
    })();
    return true;
  }
});
