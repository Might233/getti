// Keeps the toolbar badge in step with today's check-in and sends the optional daily reminder.
importScripts('core.js');
const G = self.Getti;
const REMINDED = 'getti.reminded';

function refresh() {
  G.load().then((s) => {
    const today = G.dayKey();
    const waiting = s.goals.length > 0 && !G.checked(s, today);
    chrome.action.setBadgeBackgroundColor({ color: '#ffcc33' });
    chrome.action.setBadgeText({ text: waiting ? '!' : '' });
    if (!waiting || !s.remind.on || new Date().getHours() < s.remind.hour) return;
    chrome.storage.local.get(REMINDED, (r) => {
      if (r[REMINDED] === today) return;
      chrome.storage.local.set({ [REMINDED]: today });
      chrome.notifications.create('getti-daily', {
        type: 'basic', iconUrl: 'icons/icon128.png',
        title: G.tr(s, 'notifTitle'), message: G.tr(s, 'notifBody'),
      });
    });
  });
}

function start() {
  chrome.alarms.create('getti-tick', { periodInMinutes: 15 });
  refresh();
}
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
chrome.alarms.onAlarm.addListener(refresh);
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[G.KEY]) refresh(); });
// Clicking the reminder opens the panel where you are: the page pet first, the toolbar popup
// next, the goals page only when neither is possible.
chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const res = await chrome.tabs.sendMessage(tab.id, { getti: 'open' });
    if (res && res.ok) return;
  } catch (e) { /* no pet on this page */ }
  try { await chrome.action.openPopup(); } catch (e) { chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') }); }
});
