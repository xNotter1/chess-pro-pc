(function () {
  "use strict";

  const {
    PIECE_CLASS_TO_FEN,
    parseLichessPieceClasses,
    coordsToSquareCode,
    parseLichessTransformToSquareCode,
    detectTurnFromLastMoveSquares,
    updateCastlingState,
    castlingStateToString,
    detectEnPassantSquare,
    evalToWhitePercent,
    buildFenFromPieces,
    isKingInCheck,
    squareNameToSvgCenter,
    parseUciMove,
    findHangingPieces,
    detectOpeningFromFen
  } = globalThis.ChessBoardArrowsLogic;

  const { createSeamlessArrow } = globalThis.ChessBoardUi;

  const IS_LICHESS = /(^|\.)lichess\.org$/i.test(window.location.hostname);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const OVERLAY_ID = "cba-arrow-overlay";
  const EVAL_BAR_ID = "cba-eval-bar";
  const HUD_ID = "cba-hud-strip";
  const ANIM_STYLE_ID = "cba-anim-style";
  const REVIEW_FAB_ID = "cba-review-fab";
  const START_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

  const ARROW_THEMES = {
    neon: {
      style: "neon",
      widthMul: 1.0,
      filter: "url(#cba-arrow-glow)",
      brilliant: { color: "#0891b2", colorEnd: "#67e8f9" },
      best: { color: "#16a34a", colorEnd: "#4ade80" },
      medium: { color: "#d97706", colorEnd: "#fbbf24" },
      bad: { color: "#dc2626", colorEnd: "#f87171" },
      threat: { color: "#9333ea", colorEnd: "#d8b4fe" },
      reply: { color: "#cbd5e1", colorEnd: "#ffffff" }
    },
    classic: {
      style: "classic",
      widthMul: 1.0,
      filter: "url(#cba-arrow-shadow)",
      brilliant: { color: "#0891b2", colorEnd: "#22d3ee" },
      best: { color: "#15803d", colorEnd: "#22c55e" },
      medium: { color: "#ca8a04", colorEnd: "#eab308" },
      bad: { color: "#b91c1c", colorEnd: "#ef4444" },
      threat: { color: "#7e22ce", colorEnd: "#c084fc" },
      reply: { color: "#e2e8f0", colorEnd: "#f8fafc" }
    },
    minimal: {
      style: "minimal",
      widthMul: 0.78,
      filter: "url(#cba-arrow-shadow)",
      brilliant: { color: "#06b6d4", colorEnd: "#67e8f9" },
      best: { color: "#10b981", colorEnd: "#6ee7b7" },
      medium: { color: "#f59e0b", colorEnd: "#fcd34d" },
      bad: { color: "#ef4444", colorEnd: "#fca5a5" },
      threat: { color: "#a855f7", colorEnd: "#d8b4fe" },
      reply: { color: "#cbd5e1", colorEnd: "#f8fafc" }
    },
    cyber: {
      style: "cyber",
      widthMul: 1.04,
      filter: "url(#cba-arrow-glow)",
      brilliant: { color: "#00c4a7", colorEnd: "#72efdd" },
      best: { color: "#0096c7", colorEnd: "#4cc9f0" },
      medium: { color: "#eab308", colorEnd: "#fde047" },
      bad: { color: "#e11d74", colorEnd: "#fb7185" },
      threat: { color: "#7c3aed", colorEnd: "#c084fc" },
      reply: { color: "#e2e8f0", colorEnd: "#ffffff" }
    }
  };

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

  let settings = { ...DEFAULT_SETTINGS };
  let activeBoard = null;
  let boardObserver = null;
  let orientationObserver = null;
  let boardResizeObserver = null;
  let docObserver = null;
  let lastRenderedStateKey = "";
  let pendingStateKey = "";
  let pendingRequestStartedAt = 0;
  let consecutiveFailures = 0;
  let lastFailureAt = 0;
  let animWaitStart = 0;
  let lastEpSquare = "-";
  let lastHref = window.location.href;
  let retryTimer = null;
  let pendingForce = false;
  let checkScheduledAt = 0;
  let requestCounter = 0;
  let lastObservedFlipped = null;
  let lastRenderedFen = "";
  let currentOpeningName = "";
  const syzygyCache = new Map();
  let lastDebugInfo = {
    status: "init",
    turn: null,
    myColor: null,
    pieces: 0,
    arrows: 0,
    fen: "",
    lastError: "",
    version: "2.2.0"
  };

  function setDebugStatus(status, extra = {}) {
    Object.assign(lastDebugInfo, { status }, extra);
    if (document.documentElement) {
      document.documentElement.dataset.cbaStatus = status;
    }
  }
  let lastRenderedMoves = {
    brilliant: null,
    best: null,
    medium: null,
    bad: null,
    reply: null,
    threat: null,
    pvMoves: [],
    mateIn: null,
    isMate: false,
    whiteEvalCp: 0
  };
  let lastKnownWhiteEvalCp = 0;
  let lastRenderedFlipped = false;
  let positionCounts = new Map();
  let lastRecordedPosKey = "";
  let lastPieceCount = 0;
  let prevPiecesSnapshot = null;
  let castlingState = null;

  function applyAdFreeCss() {
    if (IS_LICHESS) return;
    const styleId = "cba-adfree-style";
    let styleEl = document.getElementById(styleId);
    if (!settings.adFree) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (styleEl) return;
    styleEl = document.createElement("style");
    styleEl.id = styleId;
    styleEl.textContent = `
      .ad-banner,
      .sidebar-ad,
      .board-layout-ad,
      [id*="google_ads"],
      [class*="ad-slot"],
      .upgrade-banner,
      .diamond-upsell,
      .nav-link-upgrade,
      .sidebar-promo {
        display: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(styleEl);
  }

  function loadSettings() {
    if (!chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
      settings = { ...DEFAULT_SETTINGS, ...stored };
      applyAdFreeCss();
      if (!settings.enabled) {
        clearArrows(true);
      } else {
        if (activeBoard) {
          updateEvalBar(lastKnownWhiteEvalCp, isBoardFlipped(activeBoard));
          updateHudStrip(lastRenderedMoves, lastRenderedFen);
        }
        redrawCurrentArrows();
        scheduleCheck(true);
      }
    });
  }

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      for (const [k, v] of Object.entries(changes)) {
        settings[k] = v.newValue;
      }
      applyAdFreeCss();
      if (!settings.enabled) {
        clearArrows(true);
      } else {
        if (activeBoard) {
          updateEvalBar(lastKnownWhiteEvalCp, isBoardFlipped(activeBoard));
          updateHudStrip(lastRenderedMoves, lastRenderedFen);
        }
        redrawCurrentArrows();
        scheduleCheck(true);
      }
    });
  }

  // Allow popup to extract live moves / URL or inspect/refresh status
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === "EXTRACT_PAGE_GAME") {
      sendResponse(extractCurrentPageGame());
      return false;
    }
    if (msg.type === "GET_DEBUG_STATUS") {
      const svg = getOverlaySvg(activeBoard);
      const arrows = svg ? svg.querySelectorAll(".cba-arrow-group").length : 0;
      sendResponse({
        ...lastDebugInfo,
        hasBoard: Boolean(activeBoard),
        arrows,
        url: window.location.href
      });
      return false;
    }
    if (msg.type === "FORCE_REFRESH_ARROWS") {
      lastRenderedStateKey = "";
      pendingStateKey = "";
      pendingRequestStartedAt = 0;
      consecutiveFailures = 0;
      lastFailureAt = 0;
      animWaitStart = 0;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (activeBoard && settings.enabled) {
        evaluateBoard(true, true);
      }
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  function readLichessPlayerName(selector, fallback) {
    const el = document.querySelector(selector);
    if (!el) return fallback;
    const href = el.getAttribute("href") || "";
    const hrefMatch = /\/@\/([^/?#]+)/.exec(href);
    if (hrefMatch) return decodeURIComponent(hrefMatch[1]);
    const clone = el.cloneNode(true);
    for (const r of clone.querySelectorAll(".rating, rating")) {
      r.remove();
    }
    const text = (clone.textContent || "").trim().replace(/\s+/g, " ");
    return text || fallback;
  }

  function extractCurrentPageGame() {
    const url = window.location.href;
    const flipped = activeBoard ? isBoardFlipped(activeBoard) : false;

    if (IS_LICHESS) {
      const sanMoves = [];
      const liveMoveEls = document.querySelectorAll("rm6 l4x kwdb, l4x kwdb");
      if (liveMoveEls.length > 0) {
        for (const el of liveMoveEls) {
          const token = (el.textContent || "").trim().split(/\s+/)[0];
          if (token) sanMoves.push(token);
        }
      } else {
        const analysisMoveEls = document.querySelectorAll(".tview2 > move");
        for (const el of analysisMoveEls) {
          const sanEl = el.querySelector("san");
          const rawText = sanEl ? sanEl.textContent : el.textContent;
          const token = (rawText || "").trim().split(/\s+/)[0];
          if (token && !/^\d+\.+$/.test(token)) {
            sanMoves.push(token);
          }
        }
      }

      let pgnMoves = "";
      if (sanMoves.length > 0) {
        const parts = [];
        for (let i = 0; i < sanMoves.length; i++) {
          if (i % 2 === 0) {
            parts.push(`${Math.floor(i / 2) + 1}. ${sanMoves[i]}`);
          } else {
            parts.push(sanMoves[i]);
          }
        }
        pgnMoves = parts.join(" ");
      }

      const bottomName = readLichessPlayerName(
        ".ruser-bottom .user-link, .ruser-bottom a",
        flipped ? "Siyah" : "Beyaz"
      );
      const topName = readLichessPlayerName(
        ".ruser-top .user-link, .ruser-top a",
        flipped ? "Beyaz" : "Siyah"
      );

      return {
        url,
        pgnMoves,
        white: flipped ? topName : bottomName,
        black: flipped ? bottomName : topName,
        flipped,
        source: "lichess"
      };
    }

    // Try reading SAN moves from move list in DOM (works on live, analysis, AND computer/bot games!)
    const plyMap = new Map();
    const plyEls = document.querySelectorAll("[data-ply]");
    for (const el of plyEls) {
      const ply = Number(el.getAttribute("data-ply"));
      if (!Number.isFinite(ply) || ply <= 0) continue;
      // Clean move text (strip figurine icon text or whitespace)
      let text = (el.textContent || "").trim().replace(/\s+/g, "");
      const fig = el.querySelector("[data-figurine]");
      if (fig) {
        const figLetter = fig.getAttribute("data-figurine") || "";
        if (figLetter && !text.startsWith(figLetter)) {
          text = figLetter + text;
        }
      }
      if (text) plyMap.set(ply, text);
    }

    const sortedPlies = Array.from(plyMap.keys()).sort((a, b) => a - b);
    let pgnMoves = "";
    if (sortedPlies.length > 0) {
      const parts = [];
      for (const ply of sortedPlies) {
        if (ply % 2 === 1) {
          parts.push(`${Math.ceil(ply / 2)}. ${plyMap.get(ply)}`);
        } else {
          parts.push(plyMap.get(ply));
        }
      }
      pgnMoves = parts.join(" ");
    }

    const bottomNameEl = document.querySelector(
      ".player-bottom .user-tagline-username, .player-bottom [data-test-element='user-tagline-username']"
    );
    const topNameEl = document.querySelector(
      ".player-top .user-tagline-username, .player-top [data-test-element='user-tagline-username']"
    );
    const bottomName = bottomNameEl ? bottomNameEl.textContent.trim() : (flipped ? "Siyah" : "Beyaz");
    const topName = topNameEl ? topNameEl.textContent.trim() : (flipped ? "Beyaz" : "Siyah");

    return {
      url,
      pgnMoves,
      white: flipped ? topName : bottomName,
      black: flipped ? bottomName : topName,
      flipped
    };
  }

  function findBoard() {
    if (!IS_LICHESS) {
      return document.querySelector("wc-chess-board, chess-board, .board");
    }

    const primary = document.querySelector(
      ".main-board cg-board, .round__app cg-board, .puzzle__board cg-board, .analyse__board cg-board, .study__board cg-board, .tv-board cg-board"
    );
    if (primary) return primary;

    let bestBoard = null;
    let bestArea = 0;
    for (const candidate of document.querySelectorAll("cg-board")) {
      if (candidate.closest(".mini-board, .mini-game, .mini-board--init, .lobby__tv")) {
        continue;
      }
      const rect = candidate.getBoundingClientRect();
      if (rect.width >= 200 && rect.height >= 200) {
        const area = rect.width * rect.height;
        if (area > bestArea) {
          bestArea = area;
          bestBoard = candidate;
        }
      }
    }
    return bestBoard;
  }

  function isBoardFlipped(board) {
    if (!board) return false;
    if (IS_LICHESS) {
      const wrap = board.closest(".cg-wrap");
      if (wrap) return wrap.classList.contains("orientation-black");
      return Boolean(board.closest(".orientation-black"));
    }
    return (
      board.classList.contains("flipped") ||
      board.hasAttribute("flipped") ||
      Boolean(board.closest(".flipped"))
    );
  }

  function isPieceDragging(board) {
    if (IS_LICHESS) {
      return Boolean(board && board.querySelector("piece.dragging"));
    }
    return Boolean(board && board.querySelector(".piece.dragging"));
  }

  function isBoardAnimating(board) {
    return Boolean(IS_LICHESS && board && board.querySelector("piece.anim"));
  }

  function getLichessElementSquareCode(el, board, boardRect, isFlipped) {
    if (!el || !board) return null;
    const elRect = el.getBoundingClientRect();
    if (
      elRect.width > 0 &&
      elRect.height > 0 &&
      boardRect.width > 0 &&
      boardRect.height > 0
    ) {
      const cx = elRect.left + elRect.width / 2 - boardRect.left;
      const cy = elRect.top + elRect.height / 2 - boardRect.top;
      const col = Math.floor(cx / (boardRect.width / 8));
      const row = Math.floor(cy / (boardRect.height / 8));
      const code = coordsToSquareCode(col, row, isFlipped);
      if (code) return code;
    }
    return parseLichessTransformToSquareCode(
      el.style ? el.style.transform : "",
      board.clientWidth || boardRect.width,
      board.clientHeight || boardRect.height,
      isFlipped
    );
  }

  function readPiecesFromBoard(board) {
    const bySquare = new Map();

    if (IS_LICHESS) {
      const isFlipped = isBoardFlipped(board);
      const boardRect = board.getBoundingClientRect();
      if (boardRect.width < 40 || boardRect.height < 40) return [];

      const pieceEls = board.querySelectorAll("piece");
      for (const el of pieceEls) {
        if (
          el.style &&
          (el.style.visibility === "hidden" || el.style.display === "none")
        ) {
          continue;
        }
        const pieceType = parseLichessPieceClasses(el.classList);
        if (!pieceType) continue;
        const squareCode = getLichessElementSquareCode(el, board, boardRect, isFlipped);
        if (squareCode) {
          bySquare.set(squareCode, { piece: pieceType, square: squareCode });
        }
      }
      return Array.from(bySquare.values());
    }

    const pieceEls = board.querySelectorAll(".piece");

    for (const el of pieceEls) {
      if (el.classList.contains("ghost") || el.classList.contains("captured")) continue;
      let pieceType = null;
      let squareCode = null;
      for (const cls of el.classList) {
        if (PIECE_CLASS_TO_FEN[cls]) {
          pieceType = cls;
        } else if (cls.startsWith("square-")) {
          const code = cls.slice(7);
          if (/^[1-8]{2}$/.test(code)) {
            squareCode = code;
          }
        }
      }
      if (pieceType && squareCode) {
        bySquare.set(squareCode, { piece: pieceType, square: squareCode });
      }
    }

    return Array.from(bySquare.values());
  }

  function isLichessAtLatestLiveMove() {
    const navBtns = document.querySelectorAll("button.fbt.repeatable[data-ply]");
    return navBtns.length < 4 || Boolean(navBtns[2] && navBtns[2].disabled);
  }

  function detectTurn(board, pieces, myColor, boardPlacement) {
    if (boardPlacement === START_BOARD_FEN) {
      return "w";
    }

    if (IS_LICHESS) {
      // 1. Analysis / study active move with numeric ply attribute
      const activeMove = document.querySelector(".tview2 move.active, .tview2 kwdb.active");
      if (activeMove && activeMove.hasAttribute("p")) {
        const p = Number(activeMove.getAttribute("p"));
        if (Number.isFinite(p) && p > 0) {
          return p % 2 === 0 ? "w" : "b";
        }
      }

      // 1.5 Authoritative live clock when viewing the latest live position
      if (isLichessAtLatestLiveMove()) {
        if (document.querySelector(".rclock-bottom.running")) return myColor;
        if (document.querySelector(".rclock-top.running")) return myColor === "w" ? "b" : "w";
        if (document.querySelector(".rclock-white.running")) return "w";
        if (document.querySelector(".rclock-black.running")) return "b";
      }

      // 2. Last-move highlight squares on cg-board
      const lastMoveEls = board.querySelectorAll("square.last-move");
      if (lastMoveEls.length > 0) {
        const isFlipped = isBoardFlipped(board);
        const boardRect = board.getBoundingClientRect();
        const codes = [];
        for (const sqEl of lastMoveEls) {
          const code = getLichessElementSquareCode(sqEl, board, boardRect, isFlipped);
          if (code) codes.push(code);
        }
        const turnFromLastMove = detectTurnFromLastMoveSquares(codes, pieces);
        if (turnFromLastMove) return turnFromLastMove;
      }

      // 2.5 Lichess 2026 analysis link ply hash (e.g. /game/id/black/analysis#3)
      const analysisLink = document.querySelector("a.fbt.analysis[href*='/analysis#']");
      if (analysisLink) {
        const plyMatch = /#(\d+)/.exec(analysisLink.getAttribute("href") || "");
        if (plyMatch) {
          const ply = Number(plyMatch[1]);
          if (Number.isFinite(ply) && ply > 0) {
            return ply % 2 === 0 ? "w" : "b";
          }
        }
      }

      // 3. Live/AI move list active move (rm6 l4x kwdb.a1t)
      const allMoves = Array.from(document.querySelectorAll("rm6 l4x kwdb, l4x kwdb"));
      const l4x = document.querySelector("rm6 l4x, l4x");
      const startsBlack = Boolean(l4x && /^\s*\d+\s*\.\.\./.test(l4x.textContent || ""));
      const activeIdx = allMoves.findIndex((el) => el.classList.contains("a1t"));
      if (activeIdx >= 0) {
        const ply = activeIdx + 1 + (startsBlack ? 1 : 0);
        return ply % 2 === 0 ? "w" : "b";
      }

      // 4. Running clocks or turn text (including untimed AI/correspondence games)
      if (document.querySelector(".rclock-bottom.running")) return myColor;
      if (document.querySelector(".rclock-top.running")) return myColor === "w" ? "b" : "w";
      if (document.querySelector(".rclock-white.running")) return "w";
      if (document.querySelector(".rclock-black.running")) return "b";
      const bottomTurnText = document.querySelector(".rclock-bottom .rclock-turn__text");
      if (bottomTurnText && (bottomTurnText.textContent || "").trim()) return myColor;
      const topTurnText = document.querySelector(".rclock-top .rclock-turn__text");
      if (topTurnText && (topTurnText.textContent || "").trim()) return myColor === "w" ? "b" : "w";

      // 5. Move count fallback
      if (allMoves.length > 0) {
        const ply = allMoves.length + (startsBlack ? 1 : 0);
        return ply % 2 === 0 ? "w" : "b";
      }

      return "w";
    }

    // 1. Selected move ply in move list (accurate even on bot games & analysis!)
    const selectedPlyEl = document.querySelector(
      "wc-simple-move-list [data-ply].selected, .move-list [data-ply].selected, [data-ply].selected"
    );
    if (selectedPlyEl) {
      const ply = Number(selectedPlyEl.getAttribute("data-ply"));
      if (Number.isFinite(ply) && ply > 0) {
        return ply % 2 === 0 ? "w" : "b";
      }
    }

    // 2. Maximum numeric data-ply (never double-counts nested elements!)
    const allPlyEls = document.querySelectorAll("[data-ply]");
    if (allPlyEls.length > 0) {
      let maxPly = 0;
      for (const el of allPlyEls) {
        const p = Number(el.getAttribute("data-ply"));
        if (Number.isFinite(p) && p > maxPly) maxPly = p;
      }
      if (maxPly > 0) {
        return maxPly % 2 === 0 ? "w" : "b";
      }
    }

    // 3. Active player clock on live chess
    const bottomActive = document.querySelector(
      ".clock-bottom.clock-player-turn, .player-bottom .clock-player-turn"
    );
    if (bottomActive) return myColor;

    const topActive = document.querySelector(
      ".clock-top.clock-player-turn, .player-top .clock-player-turn"
    );
    if (topActive) return myColor === "w" ? "b" : "w";

    // 4. Fallback: last-move highlight squares (destination square holds the moved piece)
    const highlights = board.querySelectorAll(".highlight");
    if (highlights.length >= 2) {
      const pieceMap = new Map(pieces.map((p) => [p.square, p.piece]));
      for (const hl of highlights) {
        for (const cls of hl.classList) {
          if (cls.startsWith("square-")) {
            const code = cls.slice(7);
            const p = pieceMap.get(code);
            if (p) {
              return p[0] === "w" ? "b" : "w";
            }
          }
        }
      }
    }

    return "w";
  }

  function isGameOver() {
    if (IS_LICHESS) {
      if (/^\/(analysis|study|editor)\b/i.test(window.location.pathname)) {
        return false;
      }
      if (/^\/training\b/i.test(window.location.pathname)) {
        return Boolean(
          document.querySelector(".puzzle__feedback.after, .puzzle__feedback .complete")
        );
      }
      const resultEl = document.querySelector(".round__app .result-wrap .result");
      if (
        resultEl &&
        resultEl.offsetParent !== null &&
        (resultEl.textContent || "").trim().length > 0
      ) {
        return true;
      }
      const postGameBtn = document.querySelector(
        ".round__app .rcontrols .rematch, .round__app .rcontrols .follow-up"
      );
      return Boolean(postGameBtn && postGameBtn.offsetParent !== null);
    }

    return Boolean(
      document.querySelector(
        "wc-game-over-modal, .game-over-modal-content, .game-over-header-component"
      )
    );
  }

  function shouldAnalyzeBothSides() {
    return IS_LICHESS && /^\/(analysis|study|editor)\b/i.test(window.location.pathname);
  }

  function getOverlayHost(board) {
    if (!board) return null;
    if (IS_LICHESS) {
      return board.closest("cg-container") || board.parentElement || board;
    }
    return board;
  }

  function getOverlaySvg(board) {
    if (IS_LICHESS) {
      return document.getElementById(OVERLAY_ID);
    }
    const host = getOverlayHost(board);
    return host ? host.querySelector(`#${OVERLAY_ID}`) : null;
  }

  function positionOverlayToBoard(svg, board) {
    if (!IS_LICHESS || !svg || !board) return;
    const rect = board.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) {
      svg.style.display = "none";
      return;
    }
    svg.style.display = "block";
    svg.style.left = `${rect.left}px`;
    svg.style.top = `${rect.top}px`;
    svg.style.width = `${rect.width}px`;
    svg.style.height = `${rect.height}px`;
  }

  function ensureSvgOverlay(board) {
    if (!board) return null;
    let svg = getOverlaySvg(board);
    if (svg) {
      if (IS_LICHESS) positionOverlayToBoard(svg, board);
      return svg;
    }

    const host = IS_LICHESS ? document.body : getOverlayHost(board);
    if (!host) return null;

    if (!IS_LICHESS) {
      const computedPos = getComputedStyle(host).position;
      if (computedPos === "static") {
        host.style.position = "relative";
      }
    }

    svg = document.createElementNS(SVG_NS, "svg");
    svg.id = OVERLAY_ID;
    svg.setAttribute("viewBox", "0 0 800 800");
    svg.setAttribute("aria-hidden", "true");
    svg.style.pointerEvents = "none";
    svg.style.overflow = "visible";

    if (IS_LICHESS) {
      svg.style.position = "fixed";
      svg.style.zIndex = "2147483645";
    } else {
      svg.style.position = "absolute";
      svg.style.inset = "0";
      svg.style.width = "100%";
      svg.style.height = "100%";
      svg.style.zIndex = "999";
    }

    const defs = document.createElementNS(SVG_NS, "defs");
    const filter = document.createElementNS(SVG_NS, "filter");
    filter.id = "cba-arrow-shadow";
    filter.setAttribute("x", "-20%");
    filter.setAttribute("y", "-20%");
    filter.setAttribute("width", "140%");
    filter.setAttribute("height", "140%");

    const drop = document.createElementNS(SVG_NS, "feDropShadow");
    drop.setAttribute("dx", "0");
    drop.setAttribute("dy", "2");
    drop.setAttribute("stdDeviation", "2.2");
    drop.setAttribute("flood-color", "#000000");
    drop.setAttribute("flood-opacity", "0.52");
    filter.appendChild(drop);
    defs.appendChild(filter);

    const glow = document.createElementNS(SVG_NS, "filter");
    glow.id = "cba-arrow-glow";
    glow.setAttribute("x", "-25%");
    glow.setAttribute("y", "-25%");
    glow.setAttribute("width", "150%");
    glow.setAttribute("height", "150%");

    const glowShadow = document.createElementNS(SVG_NS, "feDropShadow");
    glowShadow.setAttribute("dx", "0");
    glowShadow.setAttribute("dy", "3");
    glowShadow.setAttribute("stdDeviation", "3.2");
    glowShadow.setAttribute("flood-color", "#000000");
    glowShadow.setAttribute("flood-opacity", "0.62");
    glow.appendChild(glowShadow);
    defs.appendChild(glow);

    svg.appendChild(defs);

    ensureAnimStyles();
    host.appendChild(svg);
    if (IS_LICHESS) positionOverlayToBoard(svg, board);
    return svg;
  }

  function ensureAnimStyles() {
    if (document.getElementById(ANIM_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = ANIM_STYLE_ID;
    style.textContent = `
      @keyframes cba-arrow-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes cba-pulse-ring {
        0%, 100% { transform: scale(1); opacity: 0.92; }
        50% { transform: scale(1.06); opacity: 0.65; }
      }
      .cba-arrow-enter {
        animation: cba-arrow-in 140ms ease-out;
      }
      .cba-hanging-ring {
        transform-box: fill-box;
        transform-origin: center;
        animation: cba-pulse-ring 1.6s ease-in-out infinite;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureEvalBar() {
    let bar = document.getElementById(EVAL_BAR_ID);
    if (bar) return bar;

    bar = document.createElement("div");
    bar.id = EVAL_BAR_ID;
    bar.style.position = "fixed";
    bar.style.width = "12px";
    bar.style.borderRadius = "6px";
    bar.style.border = "1px solid rgba(255,255,255,0.28)";
    bar.style.pointerEvents = "none";
    bar.style.zIndex = "2147483646";
    bar.style.background = "#262421";
    bar.style.overflow = "hidden";
    bar.style.boxShadow = "0 4px 12px rgba(0,0,0,0.5)";

    const whiteFill = document.createElement("div");
    whiteFill.className = "cba-eval-white";
    whiteFill.style.position = "absolute";
    whiteFill.style.left = "0";
    whiteFill.style.right = "0";
    whiteFill.style.bottom = "0";
    whiteFill.style.height = "50%";
    whiteFill.style.background = "#f4f4f5";
    whiteFill.style.transition = "height 260ms cubic-bezier(0.22, 1, 0.36, 1)";

    const midTick = document.createElement("div");
    midTick.style.position = "absolute";
    midTick.style.left = "0";
    midTick.style.right = "0";
    midTick.style.top = "50%";
    midTick.style.height = "2px";
    midTick.style.marginTop = "-1px";
    midTick.style.background = "rgba(129, 182, 76, 0.85)";
    midTick.style.zIndex = "2";

    bar.appendChild(whiteFill);
    bar.appendChild(midTick);
    document.body.appendChild(bar);
    return bar;
  }

  function positionEvalBarToBoard(bar, board) {
    if (!bar || !board) return;
    const rect = board.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) {
      bar.style.display = "none";
      return;
    }
    const leftPos = rect.left >= 18 ? rect.left - 16 : rect.right + 4;
    bar.style.left = `${leftPos}px`;
    bar.style.top = `${rect.top}px`;
    bar.style.height = `${rect.height}px`;
  }

  function updateEvalBar(whiteEvalCp, isFlipped) {
    const existing = document.getElementById(EVAL_BAR_ID);
    if (!activeBoard || !settings.enabled || !settings.showEvalBar) {
      if (existing) existing.style.display = "none";
      return;
    }

    lastKnownWhiteEvalCp = whiteEvalCp;
    const bar = ensureEvalBar();
    bar.style.display = "block";
    positionEvalBarToBoard(bar, activeBoard);
    const whiteFill = bar.querySelector(".cba-eval-white");
    if (!whiteFill) return;

    const whitePct = evalToWhitePercent(whiteEvalCp);
    if (isFlipped) {
      whiteFill.style.top = "0";
      whiteFill.style.bottom = "auto";
    } else {
      whiteFill.style.top = "auto";
      whiteFill.style.bottom = "0";
    }
    whiteFill.style.height = `${whitePct}%`;
  }

  function updateGameOverReviewButton(show) {
    let btn = document.getElementById(REVIEW_FAB_ID);
    if (!show) {
      if (btn) btn.style.display = "none";
      return;
    }
    if (!btn) {
      btn = document.createElement("button");
      btn.id = REVIEW_FAB_ID;
      btn.textContent = "★ Oyunu Ücretsiz İncele (Chess Hub)";
      btn.style.cssText = `
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 2147483647;
        background: linear-gradient(135deg, #81b64c, #5d9930);
        color: #ffffff;
        border: 1px solid rgba(255,255,255,0.2);
        border-radius: 999px;
        padding: 10px 18px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 8px 24px rgba(0,0,0,0.45);
      `;
      btn.addEventListener("click", () => {
        const gameInfo = extractCurrentPageGame();
        chrome.storage.local.set({ pendingReviewGame: gameInfo }, () => {
          window.open(chrome.runtime.getURL("hub.html?autoReview=1"), "_blank");
        });
      });
      document.body.appendChild(btn);
    }
    btn.style.display = "block";
  }

  function hasVisibleArrows(board) {
    const svg = getOverlaySvg(board);
    if (!svg || !svg.isConnected || svg.style.display === "none") return false;
    return Boolean(svg.querySelector(".cba-arrow-group"));
  }

  function hasEnabledMoves(moves) {
    if (!moves) return false;
    return Boolean(
      (settings.showBrilliant && moves.brilliant) ||
      (settings.showBest && moves.best) ||
      (settings.showMedium && moves.medium) ||
      (settings.showBad && moves.bad) ||
      (settings.showThreat && moves.threat) ||
      (settings.showReply && moves.reply)
    );
  }

  function clearArrows(hideEvalBar = false) {
    const svg = getOverlaySvg(activeBoard);
    const hasSvgGroups = Boolean(svg && svg.querySelector(".cba-arrow-group"));
    const shouldHideBar = hideEvalBar || !settings.enabled || !settings.showEvalBar;
    const bar = document.getElementById(EVAL_BAR_ID);
    const barVisible = Boolean(bar && bar.style.display !== "none");
    const hasState = Boolean(
      lastRenderedStateKey ||
      pendingStateKey ||
      hasSvgGroups ||
      (IS_LICHESS && svg && svg.style.display !== "none")
    );

    if (hasState) {
      lastRenderedStateKey = "";
      pendingStateKey = "";
      pendingRequestStartedAt = 0;
      consecutiveFailures = 0;
      lastFailureAt = 0;
      requestCounter++;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      lastRenderedMoves = {
        brilliant: null,
        best: null,
        medium: null,
        bad: null,
        reply: null,
        threat: null,
        isMate: false,
        whiteEvalCp: lastKnownWhiteEvalCp
      };
    }

    if (svg) {
      const paths = svg.querySelectorAll(".cba-arrow-group");
      for (const p of paths) p.remove();
      if (IS_LICHESS) svg.style.display = "none";
    }
    if (shouldHideBar && bar && barVisible) {
      bar.style.display = "none";
    }
    if (hideEvalBar || !settings.enabled || !settings.showHud) {
      const hud = document.getElementById(HUD_ID);
      if (hud) hud.style.display = "none";
    }
  }

  function formatHudEval(whiteEvalCp, mateIn) {
    if (mateIn !== null && mateIn !== undefined && mateIn !== 0) {
      return mateIn > 0 ? `+M${mateIn}` : `-M${Math.abs(mateIn)}`;
    }
    const pawns = (Number(whiteEvalCp) || 0) / 100;
    return `${pawns >= 0 ? "+" : ""}${pawns.toFixed(1)}`;
  }

  function ensureHudStrip() {
    let hud = document.getElementById(HUD_ID);
    if (hud) return hud;

    hud = document.createElement("div");
    hud.id = HUD_ID;
    hud.style.cssText = `
      position: fixed;
      z-index: 2147483646;
      pointer-events: none;
      display: none;
      align-items: center;
      gap: 8px;
      padding: 5px 10px;
      border-radius: 9px;
      background: rgba(24, 23, 20, 0.90);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 11.5px;
      color: #f4f4f5;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-sizing: border-box;
    `;
    hud.innerHTML = `
      <span id="cbaHudEval" style="font-weight:800;padding:1px 6px;border-radius:5px;background:#2b2925;color:#86efac;">0.0</span>
      <span id="cbaHudOpening" style="font-weight:700;color:#e4e4e7;overflow:hidden;text-overflow:ellipsis;max-width:45%;"></span>
      <span id="cbaHudPv" style="color:#a1a09d;font-family:ui-monospace,Consolas,monospace;font-size:11px;overflow:hidden;text-overflow:ellipsis;flex:1;"></span>
      <span id="cbaHudTb" style="display:none;font-weight:800;color:#38bdf8;"></span>
    `;
    document.body.appendChild(hud);
    return hud;
  }

  function positionHudToBoard(hud, board) {
    if (!hud || !board) return;
    const rect = board.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 120) {
      hud.style.display = "none";
      return;
    }
    hud.style.left = `${Math.max(4, Math.round(rect.left))}px`;
    hud.style.width = `${Math.round(rect.width)}px`;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow >= 34) {
      hud.style.top = `${Math.round(rect.bottom + 5)}px`;
    } else {
      hud.style.top = `${Math.max(4, Math.round(rect.top - 31))}px`;
    }
  }

  function countPiecesInFen(fen) {
    if (typeof fen !== "string") return 32;
    const placement = fen.split(" ")[0] || "";
    let count = 0;
    for (const ch of placement) {
      if (/[pnbrqkPNBRQK]/.test(ch)) count++;
    }
    return count;
  }

  function formatSyzygyText(data) {
    if (!data || !data.category) return "";
    const catMap = {
      win: "TB: Kazanç",
      cursed_win: "TB: Zayıf Kazanç",
      draw: "TB: Berabere",
      blessed_loss: "TB: Kurtarılabilir",
      loss: "TB: Kayıp"
    };
    const label = catMap[data.category] || `TB: ${data.category}`;
    const bestTb = Array.isArray(data.moves) && data.moves[0] ? ` (${data.moves[0].uci})` : "";
    const dtm = Number.isFinite(data.dtm) ? ` • M${Math.abs(data.dtm)}` : "";
    return `${label}${dtm}${bestTb}`;
  }

  function maybeFetchSyzygy(fen) {
    if (!settings.showSyzygy || !fen || countPiecesInFen(fen) > 7) return;
    if (syzygyCache.has(fen)) return;
    syzygyCache.set(fen, { loading: true });
    const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
    fetch(url, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.category) {
          syzygyCache.set(fen, data);
          if (lastRenderedFen === fen && settings.enabled && settings.showHud) {
            updateHudStrip(lastRenderedMoves, fen);
          }
        }
      })
      .catch(() => {});
  }

  function updateHudStrip(moves, fen) {
    const existing = document.getElementById(HUD_ID);
    if (!activeBoard || !settings.enabled || !settings.showHud) {
      if (existing) existing.style.display = "none";
      return;
    }

    const hud = ensureHudStrip();
    hud.style.display = "flex";
    positionHudToBoard(hud, activeBoard);

    const evalEl = hud.querySelector("#cbaHudEval");
    const opEl = hud.querySelector("#cbaHudOpening");
    const pvEl = hud.querySelector("#cbaHudPv");
    const tbEl = hud.querySelector("#cbaHudTb");

    const evalCp = moves && Number.isFinite(moves.whiteEvalCp) ? moves.whiteEvalCp : lastKnownWhiteEvalCp;
    const mateIn = moves ? moves.mateIn : null;
    if (evalEl) {
      evalEl.textContent = formatHudEval(evalCp, mateIn);
      evalEl.style.color = evalCp > 60 ? "#86efac" : (evalCp < -60 ? "#fca5a5" : "#e4e4e7");
    }

    if (fen && typeof detectOpeningFromFen === "function") {
      const found = detectOpeningFromFen(fen);
      if (found) currentOpeningName = found;
    }
    if (opEl) {
      opEl.textContent = currentOpeningName || "";
      opEl.style.display = currentOpeningName ? "inline" : "none";
    }

    if (pvEl) {
      const pvArr = moves && Array.isArray(moves.pvMoves) ? moves.pvMoves.slice(0, 5) : [];
      if (pvArr.length > 0) {
        pvEl.textContent = `PV: ${pvArr.map((u) => `${u.slice(0, 2)}→${u.slice(2, 4)}`).join("  ")}`;
      } else if (moves && (moves.brilliant || moves.best)) {
        const b = moves.brilliant || moves.best;
        pvEl.textContent = `En iyi: ${b.slice(0, 2)}→${b.slice(2, 4)}`;
      } else {
        pvEl.textContent = "Hazır";
      }
    }

    if (tbEl) {
      const piecesCount = fen ? countPiecesInFen(fen) : 32;
      if (settings.showSyzygy && fen && piecesCount <= 7) {
        const cached = syzygyCache.get(fen);
        if (cached && cached.category) {
          tbEl.textContent = formatSyzygyText(cached);
          tbEl.style.display = "inline";
        } else {
          tbEl.style.display = "none";
          maybeFetchSyzygy(fen);
        }
      } else {
        tbEl.style.display = "none";
      }
    }
  }

  function createSquareBadge(sqName, isFlipped, bgColor, label) {
    const center = squareNameToSvgCenter(sqName, isFlipped);
    if (!center) return null;

    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("class", "cba-arrow-group");
    group.setAttribute("filter", "url(#cba-arrow-shadow)");

    const bx = center.x + 28;
    const by = center.y - 28;

    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", String(bx));
    circle.setAttribute("cy", String(by));
    circle.setAttribute("r", "15");
    circle.setAttribute("fill", bgColor);
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", "2.5");

    const txt = document.createElementNS(SVG_NS, "text");
    txt.setAttribute("x", String(bx));
    txt.setAttribute("y", String(by + 5));
    txt.setAttribute("text-anchor", "middle");
    txt.setAttribute("fill", "#ffffff");
    txt.setAttribute("font-size", "16");
    txt.setAttribute("font-weight", "800");
    txt.setAttribute("font-family", "system-ui, sans-serif");
    txt.textContent = label;

    group.appendChild(circle);
    group.appendChild(txt);
    return group;
  }

  function createMateRing(sqName, isFlipped, color) {
    const center = squareNameToSvgCenter(sqName, isFlipped);
    if (!center) return null;

    const ring = document.createElementNS(SVG_NS, "circle");
    ring.setAttribute("class", "cba-arrow-group");
    ring.setAttribute("cx", String(center.x));
    ring.setAttribute("cy", String(center.y));
    ring.setAttribute("r", "38");
    ring.setAttribute("fill", "none");
    ring.setAttribute("stroke", color);
    ring.setAttribute("stroke-width", "5");
    ring.setAttribute("stroke-dasharray", "10 6");
    ring.setAttribute("opacity", "0.92");
    return ring;
  }

  function createHangingMarker(sqName, isFlipped, reason) {
    const center = squareNameToSvgCenter(sqName, isFlipped);
    if (!center) return null;

    const color = reason === "undefended" ? "#ef4444" : "#f59e0b";
    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("class", "cba-arrow-group cba-hanging-ring");

    const ring = document.createElementNS(SVG_NS, "circle");
    ring.setAttribute("cx", String(center.x));
    ring.setAttribute("cy", String(center.y));
    ring.setAttribute("r", "42");
    ring.setAttribute("fill", "none");
    ring.setAttribute("stroke", color);
    ring.setAttribute("stroke-width", "4");
    ring.setAttribute("stroke-dasharray", "8 6");

    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", String(center.x - 32));
    dot.setAttribute("cy", String(center.y - 32));
    dot.setAttribute("r", "11");
    dot.setAttribute("fill", color);
    dot.setAttribute("stroke", "#181714");
    dot.setAttribute("stroke-width", "2");

    const bang = document.createElementNS(SVG_NS, "text");
    bang.setAttribute("x", String(center.x - 32));
    bang.setAttribute("y", String(center.y - 28));
    bang.setAttribute("text-anchor", "middle");
    bang.setAttribute("fill", "#ffffff");
    bang.setAttribute("font-size", "13");
    bang.setAttribute("font-weight", "900");
    bang.setAttribute("font-family", "system-ui, sans-serif");
    bang.textContent = "!";

    group.appendChild(ring);
    group.appendChild(dot);
    group.appendChild(bang);
    return group;
  }

  function renderArrows(moves, isFlipped, fen = null) {
    if (!activeBoard) return;
    const svg = ensureSvgOverlay(activeBoard);
    if (!svg) return;
    positionOverlayToBoard(svg, activeBoard);

    const oldGroups = svg.querySelectorAll(".cba-arrow-group");
    for (const g of oldGroups) g.remove();

    lastRenderedMoves = moves;
    lastRenderedFlipped = isFlipped;
    if (fen) lastRenderedFen = fen;
    const effectiveFen = fen || lastRenderedFen;

    const theme = ARROW_THEMES[settings.arrowTheme] || ARROW_THEMES.neon;
    const scale = Math.max(0.65, Math.min(1.4, Number(settings.arrowScale) || 1.0)) * theme.widthMul;
    const baseOpacity = Math.max(0.35, Math.min(1.0, Number(settings.arrowOpacity) || 0.92));
    const focusOnly = Boolean(settings.focusBestOnly);

    const layers = [
      {
        show: !focusOnly && settings.showThreat,
        uci: moves.threat,
        color: theme.threat.color,
        colorEnd: theme.threat.colorEnd,
        opacity: Math.max(0.45, baseOpacity - 0.1),
        width: Math.round(13 * scale),
        dash: "16 11"
      },
      {
        show: !focusOnly && settings.showReply,
        uci: moves.reply,
        color: theme.reply.color,
        colorEnd: theme.reply.colorEnd,
        opacity: Math.max(0.4, baseOpacity - 0.22),
        width: Math.round(10 * scale),
        dash: "12 10"
      },
      {
        show: !focusOnly && settings.showBad,
        uci: moves.bad,
        color: theme.bad.color,
        colorEnd: theme.bad.colorEnd,
        opacity: Math.max(0.5, baseOpacity - 0.12),
        width: Math.round(14 * scale)
      },
      {
        show: !focusOnly && settings.showMedium,
        uci: moves.medium,
        color: theme.medium.color,
        colorEnd: theme.medium.colorEnd,
        opacity: Math.max(0.55, baseOpacity - 0.06),
        width: Math.round(16 * scale)
      },
      {
        show: settings.showBest,
        uci: moves.best,
        color: theme.best.color,
        colorEnd: theme.best.colorEnd,
        opacity: baseOpacity,
        width: Math.round(19 * scale),
        originDot: true
      },
      {
        show: settings.showBrilliant,
        uci: moves.brilliant,
        color: theme.brilliant.color,
        colorEnd: theme.brilliant.colorEnd,
        opacity: Math.min(1.0, baseOpacity + 0.04),
        width: Math.round(20 * scale),
        badge: "!!",
        originDot: true
      }
    ];

    for (const layer of layers) {
      if (!layer.show || !layer.uci) continue;
      const parsed = parseUciMove(layer.uci);
      if (!parsed) continue;
      const el = createSeamlessArrow(
        squareNameToSvgCenter,
        parsed.from,
        parsed.to,
        isFlipped,
        {
          color: layer.color,
          colorEnd: layer.colorEnd,
          style: theme.style,
          opacity: layer.opacity,
          width: layer.width,
          dash: layer.dash || null,
          showOriginDot: Boolean(layer.originDot),
          filter: theme.filter
        }
      );
      if (el) {
        el.classList.add("cba-arrow-enter");
        svg.appendChild(el);
      }
      if (layer.badge) {
        const badge = createSquareBadge(parsed.to, isFlipped, layer.colorEnd || layer.color, layer.badge);
        if (badge) svg.appendChild(badge);
      }
    }

    if (settings.showHanging && !focusOnly && effectiveFen && typeof findHangingPieces === "function") {
      const hanging = findHangingPieces(effectiveFen).filter((h) => h.value >= 3).slice(0, 3);
      for (const h of hanging) {
        const marker = createHangingMarker(h.square, isFlipped, h.reason);
        if (marker) svg.appendChild(marker);
      }
    }

    updateEvalBar(moves.whiteEvalCp, isFlipped);
    updateHudStrip(moves, effectiveFen);

    if (moves.isMate) {
      const topUci = (settings.showBrilliant && moves.brilliant) || (settings.showBest && moves.best);
      const parsedTop = topUci ? parseUciMove(topUci) : null;
      if (parsedTop) {
        const ringColor = (settings.showBrilliant && moves.brilliant) ? theme.brilliant.colorEnd : theme.best.colorEnd;
        const ring = createMateRing(parsedTop.to, isFlipped, ringColor);
        if (ring) svg.appendChild(ring);
      }
    }
  }

  function redrawCurrentArrows() {
    if (!settings.enabled) {
      clearArrows(true);
      return;
    }
    if (
      lastRenderedMoves.brilliant ||
      lastRenderedMoves.best ||
      lastRenderedMoves.medium ||
      lastRenderedMoves.bad ||
      lastRenderedMoves.threat
    ) {
      renderArrows(lastRenderedMoves, lastRenderedFlipped, lastRenderedFen);
    }
  }

  function evaluateBoard(force = false, bypassPending = false) {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      lastRenderedStateKey = "";
      pendingStateKey = "";
      pendingRequestStartedAt = 0;
      lastEpSquare = "-";
      consecutiveFailures = 0;
      lastFailureAt = 0;
      animWaitStart = 0;
    }

    const board = findBoard();
    if (!board) {
      if (orientationObserver) {
        orientationObserver.disconnect();
        orientationObserver = null;
      }
      activeBoard = null;
      setDebugStatus("no-board", { pieces: 0, arrows: 0, turn: null, myColor: null, fen: "" });
      clearArrows(true);
      updateGameOverReviewButton(false);
      return;
    }

    if (board !== activeBoard) {
      attachToBoard(board);
    }

    const gameOver = isGameOver();
    updateGameOverReviewButton(gameOver);

    if (!settings.enabled) {
      setDebugStatus("disabled", { arrows: 0 });
      clearArrows(true);
      return;
    }

    if (gameOver) {
      setDebugStatus("gameover", { arrows: 0 });
      clearArrows(false);
      return;
    }

    // Do not flicker or clear arrows mid-drag/mid-animation; cap anim wait so it never stalls
    if (!force && isPieceDragging(board)) {
      setDebugStatus("dragging");
      scheduleCheck(false);
      return;
    }
    if (!force && isBoardAnimating(board)) {
      if (!animWaitStart) animWaitStart = Date.now();
      if (Date.now() - animWaitStart < 320) {
        setDebugStatus("anim");
        scheduleCheck(false);
        return;
      }
    }
    animWaitStart = 0;

    const pieces = readPiecesFromBoard(board);
    if (pieces.length < 2) {
      setDebugStatus("no-pieces", { pieces: pieces.length, arrows: 0 });
      clearArrows(true);
      return;
    }

    const isFlipped = isBoardFlipped(board);
    lastObservedFlipped = isFlipped;
    const myColor = isFlipped ? "b" : "w";

    // Ensure Eval Bar appears immediately when board is detected
    updateEvalBar(lastKnownWhiteEvalCp, isFlipped);

    const tempFen = buildFenFromPieces(pieces, "w");
    if (!tempFen) {
      setDebugStatus("bad-fen", { pieces: pieces.length, myColor });
      return;
    }
    const boardPlacement = tempFen.split(" ")[0];
    const turn = detectTurn(board, pieces, myColor, boardPlacement);
    const posKey = `${boardPlacement} ${turn}`;

    if (
      (boardPlacement === START_BOARD_FEN && turn === "w") ||
      lastPieceCount > 0 && pieces.length > lastPieceCount
    ) {
      positionCounts = new Map();
      lastRecordedPosKey = "";
      prevPiecesSnapshot = null;
      lastEpSquare = "-";
      castlingState = { K: true, Q: true, k: true, q: true };
      lastKnownWhiteEvalCp = 0;
      currentOpeningName = "";
      lastRenderedFen = "";
      updateEvalBar(0, isFlipped);
    }
    lastPieceCount = pieces.length;

    if (posKey !== lastRecordedPosKey) {
      castlingState = updateCastlingState(castlingState, pieces);
      lastEpSquare = detectEnPassantSquare(prevPiecesSnapshot, pieces, turn);
      prevPiecesSnapshot = pieces.map((p) => ({ ...p }));
      positionCounts.set(posKey, (positionCounts.get(posKey) || 0) + 1);
      lastRecordedPosKey = posKey;
    }

    if (typeof detectOpeningFromFen === "function") {
      const op = detectOpeningFromFen(tempFen);
      if (op) currentOpeningName = op;
    }
    lastRenderedFen = tempFen;

    if (turn !== myColor && !shouldAnalyzeBothSides()) {
      // Clear move arrows on opponent's turn, but keep Eval Bar & HUD visible!
      setDebugStatus("wait-turn", { turn, myColor, pieces: pieces.length, arrows: 0, fen: tempFen });
      clearArrows(false);
      updateHudStrip(lastRenderedMoves, tempFen);
      return;
    }

    const castlingStr = castlingState ? castlingStateToString(castlingState) : null;
    const fen = buildFenFromPieces(pieces, turn, castlingStr, lastEpSquare);
    if (!fen) return;

    const otherColor = turn === "w" ? "b" : "w";
    if (isKingInCheck(fen, otherColor)) {
      setDebugStatus("illegal-fen", { turn, myColor, pieces: pieces.length, fen });
      scheduleCheck(false);
      return;
    }

    const stateKey = `${fen}|${isFlipped ? "B" : "W"}|${settings.eloLimit}|${settings.showThreat}|${settings.movetimeMs}`;
    if (!force && stateKey === lastRenderedStateKey) {
      if (hasVisibleArrows(board)) {
        return;
      }
      if (hasEnabledMoves(lastRenderedMoves)) {
        renderArrows(lastRenderedMoves, isFlipped, fen);
        const svg = getOverlaySvg(board);
        setDebugStatus("ok", {
          turn,
          myColor,
          pieces: pieces.length,
          fen,
          lastError: "",
          arrows: svg ? svg.querySelectorAll(".cba-arrow-group").length : 0
        });
        return;
      }
    }

    // Never self-cancel an identical in-flight Stockfish request unless explicitly bypassed
    if (
      !bypassPending &&
      stateKey === pendingStateKey &&
      Date.now() - pendingRequestStartedAt < 2500
    ) {
      return;
    }

    if (
      !force &&
      consecutiveFailures > 0 &&
      Date.now() - lastFailureAt < Math.min(2000, 300 * consecutiveFailures)
    ) {
      return;
    }

    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    pendingStateKey = stateKey;
    pendingRequestStartedAt = Date.now();
    const reqId = ++requestCounter;
    setDebugStatus("analyzing", { turn, myColor, pieces: pieces.length, fen });

    const scheduleRetry = (delayMs, maxRetries, reason) => {
      consecutiveFailures++;
      lastFailureAt = Date.now();
      setDebugStatus(`err:${reason}`, { turn, myColor, pieces: pieces.length, fen, lastError: reason });
      if (consecutiveFailures <= maxRetries && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          evaluateBoard(true);
        }, delayMs);
      }
    };

    try {
      chrome.runtime.sendMessage(
        {
          type: "ANALYZE_POSITION",
          fen,
          movetimeMs: settings.movetimeMs,
          eloLimit: settings.eloLimit,
          wantThreat: settings.showThreat,
          positionCounts: Object.fromEntries(positionCounts),
          requestId: reqId
        },
        (response) => {
          if (reqId !== requestCounter) return;
          pendingStateKey = "";
          pendingRequestStartedAt = 0;
          if (!settings.enabled) return;

          if (response && response.cancelled) {
            setDebugStatus("cancelled-retry", { turn, myColor, pieces: pieces.length, fen });
            if (!retryTimer) {
              retryTimer = setTimeout(() => {
                retryTimer = null;
                evaluateBoard(true);
              }, 150);
            }
            return;
          }

          if (chrome.runtime.lastError || !response || !response.ok) {
            const errMsg = chrome.runtime.lastError
              ? chrome.runtime.lastError.message
              : (response && response.error) || "empty";
            scheduleRetry(Math.min(1800, 250 * (consecutiveFailures + 1)), 8, errMsg);
            return;
          }

          const hasAnyMove = Boolean(
            response.brilliant ||
            response.best ||
            response.medium ||
            response.bad ||
            response.threat
          );
          if (!hasAnyMove) {
            scheduleRetry(300 * (consecutiveFailures + 1), 4, "no-moves");
            return;
          }

          consecutiveFailures = 0;
          lastFailureAt = 0;
          lastRenderedStateKey = stateKey;
          renderArrows(
            {
              brilliant: response.brilliant,
              best: response.best,
              medium: response.medium,
              bad: response.bad,
              reply: response.reply,
              threat: response.threat,
              pvMoves: Array.isArray(response.pvMoves) ? response.pvMoves : [],
              mateIn: response.mateIn !== undefined ? response.mateIn : null,
              isMate: Boolean(response.isMate),
              whiteEvalCp: Number(response.whiteEvalCp) || 0
            },
            isFlipped,
            fen
          );
          const svg = getOverlaySvg(activeBoard);
          setDebugStatus("ok", {
            turn,
            myColor,
            pieces: pieces.length,
            fen,
            lastError: "",
            arrows: svg ? svg.querySelectorAll(".cba-arrow-group").length : 0
          });
        }
      );
    } catch (err) {
      pendingStateKey = "";
      pendingRequestStartedAt = 0;
      const msg = err && err.message ? err.message : String(err);
      setDebugStatus(`err:${msg}`, { turn, myColor, pieces: pieces.length, fen, lastError: msg });
    }
  }

  let checkTimer = null;
  function scheduleCheck(force = false) {
    pendingForce = pendingForce || force;
    if (checkTimer && Date.now() - checkScheduledAt >= 200) {
      return;
    }
    if (checkTimer) {
      clearTimeout(checkTimer);
    } else {
      checkScheduledAt = Date.now();
    }
    checkTimer = setTimeout(() => {
      const useForce = pendingForce;
      checkTimer = null;
      pendingForce = false;
      checkScheduledAt = 0;
      evaluateBoard(useForce);
    }, 90);
  }

  function attachToBoard(board) {
    if (boardObserver) {
      boardObserver.disconnect();
      boardObserver = null;
    }
    if (orientationObserver) {
      orientationObserver.disconnect();
      orientationObserver = null;
    }
    if (boardResizeObserver) {
      boardResizeObserver.disconnect();
      boardResizeObserver = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    activeBoard = board;
    lastRenderedStateKey = "";
    pendingStateKey = "";
    pendingRequestStartedAt = 0;
    consecutiveFailures = 0;
    lastFailureAt = 0;
    animWaitStart = 0;
    positionCounts = new Map();
    lastRecordedPosKey = "";
    lastPieceCount = 0;
    prevPiecesSnapshot = null;
    lastEpSquare = "-";
    castlingState = null;
    currentOpeningName = "";
    lastRenderedFen = "";

    boardObserver = new MutationObserver((mutations) => {
      const hasRelevant = mutations.some(
        (m) => !(m.target && m.target.closest && m.target.closest(`#${OVERLAY_ID}`))
      );
      if (hasRelevant) {
        scheduleCheck(false);
      }
    });
    boardObserver.observe(board, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: IS_LICHESS ? ["class", "style"] : ["class"]
    });

    if (IS_LICHESS) {
      const wrap = board.closest(".cg-wrap");
      lastObservedFlipped = isBoardFlipped(board);
      if (wrap) {
        orientationObserver = new MutationObserver(() => {
          const nowFlipped = isBoardFlipped(board);
          if (nowFlipped !== lastObservedFlipped) {
            lastObservedFlipped = nowFlipped;
            scheduleCheck(true);
          }
        });
        orientationObserver.observe(wrap, {
          attributes: true,
          attributeFilter: ["class"]
        });
      }
    }

    if (typeof ResizeObserver !== "undefined") {
      boardResizeObserver = new ResizeObserver(() => {
        const bar = document.getElementById(EVAL_BAR_ID);
        if (bar && bar.style.display !== "none") {
          positionEvalBarToBoard(bar, board);
        }
        const svg = getOverlaySvg(board);
        if (svg && svg.style.display !== "none") {
          positionOverlayToBoard(svg, board);
        }
        const hud = document.getElementById(HUD_ID);
        if (hud && hud.style.display !== "none") {
          positionHudToBoard(hud, board);
        }
        if (!lastRenderedStateKey && settings.enabled) {
          scheduleCheck(false);
        }
      });
      boardResizeObserver.observe(board);
    }
  }

  function init() {
    loadSettings();

    const board = findBoard();
    if (board) {
      attachToBoard(board);
      scheduleCheck(true);
    }

    docObserver = new MutationObserver(() => {
      const current = findBoard();
      if (current && current !== activeBoard) {
        attachToBoard(current);
        scheduleCheck(true);
      }
    });
    docObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    setInterval(() => {
      evaluateBoard(false);
      if (activeBoard && settings.enabled) {
        if (settings.showEvalBar) {
          const bar = document.getElementById(EVAL_BAR_ID);
          if (bar && bar.style.display !== "none") {
            positionEvalBarToBoard(bar, activeBoard);
          }
        }
        const svg = getOverlaySvg(activeBoard);
        if (svg && svg.style.display !== "none") {
          positionOverlayToBoard(svg, activeBoard);
        }
        const hud = document.getElementById(HUD_ID);
        if (hud && hud.style.display !== "none") {
          positionHudToBoard(hud, activeBoard);
        }
      }
    }, 450);

    const realign = () => {
      if (activeBoard && settings.enabled) {
        if (settings.showEvalBar) {
          positionEvalBarToBoard(document.getElementById(EVAL_BAR_ID), activeBoard);
        }
        const svg = getOverlaySvg(activeBoard);
        if (svg && svg.style.display !== "none") {
          positionOverlayToBoard(svg, activeBoard);
        }
        const hud = document.getElementById(HUD_ID);
        if (hud && hud.style.display !== "none") {
          positionHudToBoard(hud, activeBoard);
        }
      }
    };
    window.addEventListener("resize", realign);
    window.addEventListener("scroll", realign, { passive: true });

    const recheckIfMissing = () => {
      if (activeBoard && settings.enabled && !hasVisibleArrows(activeBoard)) {
        scheduleCheck(false);
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        recheckIfMissing();
      }
    });
    window.addEventListener("focus", recheckIfMissing);

    window.addEventListener("keydown", (e) => {
      if (e.altKey && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        const nextEnabled = !settings.enabled;
        settings.enabled = nextEnabled;
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ enabled: nextEnabled });
        }
        if (!nextEnabled) {
          clearArrows(true);
        } else {
          scheduleCheck(true);
        }
      } else if (e.altKey && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        lastRenderedStateKey = "";
        pendingStateKey = "";
        pendingRequestStartedAt = 0;
        consecutiveFailures = 0;
        lastFailureAt = 0;
        animWaitStart = 0;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        if (activeBoard && settings.enabled) {
          evaluateBoard(true, true);
        }
      } else if (e.altKey && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        settings.showEvalBar = !settings.showEvalBar;
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ showEvalBar: settings.showEvalBar });
        }
        if (activeBoard) updateEvalBar(lastKnownWhiteEvalCp, isBoardFlipped(activeBoard));
      } else if (e.altKey && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        settings.showHud = !settings.showHud;
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ showHud: settings.showHud });
        }
        updateHudStrip(lastRenderedMoves, lastRenderedFen);
      } else if (e.altKey && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        settings.focusBestOnly = !settings.focusBestOnly;
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ focusBestOnly: settings.focusBestOnly });
        }
        redrawCurrentArrows();
      }
    });
  }

  init();
})();
