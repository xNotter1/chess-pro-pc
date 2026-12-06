import { Chess } from "./vendor/chess.mjs";

const {
  evalToWhitePercent,
  squareNameToSvgCenter,
  parseUciMove,
  parseStockfishInfoLine,
  isSacrificeMove
} = globalThis.ChessBoardArrowsLogic;

const {
  decodeChessComTcn,
  parseChessComGameUrl,
  parseLichessGameUrl,
  classifyReviewedMove,
  computeAccuracy,
  formatEvalText,
  buildTurkishExplanation
} = globalThis.ChessReviewLogic;

const SVG_NS = "http://www.w3.org/2000/svg";
const PIECE_GLYPHS = {
  P: "♙", N: "♘", B: "♗", R: "♖", Q: "♕", K: "♔",
  p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚"
};

const els = {
  gameInput: document.getElementById("gameInput"),
  analyzeBtn: document.getElementById("analyzeBtn"),
  flipBtn: document.getElementById("flipBtn"),
  statusText: document.getElementById("statusText"),
  progressWrap: document.getElementById("progressWrap"),
  progressFill: document.getElementById("progressFill"),
  evalWhite: document.getElementById("evalWhite"),
  evalLabel: document.getElementById("evalLabel"),
  boardGrid: document.getElementById("boardGrid"),
  boardOverlay: document.getElementById("boardOverlay"),
  firstBtn: document.getElementById("firstBtn"),
  prevBtn: document.getElementById("prevBtn"),
  nextBtn: document.getElementById("nextBtn"),
  lastBtn: document.getElementById("lastBtn"),
  whiteName: document.getElementById("whiteName"),
  blackName: document.getElementById("blackName"),
  whiteAcc: document.getElementById("whiteAcc"),
  blackAcc: document.getElementById("blackAcc"),
  coachTitle: document.getElementById("coachTitle"),
  coachReason: document.getElementById("coachReason"),
  coachAlt: document.getElementById("coachAlt"),
  evalGraph: document.getElementById("evalGraph"),
  summaryGrid: document.getElementById("summaryGrid"),
  moveList: document.getElementById("moveList"),
  recentGamesCard: document.getElementById("recentGamesCard"),
  recentGamesList: document.getElementById("recentGamesList")
};

let isFlipped = false;
let currentIndex = 0; // 0 = start position, 1..N = after ply i
let reviewData = []; // index 0 = start pos, 1..N = reviewed plies
let engineWorker = null;
let engineReady = false;

function setStatus(msg, pct = null) {
  els.statusText.textContent = msg;
  if (pct === null) {
    els.progressWrap.style.display = "none";
  } else {
    els.progressWrap.style.display = "block";
    els.progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }
}

function ensureEngine() {
  if (engineReady && engineWorker) return Promise.resolve();
  return new Promise((resolve, reject) => {
    engineWorker = new Worker(chrome.runtime.getURL("engine/stockfish-19-lite-single.js"));
    let uciOk = false;
    engineWorker.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data.trim() : "";
      if (!uciOk && line === "uciok") {
        uciOk = true;
        engineWorker.postMessage("setoption name MultiPV value 1");
        engineWorker.postMessage("isready");
      } else if (uciOk && !engineReady && line === "readyok") {
        engineReady = true;
        resolve();
      }
    };
    engineWorker.onerror = (err) => reject(err);
    engineWorker.postMessage("uci");
  });
}

