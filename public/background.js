// Spidey background worker. Uses only activeTab (no "tabs" permission), so Chrome shows no history warning.
const viewer = (qs = '') => chrome.runtime.getURL('index.html') + qs;
const DOC = /\.(pdf|pptx|txt|md|markdown)(?:[?#].*)?$/i;
const WEB = /^https?:\/\//i;
const ARXIV = /^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/([^?#]+?)(?:\.pdf)?(?:[?#].*)?$/i;

async function injectOverlay(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
    return true;
  } catch {
    return false; // chrome:// pages, the Web Store, the built-in PDF viewer, ...
  }
}
const openReader = (qs) => chrome.tabs.create({ url: viewer(qs) });

// Toolbar button: arXiv and document tabs open in the reader; any other web page gets the floating spider; everything else opens the reader.
chrome.action.onClicked.addListener(async (tab) => {
  const url = (tab && tab.url) || '';
  const arx = url.match(ARXIV);
  if (arx) return openReader('?paper=' + encodeURIComponent(arx[1]));
  if (DOC.test(url)) return openReader('?src=' + encodeURIComponent(url));
  if (WEB.test(url) && tab.id != null && (await injectOverlay(tab.id))) return;
  openReader();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'spidey-link', title: 'Open link in Spidey reader', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'spidey-page', title: 'Send Spidey here (floating spider)', contexts: ['page', 'selection'] });
    chrome.contextMenus.create({ id: 'spidey-reader', title: 'Open Spidey reader', contexts: ['action'] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'spidey-link' && info.linkUrl) openReader('?src=' + encodeURIComponent(info.linkUrl));
  else if (info.menuItemId === 'spidey-reader') openReader();
  else if (info.menuItemId === 'spidey-page' && tab && tab.id != null) await injectOverlay(tab.id);
});

// The floating dock has a "Reader" button
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'spidey:open-reader') openReader();
});
