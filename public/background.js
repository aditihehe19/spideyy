// Toolbar button: open the reader. If the current tab is a PDF/PPTX (or any local file), open that file directly.
const viewer = (qs = '') => chrome.runtime.getURL('index.html') + qs;
const DOC = /\.(pdf|pptx|txt|md|markdown)(?:[?#].*)?$/i;

chrome.action.onClicked.addListener((tab) => {
  const url = tab && tab.url ? tab.url : '';
  const arx = url.match(/^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/([^?#]+?)(?:\.pdf)?(?:[?#].*)?$/i);
  let target = viewer();
  if (arx) target = viewer('?paper=' + encodeURIComponent(arx[1]));
  else if (DOC.test(url)) target = viewer('?src=' + encodeURIComponent(url));
  chrome.tabs.create({ url: target });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'spidey-link', title: 'Open link in Spidey', contexts: ['link'] });
});
chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'spidey-link' && info.linkUrl) chrome.tabs.create({ url: viewer('?src=' + encodeURIComponent(info.linkUrl)) });
});
