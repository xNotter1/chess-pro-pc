import { Chess } from "./vendor/chess.mjs";

const {
  evalToWhitePercent,
  squareNameToSvgCenter,
  parseUciMove,
  parseStockfishInfoLine,
  extractPvMoves,
  normalizeScore,
  isSacrificeMove
} = globalThis.ChessBoardArrowsLogic;

const {
  createPieceSvg,
  createSeamlessArrow,
  SoundFX,
  computeMaterialDiff
} = globalThis.ChessBoardUi;

const {
  detectOpeningFromUciList,
  decodeChessComTcn,
  parseChessComGameUrl,
  parseLichessGameUrl,
  classifyReviewedMove,
  computeAccuracy,
  formatEvalText,
  buildTurkishExplanation
} = globalThis.ChessReviewLogic;

const { BOT_PROFILES, PUZZLES, LESSONS } = globalThis.ChessPuzzlesAndLessons;
const { computePlayerInsights, normalizeLichessGameForInsights } = globalThis.ChessInsightsLogic;

const SVG_NS = "http://www.w3.org/2000/svg";

// ==================== NAVIGATION & SOUND ====================
function switchTab(tabName) {
  for (const b of document.querySelectorAll(".nav-btn")) {
    b.classList.toggle("active", b.dataset.tab === tabName);
  }
  for (const p of document.querySelectorAll(".tab-panel")) {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  }
}

for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
}

const soundToggleBtn = document.getElementById("soundToggleBtn");
soundToggleBtn.addEventListener("click", () => {
  SoundFX.muted = !SoundFX.muted;
  soundToggleBtn.textContent = SoundFX.muted ? "🔇 Ses Efektleri: Kapalı" : "🔊 Ses Efektleri: Açık";
});

// ==================== STOCKFISH WORKER ENGINE ====================
let sfWorker = null;
let sfReady = false;
let sfQueue = Promise.resolve();

function ensureStockfish() {
  if (sfReady && sfWorker) return Promise.resolve();
  return new Promise((resolve, reject) => {
    sfWorker = new Worker(chrome.runtime.getURL("engine/stockfish-19-lite-single.js"));
    let uciOk = false;
    sfWorker.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data.trim() : "";
      if (!uciOk && line === "uciok") {
        uciOk = true;
        sfWorker.postMessage("isready");
      } else if (uciOk && !sfReady && line === "readyok") {
        sfReady = true;
        resolve();
      }
    };
    sfWorker.onerror = reject;
    sfWorker.postMessage("uci");
  });
}

function analyzePosition(fen, { movetimeMs = 135, multiPv = 2, uciElo = 0 } = {}) {
  // Handle terminal positions deterministically (prevents checkmate 0.0 bug!)
  const probe = new Chess(fen);
  const turn = probe.turn();
  if (probe.isCheckmate()) {
    const whiteWon = turn === "b";
    return Promise.resolve({
      bestUci: null,
      pvMoves: [],
      candidates: [],
      secondBestGapCp: 0,
      whiteEvalCp: whiteWon ? 10000 : -10000,
      mateWhite: 0
    });
  }
  if (probe.isDraw()) {
    return Promise.resolve({
      bestUci: null,
      pvMoves: [],
      candidates: [],
      secondBestGapCp: 0,
      whiteEvalCp: 0,
      mateWhite: null
    });
  }

  sfQueue = sfQueue.then(async () => {
    await ensureStockfish();
    return new Promise((resolve) => {
      if (uciElo > 0) {
        const clamped = Math.max(1320, Math.min(3190, uciElo));
        sfWorker.postMessage("setoption name UCI_LimitStrength value true");
        sfWorker.postMessage(`setoption name UCI_Elo value ${clamped}`);
      } else {
        sfWorker.postMessage("setoption name UCI_LimitStrength value false");
      }
      sfWorker.postMessage(`setoption name MultiPV value ${Math.max(1, multiPv)}`);

      const byDepth = new Map();
      const pvByMove = new Map();

      const onMsg = (e) => {
        const line = typeof e.data === "string" ? e.data.trim() : "";
        if (line.startsWith("info ")) {
          const parsed = parseStockfishInfoLine(line);
          if (parsed) {
            if (!byDepth.has(parsed.depth)) byDepth.set(parsed.depth, new Map());
            const dm = byDepth.get(parsed.depth);
            if (!dm.has(parsed.multipv) || !parsed.isBound) {
              dm.set(parsed.multipv, parsed);
            }
            const fullPv = extractPvMoves(line, 6);
            if (fullPv.length > 0) pvByMove.set(parsed.uci, fullPv);
          }
        } else if (line.startsWith("bestmove ")) {
          sfWorker.removeEventListener("message", onMsg);
          const bmMatch = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
          const depths = Array.from(byDepth.keys()).sort((a, b) => b - a);
          let cands = [];
          for (const d of depths) {
            const arr = Array.from(byDepth.get(d).values()).sort((a, b) => a.multipv - b.multipv);
            if (arr.length >= Math.min(2, multiPv) || d === depths[depths.length - 1]) {
              cands = arr;
              break;
            }
          }

          const top = cands[0] || null;
          const second = cands[1] || null;
          const bestUci = (top && top.uci) || (bmMatch ? bmMatch[1] : null);
          let sideCp = 0;
          let mateSide = null;
          if (top && top.mateIn !== null) {
            mateSide = top.mateIn;
            sideCp = top.mateIn > 0 ? 10000 : -10000;
          } else if (top && Number.isFinite(top.scoreCp)) {
            sideCp = top.scoreCp;
          }

          const secondBestGapCp = top && second
            ? Math.max(0, Math.min(1000, normalizeScore(top) - normalizeScore(second)))
            : 0;

          const whiteEvalCp = turn === "w" ? sideCp : -sideCp;
          const mateWhite = mateSide !== null ? (turn === "w" ? mateSide : -mateSide) : null;

          resolve({
            bestUci,
            pvMoves: bestUci ? (pvByMove.get(bestUci) || [bestUci]) : [],
            candidates: cands,
            secondBestGapCp,
            whiteEvalCp,
            mateWhite
          });
        }
      };

      sfWorker.addEventListener("message", onMsg);
      sfWorker.postMessage(`position fen ${fen}`);
      sfWorker.postMessage(`go movetime ${movetimeMs}`);
    });
  });

  return sfQueue;
}

// ==================== SHARED INTERACTIVE BOARD RENDERER ====================
function renderBoard(gridEl, fen, {
  flipped = false,
  selectedSq = null,
  legalMoves = [],
  hlFrom = null,
  hlTo = null,
  onSquareSelect = null,
  onDragMove = null
} = {}) {
  const chess = new Chess(fen);
  const board = chess.board();
  const inCheck = chess.inCheck();
  const checkedKingColor = inCheck ? chess.turn() : null;

  const legalTargets = new Map();
  for (const m of legalMoves) {
    legalTargets.set(m.to, Boolean(m.captured));
  }

  gridEl.innerHTML = "";

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const boardRow = flipped ? 7 - r : r;
      const boardCol = flipped ? 7 - c : c;
      const fileChar = String.fromCharCode(97 + boardCol);
      const rankNum = 8 - boardRow;
      const sqName = fileChar + rankNum;

      const sqEl = document.createElement("div");
      const isLight = (boardRow + boardCol) % 2 === 0;
      sqEl.className = `sq ${isLight ? "light" : "dark"}`;
      sqEl.dataset.sq = sqName;

      if (hlFrom === sqName) sqEl.classList.add("hl-from");
      if (hlTo === sqName) sqEl.classList.add("hl-to");
      if (selectedSq === sqName) sqEl.classList.add("selected");

      const piece = board[boardRow][boardCol];
      if (piece && piece.type === "k" && piece.color === checkedKingColor) {
        sqEl.classList.add("in-check");
      }

      if (legalTargets.has(sqName)) {
        const ind = document.createElement("div");
        ind.className = piece ? "legal-ring" : "legal-dot";
        sqEl.appendChild(ind);
      }

      if (piece) {
        const fenChar = piece.color === "w" ? piece.type.toUpperCase() : piece.type;
        const wrap = document.createElement("div");
        wrap.style.cssText = "width:100%;height:100%;display:flex;align-items:center;justify-content:center;z-index:3;";
        if (onDragMove) {
          wrap.draggable = true;
          wrap.addEventListener("dragstart", (e) => {
            e.dataTransfer.setData("text/plain", sqName);
          });
        }
        const svgPiece = createPieceSvg(fenChar);
        if (svgPiece) wrap.appendChild(svgPiece);
        sqEl.appendChild(wrap);
      }

      if (c === 0) {
        const rk = document.createElement("span");
        rk.className = "coord-rank";
        rk.textContent = String(rankNum);
        sqEl.appendChild(rk);
      }
      if (r === 7) {
        const fl = document.createElement("span");
        fl.className = "coord-file";
        fl.textContent = fileChar;
        sqEl.appendChild(fl);
      }

      if (onSquareSelect) {
        sqEl.addEventListener("click", () => onSquareSelect(sqName));
      }
      if (onDragMove) {
        sqEl.addEventListener("dragover", (e) => e.preventDefault());
        sqEl.addEventListener("drop", (e) => {
          e.preventDefault();
          const fromSq = e.dataTransfer.getData("text/plain");
          if (fromSq && fromSq !== sqName) onDragMove(fromSq, sqName);
        });
      }

      gridEl.appendChild(sqEl);
    }
  }
}

function drawOverlayBadge(svg, sqName, flipped, color, symbol) {
  const c = squareNameToSvgCenter(sqName, flipped);
  if (!c) return;
  const bx = c.x + 29;
  const by = c.y - 29;

  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(bx));
  circle.setAttribute("cy", String(by));
  circle.setAttribute("r", "17");
  circle.setAttribute("fill", color);
  circle.setAttribute("stroke", "#ffffff");
  circle.setAttribute("stroke-width", "2.5");

  const text = document.createElementNS(SVG_NS, "text");
  text.setAttribute("x", String(bx));
  text.setAttribute("y", String(by + 5.5));
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("fill", "#ffffff");
  text.setAttribute("font-size", "15");
  text.setAttribute("font-weight", "800");
  text.textContent = symbol;

  svg.appendChild(circle);
  svg.appendChild(text);
}

