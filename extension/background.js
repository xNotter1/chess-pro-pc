let creatingOffscreen = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureOffscreenDocument() {
  const offscreenUrl = chrome.runtime.getURL("offscreen.html");
  if (chrome.runtime.getContexts) {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl]
    });
    if (existing.length > 0) return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["WORKERS"],
    justification: "Run Stockfish WebAssembly engine in a Web Worker for real-time move analysis."
  });

  try {
    await creatingOffscreen;
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    if (!/single offscreen/i.test(msg)) {
      throw err;
    }
  } finally {
    creatingOffscreen = null;
  }
}

async function recreateOffscreenDocument() {
  try {
    if (chrome.offscreen && chrome.offscreen.closeDocument) {
      await chrome.offscreen.closeDocument();
    }
  } catch (_) {}
  await ensureOffscreenDocument();
}

function sendMessageWithTimeout(payload, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("Offscreen response timeout"));
    }, timeoutMs);

    chrome.runtime.sendMessage(payload).then(
      (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function sendToOffscreenWithRetry(payload, maxAttempts = 6) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await ensureOffscreenDocument();
      const response = await sendMessageWithTimeout(payload, 5000);
      if (response !== undefined) {
        return response;
      }
      lastError = new Error("Offscreen returned empty response");
    } catch (err) {
      lastError = err;
      if (err && /Offscreen response timeout/i.test(err.message || "")) {
        await recreateOffscreenDocument();
      }
    }
    if (attempt < maxAttempts) {
      await sleep(80 * attempt);
    }
  }
  throw lastError || new Error("Failed to reach offscreen engine");
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === "OPEN_HUB_REVIEW") {
    const openTab = () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("hub.html?autoReview=1") });
    };
    if (message.gameInfo && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ pendingReviewGame: message.gameInfo }, openTab);
    } else {
      openTab();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (!message || message.type !== "ANALYZE_POSITION") {
    return false;
  }

  (async () => {
    try {
      const response = await sendToOffscreenWithRetry({
        type: "OFFSCREEN_ANALYZE",
        fen: message.fen,
        movetimeMs: message.movetimeMs,
        eloLimit: message.eloLimit || 0,
        wantThreat: Boolean(message.wantThreat),
        positionCounts: message.positionCounts || null,
        requestId: message.requestId
      });
      sendResponse(response);
    } catch (err) {
      sendResponse({
        ok: false,
        requestId: message.requestId,
        error: err && err.message ? err.message : String(err)
      });
    }
  })();

  return true;
});
