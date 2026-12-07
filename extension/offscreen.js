(function () {
  "use strict";

  const {
    parseStockfishInfoLine,
    selectBestMediumBad,
    isKingInCheck,
    flipFenTurn
  } = globalThis.ChessBoardArrowsLogic;

  const MULTI_PV = 25;
  let worker = null;
  let engineReady = false;
  let readyPromise = null;
  let lastEloLimit = -1;

  let currentJob = null;
  let pendingJob = null;

  function clearJobTimers(job) {
    if (!job) return;
    if (job.timeoutId) {
      clearTimeout(job.timeoutId);
      job.timeoutId = null;
    }
    if (job.hardTimeoutId) {
      clearTimeout(job.hardTimeoutId);
      job.hardTimeoutId = null;
    }
  }

  function resetWorker() {
    if (worker) {
      try {
        worker.terminate();
      } catch (_) {}
    }
    worker = null;
    engineReady = false;
    readyPromise = null;
    lastEloLimit = -1;
  }

  function initWorker() {
    if (readyPromise) return readyPromise;

    readyPromise = new Promise((resolve, reject) => {
      let settled = false;
      const initTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resetWorker();
        reject(new Error("Stockfish initialization timeout"));
      }, 8000);

      try {
        worker = new Worker(chrome.runtime.getURL("engine/stockfish-19-lite-single.js"));
      } catch (err) {
        clearTimeout(initTimer);
        settled = true;
        resetWorker();
        reject(err);
        return;
      }

      let uciOk = false;

      worker.onmessage = (event) => {
        const line = typeof event.data === "string" ? event.data.trim() : "";
        if (!line) return;

        if (!uciOk) {
          if (line === "uciok") {
            uciOk = true;
            worker.postMessage(`setoption name MultiPV value ${MULTI_PV}`);
            worker.postMessage("isready");
          }
          return;
        }

        if (!engineReady) {
          if (line === "readyok") {
            clearTimeout(initTimer);
            settled = true;
            engineReady = true;
            resolve();
          }
          return;
        }

        handleEngineLine(line);
      };

      worker.onerror = (err) => {
        const msg = err && err.message ? err.message : "Stockfish worker error";
        clearTimeout(initTimer);
        if (!engineReady) {
          settled = true;
          resetWorker();
          reject(new Error(msg));
        } else {
          resetWorker();
          if (currentJob) {
            const job = currentJob;
            currentJob = null;
            clearJobTimers(job);
            job.resolve({ ok: false, requestId: job.requestId, error: msg });
          }
          startPendingJob();
        }
      };

      worker.postMessage("uci");
    });

    return readyPromise;
  }

  function applyEloOption(eloLimit) {
    const clamped = Number(eloLimit) > 0 ? Math.max(1320, Math.min(3190, Number(eloLimit))) : 0;
    if (clamped === lastEloLimit) return;
    lastEloLimit = clamped;

    if (clamped > 0) {
      worker.postMessage("setoption name UCI_LimitStrength value true");
      worker.postMessage(`setoption name UCI_Elo value ${clamped}`);
    } else {
      worker.postMessage("setoption name UCI_LimitStrength value false");
    }
  }

  function computeWhiteEvalCp(topMove, fen) {
    if (!topMove || typeof fen !== "string") return 0;
    const turn = fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
    let sideCp = 0;
    if (topMove.mateIn !== null && topMove.mateIn !== undefined) {
      sideCp = topMove.mateIn > 0 ? 10000 : -10000;
    } else if (Number.isFinite(topMove.scoreCp)) {
      sideCp = topMove.scoreCp;
    }
    return turn === "w" ? sideCp : -sideCp;
  }

  function handleEngineLine(line) {
    if (!currentJob) return;

    if (currentJob.phase === "threat") {
      if (line.startsWith("bestmove ")) {
        const job = currentJob;
        currentJob = null;
        clearJobTimers(job);

        const match = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
        const threatUci = match ? match[1] : null;
        if (worker) {
          worker.postMessage(`setoption name MultiPV value ${MULTI_PV}`);
        }

        if (job.cancelled) {
          job.resolve({ ok: false, cancelled: true, requestId: job.requestId });
        } else {
          job.mainResult.threat = threatUci;
          job.resolve(job.mainResult);
        }
        startPendingJob();
      }
      return;
    }

    if (line.startsWith("info ")) {
      const parsed = parseStockfishInfoLine(line);
      if (!parsed) return;

      if (parsed.depth > currentJob.maxDepth) {
        currentJob.maxDepth = parsed.depth;
      }
      let depthMap = currentJob.byDepth.get(parsed.depth);
      if (!depthMap) {
        depthMap = new Map();
        currentJob.byDepth.set(parsed.depth, depthMap);
      }
      const existing = depthMap.get(parsed.multipv);
      if (!existing || !parsed.isBound) {
        depthMap.set(parsed.multipv, parsed);
      }
      return;
    }

    if (line.startsWith("bestmove ")) {
      const job = currentJob;
      clearJobTimers(job);

      if (job.cancelled) {
        currentJob = null;
        job.resolve({ ok: false, cancelled: true, requestId: job.requestId });
        startPendingJob();
        return;
      }

      const bestmoveMatch = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
      const fallbackBestUci = bestmoveMatch ? bestmoveMatch[1] : null;

      const candidates = pickBestDepthCandidates(job);
      const selection = selectBestMediumBad(candidates, job.fen, job.positionCounts);
      const topMove = selection.brilliant || selection.best;
      const isMate = Boolean(topMove && topMove.mateIn !== null && topMove.mateIn > 0);
      const whiteEvalCp = computeWhiteEvalCp(topMove, job.fen);

      const mainResult = {
        ok: true,
        requestId: job.requestId,
        brilliant: selection.brilliant ? selection.brilliant.uci : null,
        best: selection.best ? selection.best.uci : (!selection.brilliant ? fallbackBestUci : null),
        medium: selection.medium ? selection.medium.uci : null,
        bad: selection.bad ? selection.bad.uci : null,
        reply: topMove && topMove.replyUci ? topMove.replyUci : null,
        pvMoves: topMove && Array.isArray(topMove.pvMoves)
          ? topMove.pvMoves
          : (fallbackBestUci ? [fallbackBestUci] : []),
        mateIn: topMove && topMove.mateIn !== undefined ? topMove.mateIn : null,
        threat: null,
        isMate,
        whiteEvalCp
      };

      // Optional fast threat phase (flip turn if neither king is in check)
      if (job.wantThreat) {
        const flippedFen = flipFenTurn(job.fen);
        if (
          flippedFen &&
          !isKingInCheck(job.fen, "w") &&
          !isKingInCheck(job.fen, "b")
        ) {
          job.phase = "threat";
          job.mainResult = mainResult;
          job.timeoutId = setTimeout(() => {
            if (currentJob === job && worker) {
              worker.postMessage("stop");
            }
          }, 900);
          job.hardTimeoutId = setTimeout(() => {
            if (currentJob === job) {
              clearJobTimers(job);
              currentJob = null;
              resetWorker();
              job.resolve(
                job.cancelled
                  ? { ok: false, cancelled: true, requestId: job.requestId }
                  : job.mainResult
              );
              startPendingJob();
            }
          }, 1600);
          worker.postMessage("setoption name MultiPV value 1");
          worker.postMessage(`position fen ${flippedFen}`);
          worker.postMessage("go movetime 110");
          return;
        }
      }

      currentJob = null;
      job.resolve(mainResult);
      startPendingJob();
    }
  }

  function pickBestDepthCandidates(job) {
    const depths = Array.from(job.byDepth.keys()).sort((a, b) => b - a);
    for (const d of depths) {
      const entries = Array.from(job.byDepth.get(d).values());
      if (entries.length >= 2 || d === depths[depths.length - 1]) {
        return entries;
      }
    }
    return [];
  }

  function startPendingJob() {
    if (!pendingJob || currentJob) return;
    const job = pendingJob;
    pendingJob = null;
    if (worker && engineReady) {
      runJob(job);
      return;
    }
    initWorker()
      .then(() => {
        if (currentJob) {
          if (!pendingJob) pendingJob = job;
          else job.resolve({ ok: false, cancelled: true, requestId: job.requestId });
          return;
        }
        runJob(job);
      })
      .catch((err) => {
        job.resolve({
          ok: false,
          requestId: job.requestId,
          error: err && err.message ? err.message : String(err)
        });
        startPendingJob();
      });
  }

  function runJob(job) {
    const turn = typeof job.fen === "string" && job.fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
    const other = turn === "w" ? "b" : "w";
    if (isKingInCheck(job.fen, other)) {
      currentJob = null;
      job.resolve({
        ok: false,
        requestId: job.requestId,
        error: "Illegal transient FEN (opponent king in check)"
      });
      startPendingJob();
      return;
    }

    currentJob = job;
    const movetime = Math.max(150, Math.min(3000, Number(job.movetimeMs) || 450));

    applyEloOption(job.eloLimit);
    worker.postMessage(`setoption name MultiPV value ${MULTI_PV}`);

    job.timeoutId = setTimeout(() => {
      if (currentJob === job && worker) {
        worker.postMessage("stop");
      }
    }, movetime + 1500);

    job.hardTimeoutId = setTimeout(() => {
      if (currentJob === job) {
        clearJobTimers(job);
        currentJob = null;
        resetWorker();
        job.resolve({
          ok: false,
          requestId: job.requestId,
          error: "Engine watchdog timeout"
        });
        startPendingJob();
      }
    }, movetime + 3200);

    worker.postMessage(`position fen ${job.fen}`);
    worker.postMessage(`go movetime ${movetime}`);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== "OFFSCREEN_ANALYZE") {
      return false;
    }

    (async () => {
      try {
        await initWorker();

        const job = {
          phase: "main",
          fen: message.fen,
          movetimeMs: message.movetimeMs,
          eloLimit: message.eloLimit || 0,
          wantThreat: Boolean(message.wantThreat),
          positionCounts: message.positionCounts || null,
          requestId: message.requestId,
          byDepth: new Map(),
          maxDepth: 0,
          cancelled: false,
          timeoutId: null,
          hardTimeoutId: null,
          mainResult: null,
          resolve: sendResponse
        };

        if (currentJob) {
          const oldJob = currentJob;
          oldJob.cancelled = true;
          if (oldJob.hardTimeoutId) clearTimeout(oldJob.hardTimeoutId);
          oldJob.hardTimeoutId = setTimeout(() => {
            if (currentJob === oldJob) {
              clearJobTimers(oldJob);
              currentJob = null;
              resetWorker();
              oldJob.resolve({
                ok: false,
                cancelled: true,
                requestId: oldJob.requestId
              });
              startPendingJob();
            }
          }, 700);
          if (pendingJob) {
            pendingJob.resolve({
              ok: false,
              cancelled: true,
              requestId: pendingJob.requestId
            });
          }
          pendingJob = job;
          try {
            worker.postMessage("stop");
          } catch (_) {}
        } else {
          runJob(job);
        }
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
})();
