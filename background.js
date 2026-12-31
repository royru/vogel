// "Vogel vor Vergnügen": keeps a new tab from opening a listed website before one guess.
// The state of each new tab is in storage.session: { held: address wanted, count: attempts to leave, back: returning, free: guess made }.
import { isBlocked, parseSites } from './sites.js';

const NEW_TAB = ['chrome://newtab/', chrome.runtime.getURL('newtab.html')];
const read = async key => (await chrome.storage.session.get(key))[key];
const write = (key, value) => chrome.storage.session.set({ [key]: value });
const listed = async url => isBlocked(url, parseSites((await chrome.storage.local.get('blocklist')).blocklist ?? ''));

// One event after the other, so that they cannot overtake each other.
let queue = Promise.resolve();
const inOrder = handler => details => {
  // Pages that Chrome preloads while you type count only once they are shown.
  if (details.parentFrameId !== -1 || details.documentLifecycle === 'prerender') return;
  queue = queue.then(() => handler(details)).catch(console.error);
};
const hold = (key, state, url, back) => write(key, { held: url, count: (state.count ?? 0) + 1, back });

chrome.webNavigation.onBeforeNavigate.addListener(inOrder(async ({ tabId, url }) => {
  const key = `tab${tabId}`, state = await read(key);
  if (!state || state.free || !await listed(url)) return;
  await hold(key, state, url, false);
  await chrome.tabs.update(tabId, { url: chrome.runtime.getURL('stay.html') });
}));

// Second net, for redirects, preloaded pages and sites that open faster than they can be cancelled.
chrome.webNavigation.onCommitted.addListener(inOrder(async ({ tabId, url }) => {
  const key = `tab${tabId}`, state = await read(key);
  if (NEW_TAB.includes(url)) return write(key, state?.back ? { ...state, back: false } : {});
  if (!state) return;
  if (state.free || !await listed(url)) return chrome.storage.session.remove(key);
  await hold(key, state, url, true);
  await chrome.tabs.update(tabId, { url: 'chrome://newtab/' });
}));

chrome.tabs.onRemoved.addListener(tabId => chrome.storage.session.remove(`tab${tabId}`));

// Opening stay.html answers "204 No Content", which makes Chrome cancel the visit and keep the current page.
// Without a content type, Chrome would list it as a failed download.
addEventListener('fetch', e => {
  if (new URL(e.request.url).pathname === '/stay.html') e.respondWith(new Response(null, { status: 204, headers: { 'Content-Type': 'text/html' } }));
});
