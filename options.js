const $ = id => document.getElementById(id);

const DEFAULTS = {
  enabled: true,
  idleMinutes: 20,
  whitelist: [],
  isPro: false,
  licenseKey: ""
};

async function getSettings() {
  return new Promise(resolve => chrome.storage.sync.get(DEFAULTS, resolve));
}

async function saveSettings(updates) {
  return new Promise(resolve => chrome.storage.sync.set(updates, resolve));
}

function renderTags(whitelist) {
  const container = $("wl-tags");
  container.innerHTML = "";
  whitelist.forEach((entry, i) => {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.innerHTML = `${entry}<span class="tag-remove" data-i="${i}">×</span>`;
    container.appendChild(tag);
  });
  container.querySelectorAll(".tag-remove").forEach(btn => {
    btn.addEventListener("click", async () => {
      const s = await getSettings();
      s.whitelist.splice(Number(btn.dataset.i), 1);
      await saveSettings({ whitelist: s.whitelist });
      renderTags(s.whitelist);
    });
  });
}

function showProActive(key) {
  $("pro-active-view").classList.add("visible");
  $("pro-activate-view").style.display = "none";
  $("pro-key-display").textContent = key ? `Key: ${key}` : "";
}

async function init() {
  const s = await getSettings();

  $("enabled").checked = s.enabled;
  $("idle-minutes").value = s.idleMinutes;
  $("idle-val").textContent = `${s.idleMinutes} min`;
  renderTags(s.whitelist);

  if (s.isPro) showProActive(s.licenseKey);

  // Fetch stats
  chrome.runtime.sendMessage({ type: "GET_STATUS" }, status => {
    if (status) {
      $("s-total").textContent = status.total;
      $("s-active").textContent = status.active;
      $("s-hibernated").textContent = status.hibernated;
    }
  });
}

$("idle-minutes").addEventListener("input", e => {
  $("idle-val").textContent = `${e.target.value} min`;
});

$("wl-add").addEventListener("click", async () => {
  const input = $("wl-input");
  const val = input.value.trim().toLowerCase();
  if (!val) return;
  const s = await getSettings();
  if (!s.whitelist.includes(val)) {
    s.whitelist.push(val);
    await saveSettings({ whitelist: s.whitelist });
    renderTags(s.whitelist);
  }
  input.value = "";
});

$("wl-input").addEventListener("keydown", e => {
  if (e.key === "Enter") $("wl-add").click();
});

$("save-btn").addEventListener("click", async () => {
  const s = await getSettings();
  await saveSettings({
    enabled: $("enabled").checked,
    idleMinutes: Number($("idle-minutes").value),
    whitelist: s.whitelist
  });
  chrome.runtime.sendMessage({ type: "SETTINGS_UPDATED" });
  const msg = $("save-msg");
  msg.textContent = "Settings saved!";
  setTimeout(() => { msg.textContent = ""; }, 2000);
});

$("activate-btn").addEventListener("click", () => {
  const key = $("license-key").value.trim();
  const statusEl = $("license-status");
  if (!key) {
    statusEl.textContent = "Enter your license key above.";
    statusEl.className = "license-status status-error";
    return;
  }
  statusEl.textContent = "Validating...";
  statusEl.className = "license-status";

  chrome.runtime.sendMessage({ type: "VALIDATE_LICENSE", key }, response => {
    if (response && response.valid) {
      statusEl.textContent = "Pro unlocked successfully!";
      statusEl.className = "license-status status-success";
      showProActive(key.toUpperCase());
    } else {
      statusEl.textContent = "Invalid license key. Please check and try again.";
      statusEl.className = "license-status status-error";
    }
  });
});

init();
