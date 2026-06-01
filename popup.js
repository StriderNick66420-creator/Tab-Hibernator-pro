const $ = id => document.getElementById(id);

async function getSettings() {
  return new Promise(resolve => chrome.storage.sync.get({
    enabled: true,
    idleMinutes: 20,
    whitelist: [],
    isPro: false,
    licenseKey: ""
  }, resolve));
}

async function saveSettings(updates) {
  return new Promise(resolve => chrome.storage.sync.set(updates, resolve));
}

function renderWhitelistTags(whitelist) {
  const container = $("whitelist-tags");
  container.innerHTML = "";
  whitelist.forEach((entry, i) => {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.innerHTML = `${entry}<span class="tag-remove" data-index="${i}">×</span>`;
    container.appendChild(tag);
  });
  container.querySelectorAll(".tag-remove").forEach(btn => {
    btn.addEventListener("click", async () => {
      const s = await getSettings();
      s.whitelist.splice(Number(btn.dataset.index), 1);
      await saveSettings({ whitelist: s.whitelist });
      renderWhitelistTags(s.whitelist);
    });
  });
}

function updateStatus(status) {
  $("stat-total").textContent = status.total;
  $("stat-active").textContent = status.active;
  $("stat-hibernated").textContent = status.hibernated;
}

async function init() {
  const settings = await getSettings();

  // Toggle
  $("enabled-toggle").checked = settings.enabled;
  $("toggle-label").textContent = settings.enabled ? "On" : "Off";

  // Idle slider
  $("idle-slider").value = settings.idleMinutes;
  $("idle-value").textContent = `${settings.idleMinutes} min`;

  // Whitelist
  renderWhitelistTags(settings.whitelist);

  // Pro state
  if (settings.isPro) {
    $("pro-badge").classList.add("visible");
    $("license-section").style.display = "none";
    $("free-notice").classList.remove("visible");
  } else {
    $("free-notice").classList.add("visible");
  }

  // Fetch live tab counts
  chrome.runtime.sendMessage({ type: "GET_STATUS" }, updateStatus);
}

// Toggle enabled
$("enabled-toggle").addEventListener("change", async e => {
  const enabled = e.target.checked;
  $("toggle-label").textContent = enabled ? "On" : "Off";
  await saveSettings({ enabled });
  chrome.runtime.sendMessage({ type: "SETTINGS_UPDATED" });
});

// Idle slider
$("idle-slider").addEventListener("input", e => {
  $("idle-value").textContent = `${e.target.value} min`;
});

$("idle-slider").addEventListener("change", async e => {
  await saveSettings({ idleMinutes: Number(e.target.value) });
  chrome.runtime.sendMessage({ type: "SETTINGS_UPDATED" });
});

// Add whitelist entry
$("add-whitelist").addEventListener("click", async () => {
  const input = $("whitelist-input");
  const val = input.value.trim().toLowerCase();
  if (!val) return;
  const s = await getSettings();
  if (!s.whitelist.includes(val)) {
    s.whitelist.push(val);
    await saveSettings({ whitelist: s.whitelist });
    renderWhitelistTags(s.whitelist);
  }
  input.value = "";
});

$("whitelist-input").addEventListener("keydown", e => {
  if (e.key === "Enter") $("add-whitelist").click();
});

// Hibernate now
$("hibernate-now").addEventListener("click", async () => {
  const btn = $("hibernate-now");
  btn.textContent = "Hibernating...";
  btn.disabled = true;
  chrome.runtime.sendMessage({ type: "HIBERNATE_NOW" }, () => {
    chrome.runtime.sendMessage({ type: "GET_STATUS" }, status => {
      updateStatus(status);
      btn.textContent = "Hibernate idle tabs now";
      btn.disabled = false;
    });
  });
});

// License key activation
$("activate-btn").addEventListener("click", async () => {
  const key = $("license-input").value.trim();
  const msg = $("license-msg");
  if (!key) {
    msg.textContent = "Please enter your license key.";
    msg.className = "license-msg error";
    return;
  }
  msg.textContent = "Validating...";
  msg.className = "license-msg";

  chrome.runtime.sendMessage({ type: "VALIDATE_LICENSE", key }, response => {
    if (response && response.valid) {
      msg.textContent = "Pro unlocked! Thank you.";
      msg.className = "license-msg success";
      $("pro-badge").classList.add("visible");
      $("license-section").style.display = "none";
      $("free-notice").classList.remove("visible");
    } else {
      msg.textContent = "Invalid key. Check and try again.";
      msg.className = "license-msg error";
    }
  });
});

// Options link
$("options-link").addEventListener("click", e => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

init();