function analyzeFenOnce(fen, movetimeMs = 140) {
  return new Promise((resolve) => {
    let bestInfo = null;
    const onMsg = (e) => {
      const line = typeof e.data === "string" ? e.data.trim() : "";
      if (line.startsWith("info ")) {
        const parsed = parseStockfishInfoLine(line);
        if (parsed && (!bestInfo || parsed.depth >= bestInfo.depth)) {
          bestInfo = parsed;
        }
      } else if (line.startsWith("bestmove ")) {
        engineWorker.removeEventListener("message", onMsg);
        const bm = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
        const bestUci = (bestInfo && bestInfo.uci) || (bm ? bm[1] : null);
        const turn = fen.split(" ")[1] === "b" ? "b" : "w";
        let sideCp = 0;
        let mateSide = null;
        if (bestInfo && bestInfo.mateIn !== null) {
          mateSide = bestInfo.mateIn;
          sideCp = bestInfo.mateIn > 0 ? 10000 : -10000;
        } else if (bestInfo && Number.isFinite(bestInfo.scoreCp)) {
          sideCp = bestInfo.scoreCp;
        }
        const whiteEvalCp = turn === "w" ? sideCp : -sideCp;
        const mateWhite = mateSide !== null ? (turn === "w" ? mateSide : -mateSide) : null;
        resolve({ bestUci, sideCp, mateSide, whiteEvalCp, mateWhite });
      }
    };
    engineWorker.addEventListener("message", onMsg);
    engineWorker.postMessage(`position fen ${fen}`);
    engineWorker.postMessage(`go movetime ${movetimeMs}`);
  });
}