function updateEvalColumn(whiteFillEl, labelEl, whiteEvalCp, mateWhite, flipped) {
  const wp = evalToWhitePercent(whiteEvalCp);
  whiteFillEl.style.top = flipped ? "0" : "auto";
  whiteFillEl.style.bottom = flipped ? "auto" : "0";
  whiteFillEl.style.height = `${wp}%`;
  labelEl.textContent = formatEvalText(whiteEvalCp, mateWhite);
  const whiteDominant = wp > 53;
  labelEl.style.color = whiteDominant ? "#18181b" : "#f4f4f5";
  if (flipped) {
    labelEl.style.top = whiteDominant ? "3px" : "auto";
    labelEl.style.bottom = whiteDominant ? "auto" : "3px";
  } else {
    labelEl.style.top = whiteDominant ? "auto" : "3px";
    labelEl.style.bottom = whiteDominant ? "3px" : "auto";
  }
}

function playMoveSound(mv, chessAfter) {
  if (!mv) return;
  if (chessAfter && chessAfter.inCheck()) SoundFX.play("check");
  else if (mv.captured) SoundFX.play("capture");
  else SoundFX.play("move");
}

function updateMaterialTags(fen, flipped, topMatEl, bottomMatEl) {
  const mat = computeMaterialDiff(fen);
  const topColor = flipped ? "w" : "b";
  const topAdv = topColor === "w" ? mat.diff : -mat.diff;
  const botAdv = -topAdv;

  if (topAdv > 0) {
    topMatEl.style.display = "inline-block";
    topMatEl.textContent = `+${topAdv}`;
  } else {
    topMatEl.style.display = "none";
  }

  if (botAdv > 0) {
    bottomMatEl.style.display = "inline-block";
    bottomMatEl.textContent = `+${botAdv}`;
  } else {
    bottomMatEl.style.display = "none";
  }
}

// ==================== TAB 1: GAME REVIEW ====================
const rev = {
  input: document.getElementById("revInput"),
  analyzeBtn: document.getElementById("revAnalyzeBtn"),
  sampleBtn: document.getElementById("revSampleBtn"),
  statusBox: document.getElementById("revStatusBox"),
  progressWrap: document.getElementById("revProgressWrap"),
  progressFill: document.getElementById("revProgressFill"),
  userGamesBox: document.getElementById("revUserGamesBox"),
  evalLabel: document.getElementById("revEvalLabel"),
  evalWhite: document.getElementById("revEvalWhite"),
  topName: document.getElementById("revTopName"),
  topElo: document.getElementById("revTopElo"),
  topAvatar: document.getElementById("revTopAvatar"),
  topMat: document.getElementById("revTopMat"),
  bottomName: document.getElementById("revBottomName"),
  bottomElo: document.getElementById("revBottomElo"),
  bottomAvatar: document.getElementById("revBottomAvatar"),
  bottomMat: document.getElementById("revBottomMat"),
  board: document.getElementById("revBoard"),
  overlay: document.getElementById("revOverlay"),
  firstBtn: document.getElementById("revFirstBtn"),
  prevBtn: document.getElementById("revPrevBtn"),
  playBtn: document.getElementById("revPlayBtn"),
  nextBtn: document.getElementById("revNextBtn"),
  lastBtn: document.getElementById("revLastBtn"),
  flipBtn: document.getElementById("revFlipBtn"),
  coachTitle: document.getElementById("revCoachTitle"),
  coachBody: document.getElementById("revCoachBody"),
  coachAlt: document.getElementById("revCoachAlt"),
  coachActions: document.getElementById("revCoachActions"),
  playBestLineBtn: document.getElementById("revPlayBestLineBtn"),
  nextMistakeBtn: document.getElementById("revNextMistakeBtn"),
  retryMistakeBtn: document.getElementById("revRetryMistakeBtn"),
  resultsWrap: document.getElementById("revResultsWrap"),
  openingTag: document.getElementById("revOpeningTag"),
  exportCardBtn: document.getElementById("revExportCardBtn"),
  accWhiteName: document.getElementById("revAccWhiteName"),
  accWhiteVal: document.getElementById("revAccWhiteVal"),
  accBlackName: document.getElementById("revAccBlackName"),
  accBlackVal: document.getElementById("revAccBlackVal"),
  graph: document.getElementById("revGraph"),
  summaryRows: document.getElementById("revSummaryRows"),
  moveList: document.getElementById("revMoveList")
};

let revData = [];
let revIdx = 0;
let revFlipped = false;
let revMeta = { white: "Beyaz", black: "Siyah", whiteElo: "", blackElo: "" };
let revAutoPlayTimer = null;
let revRetryState = null; // { targetBestUci, beforeFen, selectedSq }

function stopRevAutoPlay() {
  if (revAutoPlayTimer) {
    clearInterval(revAutoPlayTimer);
    revAutoPlayTimer = null;
    rev.playBtn.textContent = "▶";
  }
}

function updateRevPlayerBars() {
  const topIsWhite = revFlipped;
  rev.topName.textContent = topIsWhite ? revMeta.white : revMeta.black;
  rev.topElo.textContent = topIsWhite
    ? (revMeta.whiteElo ? `(${revMeta.whiteElo})` : "")
    : (revMeta.blackElo ? `(${revMeta.blackElo})` : "");
  rev.topAvatar.textContent = topIsWhite ? "♔" : "♚";

  rev.bottomName.textContent = topIsWhite ? revMeta.black : revMeta.white;
  rev.bottomElo.textContent = topIsWhite
    ? (revMeta.blackElo ? `(${revMeta.blackElo})` : "")
    : (revMeta.whiteElo ? `(${revMeta.whiteElo})` : "");
  rev.bottomAvatar.textContent = topIsWhite ? "♚" : "♔";
}

function renderRevCurrent(playAudio = false) {
  if (!revData.length) {
    renderBoard(rev.board, new Chess().fen(), { flipped: revFlipped });
    return;
  }

  revRetryState = null;
  const item = revData[revIdx];
  renderBoard(rev.board, item.fen, {
    flipped: revFlipped,
    hlFrom: item.move ? item.move.from : null,
    hlTo: item.move ? item.move.to : null
  });

  if (playAudio && item.move) {
    playMoveSound(item.move, new Chess(item.fen));
  }

  updateRevPlayerBars();
  updateMaterialTags(item.fen, revFlipped, rev.topMat, rev.bottomMat);
  updateEvalColumn(rev.evalWhite, rev.evalLabel, item.whiteEvalCp, item.mateWhite, revFlipped);

  rev.overlay.innerHTML = "";
  if (item.move && item.classification) {
    drawOverlayBadge(rev.overlay, item.move.to, revFlipped, item.classification.color, item.classification.symbol);
    if (
      item.bestUci &&
      item.bestUci !== item.playedUci &&
      !["best", "brilliant", "great", "book"].includes(item.classification.key)
    ) {
      const pb = parseUciMove(item.bestUci);
      if (pb) {
        const arr = createSeamlessArrow(squareNameToSvgCenter, pb.from, pb.to, revFlipped, {
          color: "#22c55e",
          opacity: 0.9,
          width: 17
        });
        if (arr) rev.overlay.appendChild(arr);
      }
    }
  }

  // Coach Card
  if (item.classification) {
    rev.coachTitle.innerHTML = `<span class="cls-pill" style="background:${item.classification.color}">${item.classification.symbol}</span> <span>${item.explanation.title}</span>`;
  } else {
    rev.coachTitle.textContent = item.explanation.title;
  }
  rev.coachBody.textContent = item.explanation.reason;

  if (item.explanation.alternative) {
    rev.coachAlt.style.display = "block";
    rev.coachAlt.textContent = item.explanation.alternative;
  } else {
    rev.coachAlt.style.display = "none";
  }

  const hasPvPreview = Boolean(item.pvBefore && item.pvBefore.length > 0 && item.classification && !["best", "brilliant", "great", "book"].includes(item.classification.key));
  rev.playBestLineBtn.style.display = hasPvPreview ? "inline-flex" : "none";
  rev.retryMistakeBtn.style.display = hasPvPreview ? "inline-flex" : "none";
  rev.coachActions.style.display = revData.length > 1 ? "flex" : "none";

  for (const btn of rev.moveList.querySelectorAll(".mv-btn")) {
    const active = Number(btn.dataset.idx) === revIdx;
    btn.classList.toggle("active", active);
    if (active) btn.scrollIntoView({ block: "nearest" });
  }

  drawRevGraphCursor();
}

function goToRevIdx(nextIdx, playAudio = false) {
  if (!revData.length) return;
  revIdx = Math.max(0, Math.min(revData.length - 1, nextIdx));
  renderRevCurrent(playAudio);
}

