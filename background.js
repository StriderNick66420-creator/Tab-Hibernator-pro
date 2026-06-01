const ALARM_NAME = "hibernation-check";
const CHECK_INTERVAL_MINUTES = 1;
const FREE_TIER_LIMIT = 10;

const DEFAULT_SETTINGS = {
  enabled: true,
  idleMinutes: 20,
  whitelist: [],
  licenseKey: "",
  isPro: false,
  suspendedCount: 0
};

async function getSettings() {
  return new Promise(resolve => {
    chrome.storage.sync.get(DEFAULT_SETTINGS, resolve);
  });
}

async function saveSettings(updates) {
  return new Promise(resolve => {
    chrome.storage.sync.set(updates, resolve);
  });
}

// Track last activity time per tab
const tabActivity = {};

chrome.tabs.onActivated.addListener(({ tabId }) => {
  tabActivity[tabId] = Date.now();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete") {
    tabActivity[tabId] = Date.now();
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  delete tabActivity[tabId];
});

// Initialise activity timestamps for all existing tabs on startup
chrome.tabs.query({}, tabs => {
  tabs.forEach(tab => {
    if (!tabActivity[tab.id]) {
      tabActivity[tab.id] = Date.now();
    }
  });
});

async function isWhitelisted(url, whitelist) {
  if (!url) return true;
  try {
    const hostname = new URL(url).hostname;
    return whitelist.some(entry => hostname.includes(entry.trim().toLowerCase()));
  } catch {
    return true;
  }
}

async function runHibernationCheck() {
  const settings = await getSettings();
  if (!settings.enabled) return;

  const now = Date.now();
  const idleThreshold = settings.idleMinutes * 60 * 1000;

  const tabs = await new Promise(resolve =>
    chrome.tabs.query({ active: false, discarded: false }, resolve)
  );

  let suspended = 0;

  for (const tab of tabs) {
    if (tab.active || tab.pinned || tab.audible) continue;
    if (await isWhitelisted(tab.url, settings.whitelist)) continue;
    if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) continue;

    const lastActive = tabActivity[tab.id] || (now - idleThreshold - 1);
    const idle = now - lastActive;

    if (idle >= idleThreshold) {
      if (!settings.isPro && suspended >= FREE_TIER_LIMIT) break;
      try {
        await chrome.tabs.discard(tab.id);
        delete tabActivity[tab.id];
        suspended++;
      } catch (e) {
        // Tab may have already been discarded or closed
      }
    }
  }

  if (suspended > 0) {
    const prev = settings.suspendedCount || 0;
    await saveSettings({ suspendedCount: prev + suspended });
    updateBadge();
  }
}

async function updateBadge() {
  const tabs = await new Promise(resolve =>
    chrome.tabs.query({ discarded: true }, resolve)
  );
  const count = tabs.length;
  chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#1D9E75" });
}

// Simple offline license key validation
// Key format: THP-XXXX-XXXX-XXXX (we check structure + a simple checksum)
function validateLicenseKey(key) {
  if (!key) return false;
  const clean = key.trim().toUpperCase();
  const pattern = /^THP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  if (!pattern.test(clean)) return false;

  // Simple checksum: sum of char codes of all alphanumeric chars must be divisible by 7
  const chars = clean.replace(/-/g, "");
  const sum = chars.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return sum % 7 === 0;
}

// Listen for messages from popup/options
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_STATUS") {
    chrome.tabs.query({}, allTabs => {
      chrome.tabs.query({ discarded: true }, discarded => {
        sendResponse({
          total: allTabs.length,
          hibernated: discarded.length,
          active: allTabs.length - discarded.length
        });
      });
    });
    return true;
  }

  if (msg.type === "HIBERNATE_NOW") {
    runHibernationCheck().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "VALIDATE_LICENSE") {
    const valid = validateLicenseKey(msg.key);
    if (valid) {
      saveSettings({ licenseKey: msg.key.trim().toUpperCase(), isPro: true })
        .then(() => sendResponse({ valid: true }));
    } else {
      sendResponse({ valid: false });
    }
    return true;
  }

  if (msg.type === "SETTINGS_UPDATED") {
    updateBadge();
    sendResponse({ ok: true });
    return true;
  }
});

// Set up recurring alarm
chrome.alarms.create(ALARM_NAME, {
  delayInMinutes: CHECK_INTERVAL_MINUTES,
  periodInMinutes: CHECK_INTERVAL_MINUTES
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) {
    runHibernationCheck();
    updateBadge();
  }
});

// Update badge on startup
updateBadge();