async function loadGameFromInput(rawInput) {
  const input = rawInput.trim();
  if (!input) throw new Error("Lütfen bir Chess.com linki, PGN veya kullanıcı adı gir.");

  // 1. Chess.com direct game/analysis link
  const parsedUrl = parseChessComGameUrl(input);
  if (parsedUrl) {
    setStatus(`Chess.com oyunu indiriliyor (${parsedUrl.type}/${parsedUrl.id})...`);
    const url = `https://www.chess.com/callback/${parsedUrl.type}/game/${parsedUrl.id}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Oyun indirilemedi (HTTP ${res.status}). PGN yapıştırarak da analiz edebilirsin.`);
    const data = await res.json();
    const g = data.game || data;
    const headers = g.pgnHeaders || {};
    const white = headers.White || (data.players && data.players.bottom && data.players.bottom.username) || "Beyaz";
    const black = headers.Black || (data.players && data.players.top && data.players.top.username) || "Siyah";

    const chess = new Chess();
    if (g.moveList) {
      const uciMoves = decodeChessComTcn(g.moveList);
      for (const m of uciMoves) {
        chess.move(m);
      }
      return { chess, white, black };
    }
    throw new Error("Oyunun hamle listesi alınamadı; PGN yapıştırarak deneyebilirsin.");
  }

  // 1.5 Lichess direct game link
  const lichessId = parseLichessGameUrl(input);
  if (lichessId) {
    setStatus(`Lichess oyunu indiriliyor (${lichessId})...`);
    const res = await fetch(`https://lichess.org/game/export/${lichessId}?clocks=0&evals=0`, {
      headers: { Accept: "application/x-chess-pgn" }
    });
    if (!res.ok) throw new Error(`Lichess oyunu alınamadı (HTTP ${res.status}).`);
    const pgn = await res.text();
    const chess = new Chess();
    chess.loadPgn(pgn);
    const headers = chess.header();
    return {
      chess,
      white: headers.White || "Beyaz",
      black: headers.Black || "Siyah"
    };
  }

  // 2. Raw PGN text
  if (input.includes("1.") || input.includes("[Event ")) {
    const chess = new Chess();
    chess.loadPgn(input);
    const headers = chess.header();
    return {
      chess,
      white: headers.White || "Beyaz",
      black: headers.Black || "Siyah"
    };
  }

  // 3. Chess.com username -> list recent games
  if (/^[a-zA-Z0-9_-]{3,25}$/.test(input)) {
    setStatus(`${input} kullanıcısının son oyunları getiriliyor...`);
    const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(input.toLowerCase())}/games/archives`);
    if (!archRes.ok) throw new Error(`Kullanıcı bulunamadı: ${input}`);
    const archData = await archRes.json();
    const archives = archData.archives || [];
    if (archives.length === 0) throw new Error("Bu kullanıcının kayıtlı oyunu bulunamadı.");

    const latestRes = await fetch(archives[archives.length - 1]);
    const latestData = await latestRes.json();
    const games = (latestData.games || []).slice(-10).reverse();
    if (games.length === 0) throw new Error("Son ayda oyun bulunamadı.");

    showRecentGames(games);
    return null;
  }

  throw new Error("Geçersiz giriş. Chess.com linki, PGN veya kullanıcı adı gir.");
}

function showRecentGames(games) {
  els.recentGamesList.innerHTML = "";
  els.recentGamesCard.style.display = "block";
  els.recentGamesList.style.display = "flex";
  for (const g of games) {
    const btn = document.createElement("button");
    btn.className = "recent-game-btn";
    const w = g.white ? g.white.username : "Beyaz";
    const b = g.black ? g.black.username : "Siyah";
    btn.textContent = `${w} vs ${b} (${g.time_class || "oyun"})`;
    btn.onclick = () => {
      if (g.pgn) {
        els.recentGamesCard.style.display = "none";
        runReviewFromPgn(g.pgn, w, b);
      }
    };
    els.recentGamesList.appendChild(btn);
  }
  setStatus("Yukarıdaki listeden analiz etmek istediğin oyunu seç.");
}

async function runReviewFromPgn(pgn, white, black) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  await analyzeLoadedGame(chess, white, black);
}

async function analyzeLoadedGame(loadedChess, white, black) {
  els.analyzeBtn.disabled = true;
  els.whiteName.textContent = white;
  els.blackName.textContent = black;
  els.recentGamesCard.style.display = "none";

  try {
    await ensureEngine();
    const verboseMoves = loadedChess.history({ verbose: true });
    if (verboseMoves.length === 0) {
      throw new Error("Oyunda analiz edilecek hamle yok.");
    }

    const replay = new Chess();
    const positions = [{ fen: replay.fen(), move: null }];
    for (const mv of verboseMoves) {
      replay.move(mv);
      positions.push({ fen: replay.fen(), move: mv });
    }

    const evals = [];
    for (let i = 0; i < positions.length; i++) {
      setStatus(`Stockfish analiz ediyor: ${i} / ${positions.length - 1} hamle`, (i / positions.length) * 100);
      const res = await analyzeFenOnce(positions[i].fen, 130);
      evals.push(res);
    }

    reviewData = [
      {
        fen: positions[0].fen,
        move: null,
        whiteEvalCp: evals[0].whiteEvalCp,
        mateWhite: evals[0].mateWhite,
        classification: null,
        bestUci: evals[0].bestUci,
        bestSan: null,
        explanation: {
          title: "Başlangıç Konumu",
          reason: "Hamleleri incelemek için sağ/sol ok tuşlarını veya hamle listesini kullan.",
          alternative: ""
        }
      }
    ];

    const whiteLosses = [];
    const blackLosses = [];

    for (let i = 1; i < positions.length; i++) {
      const beforeFen = positions[i - 1].fen;
      const mv = positions[i].move;
      const beforeEval = evals[i - 1];
      const afterEval = evals[i];
      const moverColor = mv.color; // 'w' or 'b'

      const evalBeforeSideCp = moverColor === "w" ? beforeEval.whiteEvalCp : -beforeEval.whiteEvalCp;
      const evalAfterSideCp = moverColor === "w" ? afterEval.whiteEvalCp : -afterEval.whiteEvalCp;
      const mateBefore = beforeEval.mateWhite !== null
        ? (moverColor === "w" ? beforeEval.mateWhite : -beforeEval.mateWhite)
        : null;
      const mateAfter = afterEval.mateWhite !== null
        ? (moverColor === "w" ? afterEval.mateWhite : -afterEval.mateWhite)
        : null;

      const playedUci = mv.from + mv.to + (mv.promotion || "");
      const bestUci = beforeEval.bestUci;
      const isSac = isSacrificeMove(beforeFen, playedUci, null);

      const classification = classifyReviewedMove({
        evalBeforeSideCp,
        evalAfterSideCp,
        mateBefore,
        mateAfter,
        playedUci,
        bestUci,
        isSacrifice: isSac
      });

      if (moverColor === "w") whiteLosses.push(classification.cpLoss);
      else blackLosses.push(classification.cpLoss);

      let bestSan = null;
      let bestCaptures = false;
      let bestChecks = false;
      if (bestUci) {
        const parsedBest = parseUciMove(bestUci);
        if (parsedBest) {
          const temp = new Chess(beforeFen);
          try {
            const bm = temp.move({
              from: parsedBest.from,
              to: parsedBest.to,
              promotion: parsedBest.promotion || "q"
            });
            if (bm) {
              bestSan = bm.san;
              bestCaptures = Boolean(bm.captured);
              bestChecks = bm.san.includes("+") || bm.san.includes("#");
            }
          } catch (_) {}
        }
      }

      const explanation = buildTurkishExplanation({
        classification,
        playedSan: mv.san,
        bestSan,
        cpLoss: classification.cpLoss,
        mateBefore,
        mateAfter,
        bestCaptures,
        bestChecks
      });

      reviewData.push({
        fen: positions[i].fen,
        move: mv,
        playedUci,
        bestUci,
        bestSan,
        whiteEvalCp: afterEval.whiteEvalCp,
        mateWhite: afterEval.mateWhite,
        classification,
        explanation
      });
    }

    els.whiteAcc.textContent = `${computeAccuracy(whiteLosses)}%`;
    els.blackAcc.textContent = `${computeAccuracy(blackLosses)}%`;

    renderSummary();
    renderMoveList();
    renderEvalGraph();
    goToIndex(1);
    setStatus(`Analiz tamamlandı (${verboseMoves.length} hamle).`, null);
  } catch (err) {
    setStatus(`Hata: ${err.message || err}`, null);
  } finally {
    els.analyzeBtn.disabled = false;
  }
}

function renderSummary() {
  const counts = {
    brilliant: { label: "Parlak !!", color: "#06b6d4", w: 0, b: 0 },
    best: { label: "En İyi ★", color: "#22c55e", w: 0, b: 0 },
    good: { label: "İyi ✓", color: "#84cc16", w: 0, b: 0 },
    inaccuracy: { label: "Hafif ?!", color: "#eab308", w: 0, b: 0 },
    mistake: { label: "Hata ?", color: "#f97316", w: 0, b: 0 },
    blunder: { label: "Büyük ??", color: "#ef4444", w: 0, b: 0 }
  };

  for (let i = 1; i < reviewData.length; i++) {
    const item = reviewData[i];
    if (!item.classification) continue;
    const c = counts[item.classification.key];
    if (c) c[item.move.color]++;
  }

  els.summaryGrid.innerHTML = "";
  for (const c of Object.values(counts)) {
    const div = document.createElement("div");
    div.className = "sum-item";
    div.innerHTML = `<span style="color:${c.color}; font-weight:700;">${c.label}</span><span>${c.w} / ${c.b}</span>`;
    els.summaryGrid.appendChild(div);
  }
}

function renderMoveList() {
  els.moveList.innerHTML = "";
  for (let i = 1; i < reviewData.length; i += 2) {
    const moveNum = Math.ceil(i / 2);
    const numEl = document.createElement("div");
    numEl.className = "move-num";
    numEl.textContent = `${moveNum}.`;
    els.moveList.appendChild(numEl);

    for (const idx of [i, i + 1]) {
      const cell = document.createElement("div");
      cell.className = "move-cell";
      if (idx < reviewData.length) {
        const item = reviewData[idx];
        cell.dataset.idx = String(idx);
        cell.innerHTML = `<span>${item.move.san}</span><span style="color:${item.classification.color}; font-weight:800;">${item.classification.symbol}</span>`;
        cell.onclick = () => goToIndex(idx);
      }
      els.moveList.appendChild(cell);
    }
  }
}

function renderEvalGraph() {
  const svg = els.evalGraph;
  svg.innerHTML = "";
  if (reviewData.length < 2) return;

  const midLine = document.createElementNS(SVG_NS, "line");
  midLine.setAttribute("x1", "0");
  midLine.setAttribute("y1", "40");
  midLine.setAttribute("x2", "400");
  midLine.setAttribute("y2", "40");
  midLine.setAttribute("stroke", "#3f3d39");
  midLine.setAttribute("stroke-width", "1");
  svg.appendChild(midLine);

  const pts = reviewData.map((item, idx) => {
    const x = (idx / (reviewData.length - 1)) * 400;
    const pct = evalToWhitePercent(item.whiteEvalCp);
    const y = 80 - (pct / 100) * 80;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const poly = document.createElementNS(SVG_NS, "polyline");
  poly.setAttribute("fill", "none");
  poly.setAttribute("stroke", "#f4f4f5");
  poly.setAttribute("stroke-width", "2");
  poly.setAttribute("points", pts.join(" "));
  svg.appendChild(poly);

  svg.onclick = (e) => {
    const rect = svg.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const idx = Math.round(ratio * (reviewData.length - 1));
    goToIndex(Math.max(0, Math.min(reviewData.length - 1, idx)));
  };
}

function drawSvgArrow(fromSq, toSq, color, opacity = 0.9, width = 16) {
  const start = squareNameToSvgCenter(fromSq, isFlipped);
  const end = squareNameToSvgCenter(toSq, isFlipped);
  if (!start || !end) return null;

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;

  const ux = dx / len;
  const uy = dy / len;
  const sx = start.x + ux * 18;
  const sy = start.y + uy * 18;
  const tipX = end.x - ux * 10;
  const tipY = end.y - uy * 10;
  const headLen = width * 2.1;
  const headW = width * 1.85;
  const shaftX = tipX - ux * headLen;
  const shaftY = tipY - uy * headLen;
  const px = -uy;
  const py = ux;

  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("opacity", String(opacity));

  const line = document.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", sx.toFixed(1));
  line.setAttribute("y1", sy.toFixed(1));
  line.setAttribute("x2", shaftX.toFixed(1));
  line.setAttribute("y2", shaftY.toFixed(1));
  line.setAttribute("stroke", color);
  line.setAttribute("stroke-width", String(width));
  line.setAttribute("stroke-linecap", "round");

  const head = document.createElementNS(SVG_NS, "polygon");
  head.setAttribute(
    "points",
    `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(shaftX + px * headW / 2).toFixed(1)},${(shaftY + py * headW / 2).toFixed(1)} ${(shaftX - px * headW / 2).toFixed(1)},${(shaftY - py * headW / 2).toFixed(1)}`
  );
  head.setAttribute("fill", color);

  g.appendChild(line);
  g.appendChild(head);
  return g;
}

function drawBadge(sqName, bgColor, symbol) {
  const c = squareNameToSvgCenter(sqName, isFlipped);
  if (!c) return null;
  const g = document.createElementNS(SVG_NS, "g");
  const bx = c.x + 28;
  const by = c.y - 28;

  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(bx));
  circle.setAttribute("cy", String(by));
  circle.setAttribute("r", "16");
  circle.setAttribute("fill", bgColor);
  circle.setAttribute("stroke", "#ffffff");
  circle.setAttribute("stroke-width", "2.5");

  const text = document.createElementNS(SVG_NS, "text");
  text.setAttribute("x", String(bx));
  text.setAttribute("y", String(by + 5));
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("fill", "#ffffff");
  text.setAttribute("font-size", "16");
  text.setAttribute("font-weight", "800");
  text.textContent = symbol;

  g.appendChild(circle);
  g.appendChild(text);
  return g;
}

function renderBoard(item) {
  const chess = new Chess(item.fen);
  const board = chess.board();
  els.boardGrid.innerHTML = "";

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const boardRow = isFlipped ? 7 - r : r;
      const boardCol = isFlipped ? 7 - c : c;
      const fileChar = String.fromCharCode(97 + boardCol);
      const rankNum = 8 - boardRow;
      const sqName = fileChar + rankNum;

      const sqEl = document.createElement("div");
      const isLight = (boardRow + boardCol) % 2 === 0;
      sqEl.className = `sq ${isLight ? "light" : "dark"}`;

      if (item.move && item.move.from === sqName) sqEl.classList.add("hl-from");
      if (item.move && item.move.to === sqName) sqEl.classList.add("hl-to");

      const piece = board[boardRow][boardCol];
      if (piece) {
        const key = piece.color === "w" ? piece.type.toUpperCase() : piece.type;
        const span = document.createElement("span");
        span.className = `piece-glyph ${piece.color === "w" ? "white" : "black"}`;
        span.textContent = PIECE_GLYPHS[key] || "";
        sqEl.appendChild(span);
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

      els.boardGrid.appendChild(sqEl);
    }
  }

  // Draw overlay arrows & badge
  els.boardOverlay.innerHTML = "";
  if (item.move && item.classification) {
    const badge = drawBadge(item.move.to, item.classification.color, item.classification.symbol);
    if (badge) els.boardOverlay.appendChild(badge);

    // If not best/brilliant, draw green arrow for the best alternative move
    if (
      item.bestUci &&
      item.bestUci !== item.playedUci &&
      !["best", "brilliant"].includes(item.classification.key)
    ) {
      const parsedBest = parseUciMove(item.bestUci);
      if (parsedBest) {
        const arrow = drawSvgArrow(parsedBest.from, parsedBest.to, "#22c55e", 0.9, 17);
        if (arrow) els.boardOverlay.appendChild(arrow);
      }
    }
  }

  // Eval bar
  const whitePct = evalToWhitePercent(item.whiteEvalCp);
  if (isFlipped) {
    els.evalWhite.style.top = "0";
    els.evalWhite.style.bottom = "auto";
  } else {
    els.evalWhite.style.top = "auto";
    els.evalWhite.style.bottom = "0";
  }
  els.evalWhite.style.height = `${whitePct}%`;
  els.evalLabel.textContent = formatEvalText(item.whiteEvalCp, item.mateWhite);
  els.evalLabel.style.color = whitePct > 55 ? "#18181b" : "#f4f4f5";
  els.evalLabel.style.top = whitePct > 55 ? (isFlipped ? "2px" : "auto") : (isFlipped ? "auto" : "2px");
  els.evalLabel.style.bottom = whitePct > 55 ? (isFlipped ? "auto" : "2px") : (isFlipped ? "2px" : "auto");
}

function goToIndex(idx) {
  if (reviewData.length === 0) return;
  currentIndex = Math.max(0, Math.min(reviewData.length - 1, idx));
  const item = reviewData[currentIndex];
  renderBoard(item);

  // Update coach card
  if (item.classification) {
    els.coachTitle.innerHTML = `<span class="badge-pill" style="background:${item.classification.color}">${item.classification.symbol}</span> ${item.explanation.title}`;
  } else {
    els.coachTitle.textContent = item.explanation.title;
  }
  els.coachReason.textContent = item.explanation.reason;
  if (item.explanation.alternative) {
    els.coachAlt.style.display = "block";
    els.coachAlt.textContent = item.explanation.alternative;
  } else {
    els.coachAlt.style.display = "none";
  }

  // Highlight active move in list
  const cells = els.moveList.querySelectorAll(".move-cell");
  for (const c of cells) {
    c.classList.toggle("active", Number(c.dataset.idx) === currentIndex);
  }
}

els.analyzeBtn.addEventListener("click", async () => {
  try {
    const loaded = await loadGameFromInput(els.gameInput.value);
    if (loaded) {
      await analyzeLoadedGame(loaded.chess, loaded.white, loaded.black);
    }
  } catch (err) {
    setStatus(`Hata: ${err.message || err}`, null);
  }
});

els.flipBtn.addEventListener("click", () => {
  isFlipped = !isFlipped;
  if (reviewData.length > 0) renderBoard(reviewData[currentIndex]);
});

els.firstBtn.addEventListener("click", () => goToIndex(0));
els.prevBtn.addEventListener("click", () => goToIndex(currentIndex - 1));
els.nextBtn.addEventListener("click", () => goToIndex(currentIndex + 1));
els.lastBtn.addEventListener("click", () => goToIndex(reviewData.length - 1));

window.addEventListener("keydown", (e) => {
  if (document.activeElement === els.gameInput) return;
  if (e.key === "ArrowLeft") goToIndex(currentIndex - 1);
  else if (e.key === "ArrowRight") goToIndex(currentIndex + 1);
  else if (e.key === "Home") goToIndex(0);
  else if (e.key === "End") goToIndex(reviewData.length - 1);
});

// Render empty starting board on load
renderBoard({
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  move: null,
  whiteEvalCp: 0,
  mateWhite: null,
  classification: null
});