function renderRevGraph() {
  const svg = rev.graph;
  svg.innerHTML = "";
  if (revData.length < 2) return;

  const n = revData.length - 1;
  const coords = revData.map((it, idx) => {
    const x = (idx / n) * 400;
    const y = 84 - (evalToWhitePercent(it.whiteEvalCp) / 100) * 84;
    return [x, y];
  });

  // White area fill
  const areaPts = [`0,84`, ...coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`), `400,84`].join(" ");
  const area = document.createElementNS(SVG_NS, "polygon");
  area.setAttribute("points", areaPts);
  area.setAttribute("fill", "rgba(244, 244, 245, 0.22)");
  svg.appendChild(area);

  const mid = document.createElementNS(SVG_NS, "line");
  mid.setAttribute("x1", "0");
  mid.setAttribute("y1", "42");
  mid.setAttribute("x2", "400");
  mid.setAttribute("y2", "42");
  mid.setAttribute("stroke", "rgba(129, 182, 76, 0.55)");
  mid.setAttribute("stroke-width", "1");
  svg.appendChild(mid);

  const line = document.createElementNS(SVG_NS, "polyline");
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#ffffff");
  line.setAttribute("stroke-width", "2");
  line.setAttribute("points", coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
  svg.appendChild(line);

  const cursor = document.createElementNS(SVG_NS, "line");
  cursor.id = "revGraphCursor";
  cursor.setAttribute("y1", "0");
  cursor.setAttribute("y2", "84");
  cursor.setAttribute("stroke", "#81b64c");
  cursor.setAttribute("stroke-width", "2.5");
  svg.appendChild(cursor);

  svg.onclick = (e) => {
    stopRevAutoPlay();
    const rect = svg.getBoundingClientRect();
    const idx = Math.round(((e.clientX - rect.left) / rect.width) * n);
    goToRevIdx(idx, true);
  };
}

function drawRevGraphCursor() {
  const cursor = document.getElementById("revGraphCursor");
  if (!cursor || revData.length < 2) return;
  const x = (revIdx / (revData.length - 1)) * 400;
  cursor.setAttribute("x1", x.toFixed(1));
  cursor.setAttribute("x2", x.toFixed(1));
}

export async function runFullGameReview(chessInstance, meta = {}) {
  switchTab("review");
  stopRevAutoPlay();
  rev.analyzeBtn.disabled = true;
  rev.userGamesBox.style.display = "none";

  revMeta = {
    white: meta.white || "Beyaz",
    black: meta.black || "Siyah",
    whiteElo: meta.whiteElo || "",
    blackElo: meta.blackElo || ""
  };
  if (typeof meta.flipped === "boolean") {
    revFlipped = meta.flipped;
  }

  try {
    const verboseMoves = chessInstance.history({ verbose: true });
    if (verboseMoves.length === 0) {
      throw new Error("Bu oyunda analiz edilecek hamle bulunamadı.");
    }

    const startFen = chessInstance.header().FEN || undefined;
    const replay = startFen ? new Chess(startFen) : new Chess();
    const positions = [{ fen: replay.fen(), move: null }];
    const uciList = [];

    for (const mv of verboseMoves) {
      replay.move(mv);
      positions.push({ fen: replay.fen(), move: mv });
      uciList.push(mv.from + mv.to + (mv.promotion || ""));
    }

    const openingInfo = startFen
      ? { name: "Özel Başlangıç Konumu", bookPlyCount: 0 }
      : detectOpeningFromUciList(uciList);

    rev.progressWrap.style.display = "block";
    const evals = [];
    for (let i = 0; i < positions.length; i++) {
      const pct = Math.round((i / positions.length) * 100);
      rev.progressFill.style.width = `${pct}%`;
      rev.statusBox.textContent = `Stockfish 19 analiz ediyor: ${i} / ${positions.length - 1} hamle (%${pct})...`;
      evals.push(await analyzePosition(positions[i].fen, { movetimeMs: 130, multiPv: 2 }));
    }

    revData = [{
      fen: positions[0].fen,
      move: null,
      whiteEvalCp: evals[0].whiteEvalCp,
      mateWhite: evals[0].mateWhite,
      classification: null,
      pvBefore: [],
      explanation: {
        title: `Açılış: ${openingInfo.name}`,
        reason: "Sağ/sol ok tuşlarıyla veya Boşluk tuşuyla tüm maçı adım adım inceleyebilirsin.",
        alternative: ""
      }
    }];

    const wLosses = [];
    const bLosses = [];

    for (let i = 1; i < positions.length; i++) {
      const beforeFen = positions[i - 1].fen;
      const afterFen = positions[i].fen;
      const mv = positions[i].move;
      const be = evals[i - 1];
      const ae = evals[i];
      const mover = mv.color;

      const evalBeforeSideCp = mover === "w" ? be.whiteEvalCp : -be.whiteEvalCp;
      const evalAfterSideCp = mover === "w" ? ae.whiteEvalCp : -ae.whiteEvalCp;
      const mateBefore = be.mateWhite !== null ? (mover === "w" ? be.mateWhite : -be.mateWhite) : null;
      const mateAfter = ae.mateWhite !== null ? (mover === "w" ? ae.mateWhite : -ae.mateWhite) : null;

      const playedUci = mv.from + mv.to + (mv.promotion || "");
      const bestUci = be.bestUci;
      const isSac = isSacrificeMove(beforeFen, playedUci, null);
      const isBookMove = i <= openingInfo.bookPlyCount;
      const isCheckmateMove = new Chess(afterFen).isCheckmate();

      const cls = classifyReviewedMove({
        evalBeforeSideCp,
        evalAfterSideCp,
        mateBefore,
        mateAfter,
        playedUci,
        bestUci,
        isSacrifice: isSac,
        isBookMove,
        isCheckmateMove,
        secondBestGapCp: be.secondBestGapCp
      });

      if (mover === "w") wLosses.push(cls.cpLoss);
      else bLosses.push(cls.cpLoss);

      let bestSan = null;
      let bestCap = false;
      let bestChk = false;
      if (bestUci) {
        const pb = parseUciMove(bestUci);
        if (pb) {
          try {
            const bm = new Chess(beforeFen).move({ from: pb.from, to: pb.to, promotion: pb.promotion || "q" });
            if (bm) {
              bestSan = bm.san;
              bestCap = Boolean(bm.captured);
              bestChk = bm.san.includes("+") || bm.san.includes("#");
            }
          } catch (_) {}
        }
      }

      revData.push({
        fen: afterFen,
        beforeFen,
        move: mv,
        playedUci,
        bestUci,
        bestSan,
        pvBefore: be.pvMoves || [],
        whiteEvalCp: ae.whiteEvalCp,
        mateWhite: ae.mateWhite,
        classification: cls,
        explanation: buildTurkishExplanation({
          classification: cls,
          playedSan: mv.san,
          bestSan,
          cpLoss: cls.cpLoss,
          mateBefore,
          mateAfter,
          bestCaptures: bestCap,
          bestChecks: bestChk,
          openingName: openingInfo.name
        })
      });
    }

    // Populate UI
    rev.resultsWrap.style.display = "flex";
    rev.openingTag.textContent = openingInfo.name;
    rev.accWhiteName.textContent = revMeta.white;
    rev.accBlackName.textContent = revMeta.black;
    rev.accWhiteVal.textContent = `%${computeAccuracy(wLosses)}`;
    rev.accBlackVal.textContent = `%${computeAccuracy(bLosses)}`;

    const categories = [
      { key: "brilliant", label: "Parlak (!!)", color: "#06b6d4", w: 0, b: 0 },
      { key: "great", label: "Harika (!)", color: "#3b82f6", w: 0, b: 0 },
      { key: "best", label: "En İyi (★)", color: "#22c55e", w: 0, b: 0 },
      { key: "good", label: "İyi (✓)", color: "#84cc16", w: 0, b: 0 },
      { key: "book", label: "Kitap (📖)", color: "#a88865", w: 0, b: 0 },
      { key: "inaccuracy", label: "Hafif Hata (?!)", color: "#eab308", w: 0, b: 0 },
      { key: "mistake", label: "Hata (?)", color: "#f97316", w: 0, b: 0 },
      { key: "blunder", label: "Büyük Hata (??)", color: "#ef4444", w: 0, b: 0 }
    ];

    const catMap = Object.fromEntries(categories.map((c) => [c.key, c]));
    for (let i = 1; i < revData.length; i++) {
      const c = catMap[revData[i].classification.key];
      if (c) c[revData[i].move.color]++;
    }

    rev.summaryRows.innerHTML = categories
      .filter((c) => c.w > 0 || c.b > 0 || ["brilliant", "best", "mistake", "blunder"].includes(c.key))
      .map(
        (c) => `
          <div class="bd-row">
            <span class="bd-val" style="color:${c.color}">${c.w}</span>
            <span class="bd-label" style="color:${c.color}">${c.label}</span>
            <span class="bd-val" style="color:${c.color}">${c.b}</span>
          </div>
        `
      )
      .join("");

    rev.moveList.innerHTML = "";
    for (let i = 1; i < revData.length; i += 2) {
      const num = document.createElement("div");
      num.className = "mv-num";
      num.textContent = `${Math.ceil(i / 2)}.`;
      rev.moveList.appendChild(num);

      for (const idx of [i, i + 1]) {
        const cell = document.createElement("button");
        cell.className = "mv-btn";
        if (idx < revData.length) {
          const it = revData[idx];
          cell.dataset.idx = String(idx);
          cell.innerHTML = `<span>${it.move.san}</span><span style="color:${it.classification.color};font-weight:800;">${it.classification.symbol}</span>`;
          cell.addEventListener("click", () => {
            stopRevAutoPlay();
            goToRevIdx(idx, true);
          });
        } else {
          cell.style.visibility = "hidden";
        }
        rev.moveList.appendChild(cell);
      }
    }

    renderRevGraph();
    saveMistakesForTraining(revData, revMeta);
    rev.progressWrap.style.display = "none";
    rev.statusBox.textContent = `Analiz tamamlandı: ${verboseMoves.length} hamle • ${openingInfo.name}`;
    SoundFX.play("success");
    goToRevIdx(1, false);
  } catch (err) {
    rev.progressWrap.style.display = "none";
    rev.statusBox.textContent = `Hata: ${err.message || err}`;
  } finally {
    rev.analyzeBtn.disabled = false;
  }
}

const MISTAKES_STORAGE_KEY = "cph_saved_mistakes_v1";

function loadSavedMistakes() {
  try {
    const arr = JSON.parse(localStorage.getItem(MISTAKES_STORAGE_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveMistakesForTraining(reviewItems, meta) {
  if (!Array.isArray(reviewItems)) return;
  const existing = loadSavedMistakes();
  const byFen = new Map(existing.map((m) => [m.fen, m]));

  for (const it of reviewItems) {
    if (!it || !it.classification || !it.beforeFen || !it.bestUci) continue;
    const key = it.classification.key;
    if (key !== "blunder" && key !== "mistake") continue;
    if (!byFen.has(it.beforeFen)) {
      byFen.set(it.beforeFen, {
        title: `Maç Hatası (${it.classification.symbol} ${it.move ? it.move.san : ""})`,
        theme: "Kendi Hatan",
        rating: key === "blunder" ? 1350 : 1650,
        fen: it.beforeFen,
        solution: [it.bestUci],
        hint: `${meta.white || "Beyaz"} vs ${meta.black || "Siyah"} maçında ${it.move ? it.move.san : "hatalı hamle"} yerine ${it.bestSan || it.bestUci} oyna.`
      });
    }
  }

  const merged = Array.from(byFen.values()).slice(-50);
  try {
    localStorage.setItem(MISTAKES_STORAGE_KEY, JSON.stringify(merged));
  } catch (_) {}
}

function exportReviewSummaryPng() {
  if (!revData || revData.length < 2) return;
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  canvas.height = 460;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#181714";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#81b64c";
  ctx.fillRect(0, 0, canvas.width, 6);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("Chess Pro — Maç Özeti", 32, 48);

  ctx.fillStyle = "#81b64c";
  ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText(rev.openingTag ? rev.openingTag.textContent : "", 32, 74);

  // Accuracy boxes
  const drawAccBox = (x, label, score) => {
    ctx.fillStyle = "#24221f";
    ctx.strokeStyle = "#3a3630";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, 96, 376, 86, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#a1a09d";
    ctx.font = "600 15px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(label, x + 20, 126);

    ctx.fillStyle = "#86efac";
    ctx.font = "bold 32px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(score, x + 20, 166);
  };

  drawAccBox(32, `♔ ${revMeta.white || "Beyaz"}`, rev.accWhiteVal.textContent || "—");
  drawAccBox(432, `♚ ${revMeta.black || "Siyah"}`, rev.accBlackVal.textContent || "—");

  // Eval curve box
  const gx = 32, gy = 202, gw = 776, gh = 110;
  ctx.fillStyle = "#1f1d1a";
  ctx.strokeStyle = "#322f2a";
  ctx.beginPath();
  ctx.roundRect(gx, gy, gw, gh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(129, 182, 76, 0.45)";
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh / 2);
  ctx.lineTo(gx + gw, gy + gh / 2);
  ctx.stroke();

  const n = revData.length - 1;
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh);
  for (let i = 0; i <= n; i++) {
    const px = gx + (i / n) * gw;
    const py = gy + gh - (evalToWhitePercent(revData[i].whiteEvalCp) / 100) * gh;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(gx + gw, gy + gh);
  ctx.closePath();
  ctx.fillStyle = "rgba(244, 244, 245, 0.2)";
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const px = gx + (i / n) * gw;
    const py = gy + gh - (evalToWhitePercent(revData[i].whiteEvalCp) / 100) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Stats pill bar
  const counts = { brilliant: 0, great: 0, best: 0, mistake: 0, blunder: 0 };
  for (let i = 1; i < revData.length; i++) {
    const k = revData[i].classification && revData[i].classification.key;
    if (k && Object.prototype.hasOwnProperty.call(counts, k)) counts[k]++;
  }
  const pills = [
    { label: `!! Parlak: ${counts.brilliant}`, color: "#06b6d4" },
    { label: `! Harika: ${counts.great}`, color: "#3b82f6" },
    { label: `★ En İyi: ${counts.best}`, color: "#22c55e" },
    { label: `? Hata: ${counts.mistake}`, color: "#f97316" },
    { label: `?? Büyük Hata: ${counts.blunder}`, color: "#ef4444" }
  ];
  let px = 32;
  for (const pill of pills) {
    ctx.fillStyle = "#24221f";
    ctx.strokeStyle = pill.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(px, 336, 144, 46, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pill.color;
    ctx.font = "bold 14px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(pill.label, px + 14, 364);
    px += 158;
  }

  ctx.fillStyle = "#71717a";
  ctx.font = "13px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText(`Toplam ${n} yarım hamle analiz edildi • Chess Pro Overlay & Hub v2.2`, 32, 428);

  const link = document.createElement("a");
  link.download = "chess-pro-mac-ozeti.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

if (rev.exportCardBtn) {
  rev.exportCardBtn.addEventListener("click", exportReviewSummaryPng);
}

async function handleRevImportInput(rawInput) {
  const raw = String(rawInput || "").trim();
  if (!raw) return;

  try {
    rev.statusBox.textContent = "Oyun verisi alınıyor...";
    const ccUrl = parseChessComGameUrl(raw);
    const lichessId = parseLichessGameUrl(raw);

    if (ccUrl) {
      let res = await fetch(`https://www.chess.com/callback/${ccUrl.type}/game/${ccUrl.id}`);
      if (!res.ok && ccUrl.type === "live") {
        res = await fetch(`https://www.chess.com/callback/daily/game/${ccUrl.id}`);
      }
      if (!res.ok) throw new Error(`Oyun indirilemedi (HTTP ${res.status}). PGN yapıştırarak da analiz edebilirsin.`);
      const data = await res.json();
      const g = data.game || data;
      const h = g.pgnHeaders || {};
      const startFen = h.FEN && h.SetUp === "1" ? h.FEN : undefined;
      const chess = startFen ? new Chess(startFen) : new Chess();
      for (const m of decodeChessComTcn(g.moveList || "")) {
        chess.move(m);
      }
      const bottomPlayer = data.players && data.players.bottom;
      const autoFlip = Boolean(bottomPlayer && bottomPlayer.color === "black");
      await runFullGameReview(chess, {
        white: h.White || "Beyaz",
        black: h.Black || "Siyah",
        whiteElo: h.WhiteElo || "",
        blackElo: h.BlackElo || "",
        flipped: autoFlip
      });
      return;
    }

    if (lichessId) {
      const res = await fetch(`https://lichess.org/game/export/${lichessId}?clocks=0&evals=0`, {
        headers: { Accept: "application/x-chess-pgn" }
      });
      if (!res.ok) throw new Error(`Lichess oyunu alınamadı (HTTP ${res.status}).`);
      const pgn = await res.text();
      const chess = new Chess();
      chess.loadPgn(pgn);
      const h = chess.header();
      await runFullGameReview(chess, {
        white: h.White || "Beyaz",
        black: h.Black || "Siyah",
        whiteElo: h.WhiteElo || "",
        blackElo: h.BlackElo || "",
        flipped: /\/black(?:[?#]|$)/i.test(raw)
      });
      return;
    }

    if (/https?:\/\/|chess\.com|lichess\.org/i.test(raw)) {
      throw new Error("Bu linkte geçerli bir oyun numarası bulunamadı (ör. lichess.org/AbCd1234 veya chess.com/game/123456789012).");
    }

    if (raw.includes("1.") || raw.includes("[Event ")) {
      const chess = new Chess();
      chess.loadPgn(raw);
      const h = chess.header();
      await runFullGameReview(chess, {
        white: h.White || "Beyaz",
        black: h.Black || "Siyah",
        whiteElo: h.WhiteElo || "",
        blackElo: h.BlackElo || ""
      });
      return;
    }

    // Treat as Lichess (with lichess: prefix or fallback) or Chess.com username
    const lichessPrefix = /^lichess:(.+)$/i.exec(raw);
    const username = (lichessPrefix ? lichessPrefix[1] : raw).trim();
    rev.statusBox.textContent = `${username} kullanıcısının son maçları getiriliyor...`;

    let games = [];
    let chessComFound = false;

    if (!lichessPrefix) {
      const ar = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`);
      if (ar.ok) {
        chessComFound = true;
        const ad = await ar.json();
        if (ad.archives && ad.archives.length > 0) {
          const lr = await fetch(ad.archives[ad.archives.length - 1]);
          const ld = await lr.json();
          games = (ld.games || []).slice(-12).reverse();
        }
      }
    }

    if (!chessComFound) {
      const lRes = await fetch(
        `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=12&pgnInJson=true&opening=true`,
        { headers: { Accept: "application/x-ndjson" } }
      );
      if (!lRes.ok) {
        throw new Error(`Kullanıcı bulunamadı (Lichess / Chess.com): ${username}`);
      }
      const ndjson = await lRes.text();
      games = ndjson
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => normalizeLichessGameForInsights(JSON.parse(line)))
        .filter(Boolean);
    }

    if (!games.length) throw new Error("Son dönemlerde maç bulunamadı.");

    rev.userGamesBox.innerHTML = "";
    rev.userGamesBox.style.display = "flex";
    for (const g of games) {
      const isUserWhite = g.white.username.toLowerCase() === username.toLowerCase();
      const myRes = isUserWhite ? g.white.result : g.black.result;
      const badgeColor = myRes === "win" ? "#22c55e" : (["checkmated", "timeout", "resigned", "abandoned", "lose"].includes(myRes) ? "#ef4444" : "#a1a09d");
      const wRating = g.white.rating || "?";
      const bRating = g.black.rating || "?";
      const btn = document.createElement("button");
      btn.className = "btn btn-secondary btn-sm";
      btn.style.justifyContent = "space-between";
      btn.innerHTML = `
        <span>${g.white.username} (${wRating}) vs ${g.black.username} (${bRating})</span>
        <span style="color:${badgeColor};font-weight:800;">${String(g.time_class || "oyun").toUpperCase()} • İncele →</span>
      `;
      btn.addEventListener("click", () => {
        const c = new Chess();
        c.loadPgn(g.pgn);
        runFullGameReview(c, {
          white: g.white.username,
          black: g.black.username,
          whiteElo: g.white.rating || "",
          blackElo: g.black.rating || "",
          flipped: !isUserWhite
        });
      });
      rev.userGamesBox.appendChild(btn);
    }
    rev.statusBox.textContent = `${username} için son ${games.length} maç listelendi — incelemek istediğin maça tıkla.`;
  } catch (err) {
    rev.statusBox.textContent = `Hata: ${err.message || err}`;
  }
}

rev.analyzeBtn.addEventListener("click", () => handleRevImportInput(rev.input.value));
rev.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleRevImportInput(rev.input.value);
});

rev.sampleBtn.addEventListener("click", () => {
  const samplePgn = `[White "Opera Hücumu"]\n[Black "Savunma"]\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`;
  const c = new Chess();
  c.loadPgn(samplePgn);
  runFullGameReview(c, { white: "Paul Morphy", black: "Brunswick & Isouard", whiteElo: "2600", blackElo: "1950", flipped: false });
});

rev.firstBtn.addEventListener("click", () => { stopRevAutoPlay(); goToRevIdx(0, true); });
rev.prevBtn.addEventListener("click", () => { stopRevAutoPlay(); goToRevIdx(revIdx - 1, true); });
rev.nextBtn.addEventListener("click", () => { stopRevAutoPlay(); goToRevIdx(revIdx + 1, true); });
rev.lastBtn.addEventListener("click", () => { stopRevAutoPlay(); goToRevIdx(revData.length - 1, true); });
rev.flipBtn.addEventListener("click", () => {
  revFlipped = !revFlipped;
  renderRevCurrent(false);
});

rev.playBtn.addEventListener("click", () => {
  if (!revData.length) return;
  if (revAutoPlayTimer) {
    stopRevAutoPlay();
    return;
  }
  if (revIdx >= revData.length - 1) revIdx = 0;
  rev.playBtn.textContent = "⏸";
  revAutoPlayTimer = setInterval(() => {
    if (revIdx + 1 < revData.length) {
      goToRevIdx(revIdx + 1, true);
    } else {
      stopRevAutoPlay();
    }
  }, 850);
});

// Play out Engine's Best Line (PV) visually on the board!
rev.playBestLineBtn.addEventListener("click", async () => {
  const item = revData[revIdx];
  if (!item || !item.beforeFen || !item.pvBefore || !item.pvBefore.length) return;
  stopRevAutoPlay();

  const sim = new Chess(item.beforeFen);
  rev.overlay.innerHTML = "";
  rev.coachBody.textContent = "Motorun önerdiği en iyi devam dizisi tahtada oynatılıyor...";

  for (const uci of item.pvBefore) {
    await new Promise((r) => setTimeout(r, 650));
    const pm = parseUciMove(uci);
    if (!pm) break;
    let mv = null;
    try { mv = sim.move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" }); } catch (_) { break; }
    if (!mv) break;
    renderBoard(rev.board, sim.fen(), { flipped: revFlipped, hlFrom: mv.from, hlTo: mv.to });
    playMoveSound(mv, sim);
  }
  rev.coachBody.textContent = "En iyi devam dizisi gösterildi. Maça dönmek için ok tuşlarına basabilirsin.";
});

// Jump to Next Mistake/Blunder
rev.nextMistakeBtn.addEventListener("click", () => {
  if (revData.length < 2) return;
  stopRevAutoPlay();
  for (let offset = 1; offset < revData.length; offset++) {
    const idx = (revIdx + offset) % revData.length;
    const it = revData[idx];
    if (it && it.classification && ["inaccuracy", "mistake", "blunder"].includes(it.classification.key)) {
      goToRevIdx(idx, true);
      return;
    }
  }
});

// Interactive Retry Mistake Mode!
rev.retryMistakeBtn.addEventListener("click", () => {
  const item = revData[revIdx];
  if (!item || !item.beforeFen || !item.bestUci) return;
  stopRevAutoPlay();

  revRetryState = {
    beforeFen: item.beforeFen,
    bestUci: item.bestUci,
    selectedSq: null
  };

  rev.overlay.innerHTML = "";
  rev.coachAlt.style.display = "none";
  rev.coachTitle.textContent = "🎯 Hatayı Düzelt — Sıra Sende!";
  rev.coachBody.textContent = `${item.move.san} yerine bu konumdaki en iyi hamleyi tahtada bulup oyna!`;

  const renderRetryBoard = () => {
    const c = new Chess(revRetryState.beforeFen);
    const legals = revRetryState.selectedSq ? c.moves({ square: revRetryState.selectedSq, verbose: true }) : [];
    renderBoard(rev.board, revRetryState.beforeFen, {
      flipped: revFlipped,
      selectedSq: revRetryState.selectedSq,
      legalMoves: legals,
      onSquareSelect: (sq) => {
        if (!revRetryState.selectedSq) {
          const p = c.get(sq);
          if (p && p.color === c.turn()) {
            revRetryState.selectedSq = sq;
            renderRetryBoard();
          }
          return;
        }
        if (revRetryState.selectedSq === sq) {
          revRetryState.selectedSq = null;
          renderRetryBoard();
          return;
        }
        tryRetryMove(revRetryState.selectedSq, sq);
      },
      onDragMove: (from, to) => tryRetryMove(from, to)
    });
  };

  const tryRetryMove = (from, to) => {
    const c = new Chess(revRetryState.beforeFen);
    let mv = null;
    try { mv = c.move({ from, to, promotion: "q" }); } catch (_) {}
    revRetryState.selectedSq = null;
    if (!mv) {
      renderRetryBoard();
      return;
    }
    const uci = mv.from + mv.to + (mv.promotion || "");
    if (revRetryState.bestUci.startsWith(from + to) || uci === revRetryState.bestUci) {
      SoundFX.play("success");
      renderBoard(rev.board, c.fen(), { flipped: revFlipped, hlFrom: mv.from, hlTo: mv.to });
      drawOverlayBadge(rev.overlay, mv.to, revFlipped, "#22c55e", "★");
      rev.coachTitle.textContent = `Harika! Doğru Hamle: ${mv.san}`;
      rev.coachBody.textContent = "Hatayı başarıyla telafi ettin! Sonraki hamleye geçmek için sağ oka bas.";
    } else {
      SoundFX.play("error");
      rev.coachBody.textContent = `${mv.san} en iyi çözüm değil — tekrar dene!`;
      renderRetryBoard();
    }
  };

  renderRetryBoard();
});

renderRevCurrent(false);

// ==================== TAB 2: BOTS & LIVE COACH ====================
const bot = {
  evalLabel: document.getElementById("botEvalLabel"),
  evalWhite: document.getElementById("botEvalWhite"),
  topAvatar: document.getElementById("botTopAvatar"),
  topName: document.getElementById("botTopName"),
  topElo: document.getElementById("botTopElo"),
  topMat: document.getElementById("botTopMat"),
  bottomMat: document.getElementById("botBottomMat"),
  sideLabel: document.getElementById("botSideLabel"),
  board: document.getElementById("botBoard"),
  overlay: document.getElementById("botOverlay"),
  promoModal: document.getElementById("botPromoModal"),
  promoChoices: document.getElementById("botPromoChoices"),
  profilesGrid: document.getElementById("botProfilesGrid"),
  colorSelect: document.getElementById("botColorSelect"),
  newGameBtn: document.getElementById("botNewGameBtn"),
  hintBtn: document.getElementById("botHintBtn"),
  undoBtn: document.getElementById("botUndoBtn"),
  reviewGameBtn: document.getElementById("botReviewGameBtn"),
  coachToggle: document.getElementById("botCoachToggle"),
  coachText: document.getElementById("botCoachText"),
  coachAlt: document.getElementById("botCoachAlt"),
  pgnBox: document.getElementById("botPgnBox")
};

let activeBotProfile = BOT_PROFILES[1]; // Elif 850 default
let botChess = new Chess();
let botMyColor = "w";
let botSelectedSq = null;
let botBusy = false;

function renderBotProfiles() {
  bot.profilesGrid.innerHTML = "";
  for (const prof of BOT_PROFILES) {
    const card = document.createElement("div");
    card.className = `bot-card ${prof.id === activeBotProfile.id ? "selected" : ""}`;
    card.innerHTML = `
      <div class="bot-emoji">${prof.avatar}</div>
      <div>
        <div class="bot-meta-name">${prof.name}</div>
        <div class="bot-meta-elo">${prof.elo} ELO • ${prof.badge}</div>
      </div>
    `;
    card.addEventListener("click", () => {
      activeBotProfile = prof;
      renderBotProfiles();
      startNewBotMatch();
    });
    bot.profilesGrid.appendChild(card);
  }
}

function renderBotState() {
  const hist = botChess.history({ verbose: true });
  const last = hist.length ? hist[hist.length - 1] : null;
  const flipped = botMyColor === "b";
  const legals = botSelectedSq && botChess.turn() === botMyColor
    ? botChess.moves({ square: botSelectedSq, verbose: true })
    : [];

  renderBoard(bot.board, botChess.fen(), {
    flipped,
    selectedSq: botSelectedSq,
    legalMoves: legals,
    hlFrom: last ? last.from : null,
    hlTo: last ? last.to : null,
    onSquareSelect: handleBotSquareSelect,
    onDragMove: (from, to) => attemptBotPlayerMove(from, to)
  });

  bot.topAvatar.textContent = activeBotProfile.avatar;
  bot.topName.textContent = activeBotProfile.name;
  bot.topElo.textContent = `(${activeBotProfile.elo})`;
  bot.sideLabel.textContent = botMyColor === "w" ? "(Beyaz)" : "(Siyah)";
  updateMaterialTags(botChess.fen(), flipped, bot.topMat, bot.bottomMat);
  bot.pgnBox.textContent = botChess.pgn() || "Henüz hamle oynanmadı.";
}

function askPromotionPiece(color) {
  return new Promise((resolve) => {
    bot.promoChoices.innerHTML = "";
    bot.promoModal.style.display = "flex";
    for (const p of ["q", "r", "b", "n"]) {
      const btn = document.createElement("button");
      btn.className = "promo-btn";
      const svg = createPieceSvg(color === "w" ? p.toUpperCase() : p);
      if (svg) btn.appendChild(svg);
      btn.addEventListener("click", () => {
        bot.promoModal.style.display = "none";
        resolve(p);
      });
      bot.promoChoices.appendChild(btn);
    }
  });
}

function handleBotSquareSelect(sq) {
  if (botBusy || botChess.isGameOver() || botChess.turn() !== botMyColor) return;
  if (!botSelectedSq) {
    const p = botChess.get(sq);
    if (p && p.color === botMyColor) {
      botSelectedSq = sq;
      renderBotState();
    }
    return;
  }
  if (botSelectedSq === sq) {
    botSelectedSq = null;
    renderBotState();
    return;
  }
  const p = botChess.get(sq);
  if (p && p.color === botMyColor) {
    botSelectedSq = sq;
    renderBotState();
    return;
  }
  attemptBotPlayerMove(botSelectedSq, sq);
}

async function attemptBotPlayerMove(from, to) {
  if (botBusy || botChess.isGameOver() || botChess.turn() !== botMyColor) return;
  const moving = botChess.get(from);
  if (!moving || moving.color !== botMyColor) return;

  const isPromo =
    moving.type === "p" &&
    ((botMyColor === "w" && to[1] === "8") || (botMyColor === "b" && to[1] === "1"));

  // Check legality first
  const matchingLegal = botChess.moves({ square: from, verbose: true }).find((m) => m.to === to);
  if (!matchingLegal) {
    botSelectedSq = null;
    renderBotState();
    return;
  }

  const promoPiece = isPromo ? await askPromotionPiece(botMyColor) : undefined;
  const beforeFen = botChess.fen();
  const mv = botChess.move({ from, to, promotion: promoPiece });
  botSelectedSq = null;
  bot.overlay.innerHTML = "";
  playMoveSound(mv, botChess);
  renderBotState();

  botBusy = true;
  const beforeRes = await analyzePosition(beforeFen, { movetimeMs: 120, multiPv: 2 });
  const afterRes = await analyzePosition(botChess.fen(), { movetimeMs: 120, multiPv: 1 });
  updateEvalColumn(bot.evalWhite, bot.evalLabel, afterRes.whiteEvalCp, afterRes.mateWhite, botMyColor === "b");

  if (bot.coachToggle.checked) {
    const sideBefore = botMyColor === "w" ? beforeRes.whiteEvalCp : -beforeRes.whiteEvalCp;
    const sideAfter = botMyColor === "w" ? afterRes.whiteEvalCp : -afterRes.whiteEvalCp;
    const playedUci = mv.from + mv.to + (mv.promotion || "");
    const cls = classifyReviewedMove({
      evalBeforeSideCp: sideBefore,
      evalAfterSideCp: sideAfter,
      playedUci,
      bestUci: beforeRes.bestUci,
      isSacrifice: isSacrificeMove(beforeFen, playedUci, null),
      isCheckmateMove: botChess.isCheckmate(),
      secondBestGapCp: beforeRes.secondBestGapCp
    });

    let bestSan = null;
    if (beforeRes.bestUci) {
      const pb = parseUciMove(beforeRes.bestUci);
      if (pb) {
        try {
          const bm = new Chess(beforeFen).move({ from: pb.from, to: pb.to, promotion: pb.promotion || "q" });
          if (bm) bestSan = bm.san;
        } catch (_) {}
      }
    }

    const exp = buildTurkishExplanation({
      classification: cls,
      playedSan: mv.san,
      bestSan,
      cpLoss: cls.cpLoss
    });
    bot.coachText.innerHTML = `<span class="cls-pill" style="background:${cls.color}">${cls.symbol}</span> <strong>${exp.title}</strong><br>${exp.reason}`;

    if (exp.alternative && beforeRes.bestUci && beforeRes.bestUci !== playedUci && ["inaccuracy", "mistake", "blunder"].includes(cls.key)) {
      bot.coachAlt.style.display = "block";
      bot.coachAlt.textContent = exp.alternative + " İstersen 'Hamleyi Geri Al' ile düzeltebilirsin.";
    } else {
      bot.coachAlt.style.display = "none";
    }
  }

  botBusy = false;

  if (botChess.isGameOver()) {
    announceBotGameOver();
    return;
  }

  await makeBotMove();
}

async function makeBotMove() {
  botBusy = true;
  await new Promise((r) => setTimeout(r, 240));
  const res = await analyzePosition(botChess.fen(), {
    movetimeMs: activeBotProfile.movetimeMs,
    multiPv: activeBotProfile.sampleTopN,
    uciElo: activeBotProfile.uciElo
  });

  let chosenUci = res.bestUci;
  if (activeBotProfile.sampleTopN > 1 && res.candidates.length > 1) {
    const pool = res.candidates.slice(0, activeBotProfile.sampleTopN);
    chosenUci = pool[Math.floor(Math.random() * pool.length)].uci;
  }

  if (chosenUci) {
    const pm = parseUciMove(chosenUci);
    if (pm) {
      const mv = botChess.move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" });
      playMoveSound(mv, botChess);
    }
  }

  const evalAfterBot = await analyzePosition(botChess.fen(), { movetimeMs: 100, multiPv: 1 });
  updateEvalColumn(bot.evalWhite, bot.evalLabel, evalAfterBot.whiteEvalCp, evalAfterBot.mateWhite, botMyColor === "b");
  botBusy = false;
  renderBotState();

  if (botChess.isGameOver()) announceBotGameOver();
}

function announceBotGameOver() {
  SoundFX.play("success");
  if (botChess.isCheckmate()) {
    const userWon = botChess.turn() !== botMyColor;
    bot.coachText.textContent = userWon
      ? `Tebrikler! ${activeBotProfile.name}'i şah-mat ettin! 'Bu Maçı İncele' ile tüm doğruluğunu görebilirsin.`
      : `${activeBotProfile.name} şah-mat yaptı. 'Bu Maçı İncele' ile nerede hata yaptığını görebilirsin.`;
  } else {
    bot.coachText.textContent = "Oyun beraberlikle sona erdi!";
  }
}

function startNewBotMatch() {
  botChess = new Chess();
  botMyColor = bot.colorSelect.value;
  botSelectedSq = null;
  bot.overlay.innerHTML = "";
  bot.coachAlt.style.display = "none";
  bot.coachText.textContent = `${activeBotProfile.name}: "${activeBotProfile.greeting}"`;
  updateEvalColumn(bot.evalWhite, bot.evalLabel, 0, null, botMyColor === "b");
  renderBotState();
  if (botMyColor === "b") makeBotMove();
}

bot.newGameBtn.addEventListener("click", startNewBotMatch);
bot.colorSelect.addEventListener("change", startNewBotMatch);

bot.undoBtn.addEventListener("click", () => {
  if (botBusy || botChess.history().length === 0) return;
  botChess.undo();
  if (botChess.turn() !== botMyColor && botChess.history().length > 0) {
    botChess.undo();
  }
  botSelectedSq = null;
  bot.overlay.innerHTML = "";
  bot.coachAlt.style.display = "none";
  renderBotState();
});

bot.hintBtn.addEventListener("click", async () => {
  if (botBusy || botChess.isGameOver() || botChess.turn() !== botMyColor) return;
  const res = await analyzePosition(botChess.fen(), { movetimeMs: 250, multiPv: 1 });
  if (!res.bestUci) return;
  const pm = parseUciMove(res.bestUci);
  if (!pm) return;
  bot.overlay.innerHTML = "";
  const arr = createSeamlessArrow(squareNameToSvgCenter, pm.from, pm.to, botMyColor === "b", {
    color: "#06b6d4",
    opacity: 0.92,
    width: 18
  });
  if (arr) bot.overlay.appendChild(arr);
  const bm = new Chess(botChess.fen()).move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" });
  bot.coachText.textContent = `💡 Eğitmen İpucu: Bu konumda en güçlü hamle ${bm ? bm.san : res.bestUci} (turkuaz ok).`;
});

bot.reviewGameBtn.addEventListener("click", () => {
  if (botChess.history().length === 0) return;
  const copy = new Chess();
  copy.loadPgn(botChess.pgn());
  runFullGameReview(copy, {
    white: botMyColor === "w" ? "Sen" : activeBotProfile.name,
    black: botMyColor === "b" ? "Sen" : activeBotProfile.name,
    whiteElo: botMyColor === "w" ? "" : String(activeBotProfile.elo),
    blackElo: botMyColor === "b" ? "" : String(activeBotProfile.elo),
    flipped: botMyColor === "b"
  });
});

renderBotProfiles();
startNewBotMatch();

// ==================== TAB 3: PUZZLES ====================
const puz = {
  board: document.getElementById("puzBoard"),
  overlay: document.getElementById("puzOverlay"),
  userRating: document.getElementById("puzUserRating"),
  streak: document.getElementById("puzStreak"),
  title: document.getElementById("puzTitle"),
  themeFilter: document.getElementById("puzThemeFilter"),
  meta: document.getElementById("puzMeta"),
  turnBadge: document.getElementById("puzTurnBadge"),
  statusText: document.getElementById("puzStatusText"),
  hintBox: document.getElementById("puzHintBox"),
  hintBtn: document.getElementById("puzHintBtn"),
  solutionBtn: document.getElementById("puzSolutionBtn"),
  prevBtn: document.getElementById("puzPrevBtn"),
  nextBtn: document.getElementById("puzNextBtn")
};

let puzRating = Number(localStorage.getItem("cph_puz_rating")) || 1000;
let puzStreakCount = Number(localStorage.getItem("cph_puz_streak")) || 0;
let puzFiltered = [...PUZZLES];
let puzCurrentIdx = 0;
let puzChess = new Chess();
let puzStep = 0;
let puzSelectedSq = null;
let puzFlipped = false;
let puzHintLevel = 0;
let puzFailedThisRun = false;

function syncPuzzleScoreUi() {
  puz.userRating.textContent = String(puzRating);
  puz.streak.textContent = `🔥 ${puzStreakCount}`;
  localStorage.setItem("cph_puz_rating", String(puzRating));
  localStorage.setItem("cph_puz_streak", String(puzStreakCount));
}
syncPuzzleScoreUi();

function getFilteredPuzzles() {
  const f = puz.themeFilter.value;
  if (f === "ALL") return [...PUZZLES];
  if (f === "MISTAKES") return loadSavedMistakes();
  if (f === "Açmaz") return PUZZLES.filter((x) => x.theme === "Açmaz" || x.theme === "Şiş");
  return PUZZLES.filter((x) => x.theme === f);
}

function loadPuzzleAt(idx) {
  const filterVal = puz.themeFilter.value;
  puzFiltered = getFilteredPuzzles();
  if (!puzFiltered.length) {
    if (filterVal === "MISTAKES") {
      puz.title.textContent = "Henüz Kayıtlı Hata Yok";
      puz.meta.textContent = "Önce 'Oyun İnceleme' sekmesinden bir maçı analiz et.";
      puz.turnBadge.textContent = "Hata Bulmacaları Boş";
      puz.statusText.textContent = "Oyun İnceleme'de yakalanan ? ve ?? hamlelerin otomatik olarak buraya eklenir.";
      puz.overlay.innerHTML = "";
      puz.hintBox.style.display = "none";
      renderBoard(puz.board, new Chess().fen(), { flipped: false });
      return;
    }
    puzFiltered = [...PUZZLES];
  }
  puzCurrentIdx = (idx + puzFiltered.length) % puzFiltered.length;
  const item = puzFiltered[puzCurrentIdx];

  puzChess = new Chess(item.fen);
  puzFlipped = puzChess.turn() === "b";
  puzStep = 0;
  puzSelectedSq = null;
  puzHintLevel = 0;
  puzFailedThisRun = false;
  puz.overlay.innerHTML = "";
  puz.hintBox.style.display = "none";

  puz.title.textContent = item.title;
  puz.meta.textContent = `Bulmaca #${puzCurrentIdx + 1}/${puzFiltered.length} • Tema: ${item.theme} • Zorluk: ${item.rating}`;
  puz.turnBadge.textContent = puzFlipped ? "♚ Siyah Oynar ve Kazanır" : "♔ Beyaz Oynar ve Kazanır";
  puz.turnBadge.style.color = "#ffffff";
  puz.statusText.textContent = "Tahtadaki en doğru taktik hamleyi bul!";
  renderPuzzleBoard();
}

function renderPuzzleBoard(hlFrom = null, hlTo = null) {
  const item = puzFiltered[puzCurrentIdx];
  const active = puzStep < item.solution.length;
  const legals = active && puzSelectedSq
    ? puzChess.moves({ square: puzSelectedSq, verbose: true })
    : [];

  renderBoard(puz.board, puzChess.fen(), {
    flipped: puzFlipped,
    selectedSq: puzSelectedSq,
    legalMoves: legals,
    hlFrom,
    hlTo,
    onSquareSelect: (sq) => {
      if (!active) return;
      if (!puzSelectedSq) {
        const piece = puzChess.get(sq);
        if (piece && piece.color === puzChess.turn()) {
          puzSelectedSq = sq;
          renderPuzzleBoard();
        }
        return;
      }
      if (puzSelectedSq === sq) {
        puzSelectedSq = null;
        renderPuzzleBoard();
        return;
      }
      const piece = puzChess.get(sq);
      if (piece && piece.color === puzChess.turn()) {
        puzSelectedSq = sq;
        renderPuzzleBoard();
        return;
      }
      tryPuzzleMove(puzSelectedSq, sq);
    },
    onDragMove: (from, to) => {
      if (active) tryPuzzleMove(from, to);
    }
  });
}

function tryPuzzleMove(from, to) {
  const item = puzFiltered[puzCurrentIdx];
  if (puzStep >= item.solution.length) return;

  // Validate legal chess move first
  const legal = puzChess.moves({ square: from, verbose: true }).find((m) => m.to === to);
  puzSelectedSq = null;
  if (!legal) {
    renderPuzzleBoard();
    return;
  }

  const expected = item.solution[puzStep];
  if (expected.startsWith(from + to)) {
    const pm = parseUciMove(expected);
    const mv = puzChess.move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" });
    puzStep++;
    puzHintLevel = 0;
    puz.overlay.innerHTML = "";
    playMoveSound(mv, puzChess);
    renderPuzzleBoard(mv.from, mv.to);

    if (puzStep < item.solution.length) {
      puz.statusText.textContent = "Doğru hamle! Rakip cevap veriyor...";
      setTimeout(() => {
        const rep = parseUciMove(item.solution[puzStep]);
        const rmv = puzChess.move({ from: rep.from, to: rep.to, promotion: rep.promotion || "q" });
        puzStep++;
        playMoveSound(rmv, puzChess);
        puz.statusText.textContent = "Harika! Şimdi bitirici hamleyi yap!";
        renderPuzzleBoard(rmv.from, rmv.to);
      }, 420);
    } else {
      SoundFX.play("success");
      drawOverlayBadge(puz.overlay, mv.to, puzFlipped, "#22c55e", "★");
      puz.turnBadge.textContent = "✓ Bulmaca Çözüldü!";
      puz.turnBadge.style.color = "#22c55e";
      puz.statusText.textContent = "Mükemmel hesaplama! Sonraki bulmacaya geçebilirsin.";
      if (!puzFailedThisRun) {
        puzRating += 14;
        puzStreakCount += 1;
        syncPuzzleScoreUi();
      }
    }
  } else {
    SoundFX.play("error");
    puzFailedThisRun = true;
    puzRating = Math.max(400, puzRating - 10);
    puzStreakCount = 0;
    syncPuzzleScoreUi();
    puz.turnBadge.textContent = "✖ Yanlış Hamle";
    puz.turnBadge.style.color = "#ef4444";
    puz.statusText.textContent = "Bu hamle kazandırmıyor — tekrar dene veya İpucu al!";
    renderPuzzleBoard();
  }
}

puz.themeFilter.addEventListener("change", () => loadPuzzleAt(0));
puz.prevBtn.addEventListener("click", () => loadPuzzleAt(puzCurrentIdx - 1));
puz.nextBtn.addEventListener("click", () => loadPuzzleAt(puzCurrentIdx + 1));

puz.hintBtn.addEventListener("click", () => {
  const item = puzFiltered[puzCurrentIdx];
  if (puzStep >= item.solution.length) return;
  const pm = parseUciMove(item.solution[puzStep]);
  if (!pm) return;
  puzHintLevel++;
  puz.hintBox.style.display = "block";
  puz.hintBox.textContent = item.hint;
  if (puzHintLevel === 1) {
    puzSelectedSq = pm.from;
    renderPuzzleBoard();
  } else {
    puz.overlay.innerHTML = "";
    const arr = createSeamlessArrow(squareNameToSvgCenter, pm.from, pm.to, puzFlipped, {
      color: "#06b6d4",
      opacity: 0.92,
      width: 18
    });
    if (arr) puz.overlay.appendChild(arr);
  }
});

puz.solutionBtn.addEventListener("click", async () => {
  const item = puzFiltered[puzCurrentIdx];
  puzFailedThisRun = true;
  while (puzStep < item.solution.length) {
    const pm = parseUciMove(item.solution[puzStep]);
    const mv = puzChess.move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" });
    puzStep++;
    playMoveSound(mv, puzChess);
    renderPuzzleBoard(mv.from, mv.to);
    await new Promise((r) => setTimeout(r, 550));
  }
  puz.turnBadge.textContent = "Çözüm Gösterildi";
  puz.statusText.textContent = "Sonraki bulmacayla devam edebilirsin.";
});

loadPuzzleAt(0);

// ==================== TAB 4: LESSONS & COURSES ====================
const les = {
  board: document.getElementById("lesBoard"),
  overlay: document.getElementById("lesOverlay"),
  courseList: document.getElementById("lesCourseList"),
  title: document.getElementById("lesTitle"),
  desc: document.getElementById("lesDesc"),
  prompt: document.getElementById("lesPrompt"),
  feedback: document.getElementById("lesFeedback"),
  showArrowBtn: document.getElementById("lesShowArrowBtn"),
  resetBtn: document.getElementById("lesResetBtn")
};

let completedLessons = JSON.parse(localStorage.getItem("cph_done_lessons") || "{}");
let lesActiveIdx = 0;
let lesStepIdx = 0;
let lesSelectedSq = null;

function renderCourseSelector() {
  les.courseList.innerHTML = "";
  LESSONS.forEach((course, idx) => {
    const done = Boolean(completedLessons[course.id]);
    const btn = document.createElement("button");
    btn.className = `btn ${idx === lesActiveIdx ? "btn-primary" : "btn-secondary"} btn-sm`;
    btn.style.justifyContent = "space-between";
    btn.innerHTML = `<span>${course.course} — ${course.title}</span><span>${done ? "✓ Tamamlandı" : `${course.steps.length} Adım`}</span>`;
    btn.addEventListener("click", () => {
      lesActiveIdx = idx;
      lesStepIdx = 0;
      lesSelectedSq = null;
      les.feedback.style.display = "none";
      renderCourseSelector();
      renderCurrentLesson();
    });
    les.courseList.appendChild(btn);
  });
}

function renderCurrentLesson() {
  const course = LESSONS[lesActiveIdx];
  const step = course.steps[lesStepIdx];
  const c = new Chess(step.fen);
  const flipped = c.turn() === "b";

  les.title.textContent = `${course.course}: ${course.title}`;
  les.desc.textContent = course.description;
  les.prompt.textContent = step.prompt;
  les.overlay.innerHTML = "";

  const legals = lesSelectedSq ? c.moves({ square: lesSelectedSq, verbose: true }) : [];
  renderBoard(les.board, step.fen, {
    flipped,
    selectedSq: lesSelectedSq,
    legalMoves: legals,
    onSquareSelect: (sq) => {
      if (!lesSelectedSq) {
        const p = c.get(sq);
        if (p && p.color === c.turn()) {
          lesSelectedSq = sq;
          renderCurrentLesson();
        }
        return;
      }
      if (lesSelectedSq === sq) {
        lesSelectedSq = null;
        renderCurrentLesson();
        return;
      }
      const p = c.get(sq);
      if (p && p.color === c.turn()) {
        lesSelectedSq = sq;
        renderCurrentLesson();
        return;
      }
      tryLessonMove(lesSelectedSq, sq);
    },
    onDragMove: (from, to) => tryLessonMove(from, to)
  });
}

function tryLessonMove(from, to) {
  const course = LESSONS[lesActiveIdx];
  const step = course.steps[lesStepIdx];
  const c = new Chess(step.fen);
  lesSelectedSq = null;

  if (step.expectedUci.startsWith(from + to)) {
    const pm = parseUciMove(step.expectedUci);
    const mv = c.move({ from: pm.from, to: pm.to, promotion: pm.promotion || "q" });
    playMoveSound(mv, c);
    renderBoard(les.board, c.fen(), { flipped: c.turn() === "w", hlFrom: mv.from, hlTo: mv.to });
    drawOverlayBadge(les.overlay, mv.to, c.turn() === "w", "#22c55e", "✓");

    les.feedback.style.display = "block";
    les.feedback.textContent = step.successMsg;

    if (lesStepIdx + 1 < course.steps.length) {
      lesStepIdx++;
      setTimeout(() => {
        renderCurrentLesson();
      }, 1100);
    } else {
      SoundFX.play("success");
      completedLessons[course.id] = true;
      localStorage.setItem("cph_done_lessons", JSON.stringify(completedLessons));
      renderCourseSelector();
    }
  } else {
    SoundFX.play("error");
    les.feedback.style.display = "block";
    les.feedback.textContent = "Bu hamle dersin hedefi değil; 'Hedef Hamleyi Göster' butonundan yardım alabilirsin.";
    renderCurrentLesson();
  }
}

les.showArrowBtn.addEventListener("click", () => {
  const course = LESSONS[lesActiveIdx];
  const step = course.steps[lesStepIdx];
  const c = new Chess(step.fen);
  const pm = parseUciMove(step.expectedUci);
  if (!pm) return;
  les.overlay.innerHTML = "";
  const arr = createSeamlessArrow(squareNameToSvgCenter, pm.from, pm.to, c.turn() === "b", {
    color: "#22c55e",
    opacity: 0.92,
    width: 18
  });
  if (arr) les.overlay.appendChild(arr);
});

les.resetBtn.addEventListener("click", () => {
  lesStepIdx = 0;
  lesSelectedSq = null;
  les.feedback.style.display = "none";
  renderCurrentLesson();
});

renderCourseSelector();
renderCurrentLesson();

// ==================== TAB 5: ADVANCED INSIGHTS ====================
const ins = {
  platform: document.getElementById("insPlatform"),
  username: document.getElementById("insUsername"),
  fetchBtn: document.getElementById("insFetchBtn"),
  status: document.getElementById("insStatus"),
  content: document.getElementById("insContent"),
  kpiGrid: document.getElementById("insKpiGrid"),
  ratingChart: document.getElementById("insRatingChart"),
  openingsList: document.getElementById("insOpeningsList"),
  timeAndLoss: document.getElementById("insTimeAndLoss"),
  recentGames: document.getElementById("insRecentGames")
};

if (ins.platform) {
  ins.platform.value = localStorage.getItem("cph_last_platform") || "lichess";
}
ins.username.value = localStorage.getItem("cph_last_username") || "";

async function fetchUserInsights() {
  const user = ins.username.value.trim();
  if (!user) return;
  const platform = ins.platform ? ins.platform.value : "lichess";
  localStorage.setItem("cph_last_platform", platform);
  localStorage.setItem("cph_last_username", user);
  ins.fetchBtn.disabled = true;
  ins.status.textContent =
    platform === "lichess"
      ? `${user} için Lichess son 100 maçı indiriliyor...`
      : `${user} için son 3 ayın maç arşivleri indiriliyor...`;

  try {
    let games = [];
    if (platform === "lichess") {
      const res = await fetch(
        `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=100&pgnInJson=true&opening=true`,
        { headers: { Accept: "application/x-ndjson" } }
      );
      if (!res.ok) throw new Error(`Lichess kullanıcısı bulunamadı: ${user}`);
      const ndjson = await res.text();
      games = ndjson
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => normalizeLichessGameForInsights(JSON.parse(line)))
        .filter(Boolean)
        .reverse();
    } else {
      const ar = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
      if (!ar.ok) throw new Error(`Chess.com kullanıcısı bulunamadı: ${user}`);
      const ad = await ar.json();
      const archives = (ad.archives || []).slice(-3);
      if (!archives.length) throw new Error("Kayıtlı maç arşivi bulunamadı.");

      for (const url of archives) {
        const r = await fetch(url);
        if (r.ok) {
          const d = await r.json();
          games = games.concat(d.games || []);
        }
      }
    }

    const stats = computePlayerInsights(user, games);
    if (stats.total === 0) throw new Error("Analiz edilecek tamamlanmış maç bulunamadı.");

    ins.content.style.display = "block";
    const winPct = ((stats.wins / stats.total) * 100).toFixed(1);
    const wPct = stats.asWhite.total ? ((stats.asWhite.wins / stats.asWhite.total) * 100).toFixed(1) : "0.0";
    const bPct = stats.asBlack.total ? ((stats.asBlack.wins / stats.asBlack.total) * 100).toFixed(1) : "0.0";
    const latestRating = stats.ratingHistory.length ? stats.ratingHistory[stats.ratingHistory.length - 1].rating : "—";

    ins.kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">İncelenen Maç</div>
        <div class="kpi-value">${stats.total}</div>
        <div class="kpi-sub">${stats.wins}G • ${stats.draws}B • ${stats.losses}M</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Genel Kazanma Oranı</div>
        <div class="kpi-value">%${winPct}</div>
        <div class="kpi-sub">Son Rating: ${latestRating}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Beyaz Taşlarla</div>
        <div class="kpi-value">%${wPct}</div>
        <div class="kpi-sub">${stats.asWhite.wins}G / ${stats.asWhite.total} maç</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Siyah Taşlarla</div>
        <div class="kpi-value">%${bPct}</div>
        <div class="kpi-sub">${stats.asBlack.wins}G / ${stats.asBlack.total} maç</div>
      </div>
    `;

    // Rating Chart SVG
    ins.ratingChart.innerHTML = "";
    if (stats.ratingHistory.length >= 2) {
      const ratings = stats.ratingHistory.map((x) => x.rating);
      const minR = Math.min(...ratings) - 20;
      const maxR = Math.max(...ratings) + 20;
      const span = Math.max(40, maxR - minR);
      const pts = ratings.map((r, i) => {
        const x = (i / (ratings.length - 1)) * 600;
        const y = 120 - ((r - minR) / span) * 105;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const poly = document.createElementNS(SVG_NS, "polyline");
      poly.setAttribute("fill", "none");
      poly.setAttribute("stroke", "#81b64c");
      poly.setAttribute("stroke-width", "2.5");
      poly.setAttribute("points", pts.join(" "));
      ins.ratingChart.appendChild(poly);
    }

    // Openings with W/D/L visual bar
    ins.openingsList.innerHTML = stats.topOpenings
      .map((op) => {
        const wP = ((op.wins / op.total) * 100).toFixed(0);
        const dP = ((op.draws / op.total) * 100).toFixed(0);
        return `
          <div style="padding:8px 0; border-bottom:1px solid #383531;">
            <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:600;">
              <span>${op.name}</span>
              <span style="color:#86efac;">%${wP} Galibiyet (${op.total} maç)</span>
            </div>
            <div class="wdl-bar">
              <div style="width:${wP}%; background:#22c55e;"></div>
              <div style="width:${dP}%; background:#a1a09d;"></div>
            </div>
          </div>
        `;
      })
      .join("");

    // Time classes + Loss reasons
    const tcHtml = Object.entries(stats.byTimeClass)
      .map(([tc, v]) => {
        const wr = ((v.wins / v.total) * 100).toFixed(0);
        return `<div class="stat-row"><span>⏱ ${tc.toUpperCase()}</span><span>${v.total} maç (%${wr} G)</span></div>`;
      })
      .join("");

    const lossHtml = Object.entries(stats.lossReasons)
      .map(([reason, cnt]) => `<div class="stat-row"><span>⚠ ${reason}</span><span>${cnt} mağlubiyet</span></div>`)
      .join("");

    ins.timeAndLoss.innerHTML = tcHtml + lossHtml;

    // Recent Games with 1-click Game Review!
    ins.recentGames.innerHTML = "";
    for (const g of stats.recentGames) {
      const row = document.createElement("div");
      row.className = "stat-row";
      const resColor = g.outcome === "win" ? "#22c55e" : (g.outcome === "loss" ? "#ef4444" : "#a1a09d");
      const resText = g.outcome === "win" ? "Galibiyet" : (g.outcome === "loss" ? "Mağlubiyet" : "Beraberlik");
      row.innerHTML = `
        <div>
          <strong style="color:${resColor};">${resText}</strong> • vs ${g.oppName} (${g.oppRating})
          <span style="color:#a1a09d; font-size:12px; margin-left:6px;">${g.opening}</span>
        </div>
      `;
      const revBtn = document.createElement("button");
      revBtn.className = "btn btn-primary btn-sm";
      revBtn.textContent = "★ İncele";
      revBtn.addEventListener("click", () => {
        const c = new Chess();
        c.loadPgn(g.pgn);
        runFullGameReview(c, {
          white: g.white,
          black: g.black,
          whiteElo: g.myColor === "w" ? String(g.myRating) : String(g.oppRating),
          blackElo: g.myColor === "b" ? String(g.myRating) : String(g.oppRating),
          flipped: g.myColor === "b"
        });
      });
      row.appendChild(revBtn);
      ins.recentGames.appendChild(row);
    }

    ins.status.textContent = `${user} için son ${stats.total} maç başarıyla analiz edildi.`;
  } catch (err) {
    ins.status.textContent = `Hata: ${err.message || err}`;
  } finally {
    ins.fetchBtn.disabled = false;
  }
}

ins.fetchBtn.addEventListener("click", fetchUserInsights);
ins.username.addEventListener("keydown", (e) => {
  if (e.key === "Enter") fetchUserInsights();
});

// ==================== GLOBAL KEYBOARD & AUTO-IMPORT ====================
window.addEventListener("keydown", (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const revActive = document.getElementById("tab-review").classList.contains("active");
  if (!revActive) return;

  if (e.key === "ArrowLeft") {
    e.preventDefault();
    stopRevAutoPlay();
    goToRevIdx(revIdx - 1, true);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    stopRevAutoPlay();
    goToRevIdx(revIdx + 1, true);
  } else if (e.key === "Home") {
    e.preventDefault();
    stopRevAutoPlay();
    goToRevIdx(0, true);
  } else if (e.key === "End") {
    e.preventDefault();
    stopRevAutoPlay();
    goToRevIdx(revData.length - 1, true);
  } else if (e.key === " ") {
    e.preventDefault();
    rev.playBtn.click();
  } else if (e.key === "f" || e.key === "F") {
    e.preventDefault();
    rev.flipBtn.click();
  }
});

// Auto-import from live Lichess or Chess.com tab when opened via "?autoReview=1"
if (window.location.search.includes("autoReview=1") && chrome.storage && chrome.storage.local) {
  chrome.storage.local.get(["pendingReviewGame"], async (stored) => {
    const info = stored && stored.pendingReviewGame;
    if (!info) return;
    chrome.storage.local.remove("pendingReviewGame");

    const loadPgnMovesFallback = () => {
      if (!info.pgnMoves) return false;
      try {
        const c = new Chess();
        c.loadPgn(info.pgnMoves);
        runFullGameReview(c, {
          white: info.white || "Beyaz",
          black: info.black || "Siyah",
          flipped: Boolean(info.flipped)
        });
        return true;
      } catch (_) {
        return false;
      }
    };

    if (info.url && parseChessComGameUrl(info.url)) {
      rev.input.value = info.url;
      handleRevImportInput(info.url);
    } else if (info.url && parseLichessGameUrl(info.url)) {
      const lichessId = parseLichessGameUrl(info.url);
      rev.input.value = info.url;
      try {
        rev.statusBox.textContent = "Lichess oyunu alınıyor...";
        const res = await fetch(`https://lichess.org/game/export/${lichessId}?clocks=0&evals=0`, {
          headers: { Accept: "application/x-chess-pgn" }
        });
        if (res.ok) {
          const pgn = await res.text();
          const chess = new Chess();
          chess.loadPgn(pgn);
          const h = chess.header();
          await runFullGameReview(chess, {
            white: h.White || info.white || "Beyaz",
            black: h.Black || info.black || "Siyah",
            whiteElo: h.WhiteElo || "",
            blackElo: h.BlackElo || "",
            flipped: Boolean(info.flipped || /\/black(?:[?#]|$)/i.test(info.url))
          });
          return;
        }
      } catch (_) {
        // Fall through to DOM PGN fallback
      }
      if (!loadPgnMovesFallback()) {
        handleRevImportInput(info.url);
      }
    } else if (!loadPgnMovesFallback() && info.url) {
      rev.input.value = info.url;
      handleRevImportInput(info.url);
    }
  });
}
