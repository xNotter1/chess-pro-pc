(function () {
  "use strict";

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
    eloLimit: 0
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
    eloLimit: document.getElementById("eloLimit")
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
      eloLimit: Number(els.eloLimit.value)
    });
  }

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
