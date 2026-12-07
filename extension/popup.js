(function () {
  "use strict";

  const { compareSemver } = globalThis.ChessBoardArrowsLogic || {};

  const DEFAULT_SETTINGS = {
    enabled: true,
    showBrilliant: true,
    showBest: true,
    showMedium: true,
    showBad: true,
    showThreat: true,
    showReply: false,
    showEvalBar: true,
    adFree: true,
    movetimeMs: 450,
    eloLimit: 0,
    arrowTheme: "neon",
    arrowScale: 1.0,
    arrowOpacity: 0.92,
    focusBestOnly: false,
    showHud: true,
    showHanging: true,
    showSyzygy: true
  };

  const els = {
    enabled: document.getElementById("enabled"),
    showBrilliant: document.getElementById("showBrilliant"),
    showBest: document.getElementById("showBest"),
    showMedium: document.getElementById("showMedium"),
    showBad: document.getElementById("showBad"),
    showThreat: document.getElementById("showThreat"),
    showReply: document.getElementById("showReply"),
    showEvalBar: document.getElementById("showEvalBar"),
    adFree: document.getElementById("adFree"),
    movetimeMs: document.getElementById("movetimeMs"),
    eloLimit: document.getElementById("eloLimit"),
    arrowTheme: document.getElementById("arrowTheme"),
    arrowScale: document.getElementById("arrowScale"),
    arrowOpacity: document.getElementById("arrowOpacity"),
    focusBestOnly: document.getElementById("focusBestOnly"),
    showHud: document.getElementById("showHud"),
    showHanging: document.getElementById("showHanging"),
    showSyzygy: document.getElementById("showSyzygy")
  };

  chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
    els.enabled.checked = Boolean(stored.enabled);
    els.showBrilliant.checked = Boolean(stored.showBrilliant);
    els.showBest.checked = Boolean(stored.showBest);
    els.showMedium.checked = Boolean(stored.showMedium);
    els.showBad.checked = Boolean(stored.showBad);
    els.showThreat.checked = Boolean(stored.showThreat);
    els.showReply.checked = Boolean(stored.showReply);
    els.showEvalBar.checked = Boolean(stored.showEvalBar);
    els.adFree.checked = Boolean(stored.adFree);
    els.movetimeMs.value = String(stored.movetimeMs || 450);
    els.eloLimit.value = String(stored.eloLimit || 0);
    if (els.arrowTheme) els.arrowTheme.value = String(stored.arrowTheme || "neon");
    if (els.arrowScale) els.arrowScale.value = String(stored.arrowScale || 1);
    if (els.arrowOpacity) els.arrowOpacity.value = String(stored.arrowOpacity || 0.92);
    if (els.focusBestOnly) els.focusBestOnly.checked = Boolean(stored.focusBestOnly);
    if (els.showHud) els.showHud.checked = Boolean(stored.showHud);
    if (els.showHanging) els.showHanging.checked = Boolean(stored.showHanging);
    if (els.showSyzygy) els.showSyzygy.checked = Boolean(stored.showSyzygy);
  });

  function save() {
    chrome.storage.local.set({
      enabled: els.enabled.checked,
      showBrilliant: els.showBrilliant.checked,
      showBest: els.showBest.checked,
      showMedium: els.showMedium.checked,
      showBad: els.showBad.checked,
      showThreat: els.showThreat.checked,
      showReply: els.showReply.checked,
      showEvalBar: els.showEvalBar.checked,
      adFree: els.adFree.checked,
      movetimeMs: Number(els.movetimeMs.value),
      eloLimit: Number(els.eloLimit.value),
      arrowTheme: els.arrowTheme ? els.arrowTheme.value : "neon",
      arrowScale: els.arrowScale ? Number(els.arrowScale.value) : 1.0,
      arrowOpacity: els.arrowOpacity ? Number(els.arrowOpacity.value) : 0.92,
      focusBestOnly: els.focusBestOnly ? els.focusBestOnly.checked : false,
      showHud: els.showHud ? els.showHud.checked : true,
      showHanging: els.showHanging ? els.showHanging.checked : true,
      showSyzygy: els.showSyzygy ? els.showSyzygy.checked : true
    });
  }

  function showUpdateBanner(latestTag, releaseUrl) {
    const banner = document.getElementById("updateBanner");
    if (!banner) return;
    banner.textContent = `Yeni sürüm (${latestTag}) çıktı! İndirmek için tıkla →`;
    if (releaseUrl) banner.href = releaseUrl;
    banner.style.display = "block";
  }

  function checkForUpdates() {
    if (typeof compareSemver !== "function" || !chrome.runtime.getManifest) return;
    const currentVersion = chrome.runtime.getManifest().version || "2.2.0";
    const sixHoursMs = 6 * 60 * 60 * 1000;

    chrome.storage.local.get(["updateCheckCache"], (stored) => {
      const cache = stored && stored.updateCheckCache;
      if (cache && Date.now() - cache.checkedAt < sixHoursMs && cache.tagName) {
        if (compareSemver(currentVersion, cache.tagName) > 0) {
          showUpdateBanner(cache.tagName, cache.htmlUrl);
        }
        return;
      }

      fetch("https://api.github.com/repos/xNotter1/chess-pro-pc/releases/latest", {
        headers: { Accept: "application/vnd.github+json" }
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !data.tag_name) return;
          chrome.storage.local.set({
            updateCheckCache: {
              checkedAt: Date.now(),
              tagName: data.tag_name,
              htmlUrl: data.html_url || "https://github.com/xNotter1/chess-pro-pc/releases/latest"
            }
          });
          if (compareSemver(currentVersion, data.tag_name) > 0) {
            showUpdateBanner(data.tag_name, data.html_url);
          }
        })
        .catch(() => {});
    });
  }

  checkForUpdates();

  for (const el of Object.values(els)) {
    if (el) el.addEventListener("change", save);
  }

  const liveStatusBox = document.getElementById("liveStatusBox");
  const forceRefreshBtn = document.getElementById("forceRefreshBtn");

  function refreshLiveStatus() {
    if (!liveStatusBox || !chrome.tabs) return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        liveStatusBox.textContent = "Aktif sekme bulunamadı.";
        return;
      }
      chrome.tabs.sendMessage(tab.id, { type: "GET_DEBUG_STATUS" }, (info) => {
        if (chrome.runtime.lastError || !info) {
          liveStatusBox.textContent = "Bu sekmede eklenti bağlı değil (sekmeyi F5 ile yenile).";
          return;
        }
        const turnText = info.turn === "w" ? "Beyaz" : (info.turn === "b" ? "Siyah" : "?");
        const meText = info.myColor === "w" ? "Beyaz" : (info.myColor === "b" ? "Siyah" : "?");
        const errPart = info.lastError ? ` • Hata: ${info.lastError}` : "";
        liveStatusBox.textContent = `Durum: ${info.status} • ${info.arrows || 0} ok • Sıra: ${turnText} (Sen: ${meText}) • ${info.pieces || 0} taş${errPart}`;
      });
    });
  }

  refreshLiveStatus();

  if (forceRefreshBtn) {
    forceRefreshBtn.addEventListener("click", () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        if (!tab || !tab.id) return;
        chrome.tabs.sendMessage(tab.id, { type: "FORCE_REFRESH_ARROWS" }, () => {
          if (chrome.runtime.lastError && liveStatusBox) {
            liveStatusBox.textContent = "Sekme bağlı değil — önce sayfayı F5 ile yenileyin.";
            return;
          }
          setTimeout(refreshLiveStatus, 700);
        });
      });
    });
  }

  const openHubBtn = document.getElementById("openHubBtn");
  if (openHubBtn) {
    openHubBtn.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("hub.html") });
    });
  }

  const reviewActiveTabBtn = document.getElementById("reviewActiveTabBtn");
  if (reviewActiveTabBtn) {
    reviewActiveTabBtn.addEventListener("click", () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        if (!tab || !tab.id) {
          chrome.tabs.create({ url: chrome.runtime.getURL("hub.html") });
          return;
        }
        chrome.tabs.sendMessage(tab.id, { type: "EXTRACT_PAGE_GAME" }, (gameInfo) => {
          if (chrome.runtime.lastError || !gameInfo) {
            const fallback = tab.url ? { url: tab.url } : null;
            if (fallback) {
              chrome.storage.local.set({ pendingReviewGame: fallback }, () => {
                chrome.tabs.create({ url: chrome.runtime.getURL("hub.html?autoReview=1") });
              });
            } else {
              chrome.tabs.create({ url: chrome.runtime.getURL("hub.html") });
            }
            return;
          }
          chrome.storage.local.set({ pendingReviewGame: gameInfo }, () => {
            chrome.tabs.create({ url: chrome.runtime.getURL("hub.html?autoReview=1") });
          });
        });
      });
    });
  }
})();
