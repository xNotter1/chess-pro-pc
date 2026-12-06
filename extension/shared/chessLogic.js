(function (root) {
  "use strict";

  const PIECE_CLASS_TO_FEN = {
    wp: "P",
    wn: "N",
    wb: "B",
    wr: "R",
    wq: "Q",
    wk: "K",
    bp: "p",
    bn: "n",
    bb: "b",
    br: "r",
    bq: "q",
    bk: "k"
  };

  const PIECE_VALUES = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 100
  };

  function squareCodeToIndices(squareCode) {
    if (typeof squareCode !== "string" || !/^[1-8]{2}$/.test(squareCode)) {
      return null;
    }
    const file = Number(squareCode[0]); // 1..8 (a..h)
    const rank = Number(squareCode[1]); // 1..8 (1..8)
    return { file, rank };
  }

  function inferCastlingRights(pieces) {
    let hasWK = false;
    let hasWKR = false;
    let hasWQR = false;
    let hasBK = false;
    let hasBKR = false;
    let hasBQR = false;

    for (const item of pieces) {
      if (!item) continue;
      if (item.piece === "wk" && item.square === "51") hasWK = true;
      else if (item.piece === "wr" && item.square === "81") hasWKR = true;
      else if (item.piece === "wr" && item.square === "11") hasWQR = true;
      else if (item.piece === "bk" && item.square === "58") hasBK = true;
      else if (item.piece === "br" && item.square === "88") hasBKR = true;
      else if (item.piece === "br" && item.square === "18") hasBQR = true;
    }

    let rights = "";
    if (hasWK && hasWKR) rights += "K";
    if (hasWK && hasWQR) rights += "Q";
    if (hasBK && hasBKR) rights += "k";
    if (hasBK && hasBQR) rights += "q";
    return rights || "-";
  }

  function updateCastlingState(state, pieces) {
    const next = state
      ? { K: Boolean(state.K), Q: Boolean(state.Q), k: Boolean(state.k), q: Boolean(state.q) }
      : { K: true, Q: true, k: true, q: true };

    let hasWK = false;
    let hasWKR = false;
    let hasWQR = false;
    let hasBK = false;
    let hasBKR = false;
    let hasBQR = false;

    for (const item of pieces) {
      if (!item) continue;
      if (item.piece === "wk" && item.square === "51") hasWK = true;
      else if (item.piece === "wr" && item.square === "81") hasWKR = true;
      else if (item.piece === "wr" && item.square === "11") hasWQR = true;
      else if (item.piece === "bk" && item.square === "58") hasBK = true;
      else if (item.piece === "br" && item.square === "88") hasBKR = true;
      else if (item.piece === "br" && item.square === "18") hasBQR = true;
    }

    if (!hasWK) { next.K = false; next.Q = false; }
    if (!hasWKR) next.K = false;
    if (!hasWQR) next.Q = false;
    if (!hasBK) { next.k = false; next.q = false; }
    if (!hasBKR) next.k = false;
    if (!hasBQR) next.q = false;

    return next;
  }

  function castlingStateToString(state) {
    if (!state) return "-";
    let s = "";
    if (state.K) s += "K";
    if (state.Q) s += "Q";
    if (state.k) s += "k";
    if (state.q) s += "q";
    return s || "-";
  }

  function detectEnPassantSquare(prevPieces, currPieces, currentTurn) {
    if (!Array.isArray(prevPieces) || !Array.isArray(currPieces)) return "-";
    const prevMap = new Map(prevPieces.map((p) => [p.square, p.piece]));
    const currMap = new Map(currPieces.map((p) => [p.square, p.piece]));

    // The side that just moved is opposite of currentTurn
    const movedPawn = currentTurn === "w" ? "bp" : "wp";
    const startRank = currentTurn === "w" ? "7" : "2";
    const destRank = currentTurn === "w" ? "5" : "4";
    const epRank = currentTurn === "w" ? "6" : "3";

    for (let f = 1; f <= 8; f++) {
      const fromSq = `${f}${startRank}`;
      const toSq = `${f}${destRank}`;
      if (
        prevMap.get(fromSq) === movedPawn &&
        !currMap.has(fromSq) &&
        !prevMap.has(toSq) &&
        currMap.get(toSq) === movedPawn
      ) {
        const fileChar = String.fromCharCode(96 + f);
        return `${fileChar}${epRank}`;
      }
    }
    return "-";
  }

  function evalToWhitePercent(evalCp) {
    if (!Number.isFinite(evalCp)) return 50;
    if (evalCp >= 9000) return 100;
    if (evalCp <= -9000) return 0;
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * evalCp)) - 1);
    return Math.max(4, Math.min(96, Math.round(pct * 10) / 10));
  }

  function buildFenFromPieces(pieces, turn = "w", castlingOverride = null, enPassantSquare = "-") {
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    let whiteKings = 0;
    let blackKings = 0;

    for (const item of pieces) {
      if (!item) continue;
      const fenChar = PIECE_CLASS_TO_FEN[item.piece];
      const idx = squareCodeToIndices(item.square);
      if (!fenChar || !idx) continue;
      const row = 8 - idx.rank; // rank 8 -> row 0, rank 1 -> row 7
      const col = idx.file - 1; // file 1 -> col 0, file 8 -> col 7
      grid[row][col] = fenChar;
      if (fenChar === "K") whiteKings++;
      if (fenChar === "k") blackKings++;
    }

    if (whiteKings !== 1 || blackKings !== 1) {
      return null;
    }

    const rows = [];
    for (let r = 0; r < 8; r++) {
      let emptyCount = 0;
      let rowStr = "";
      for (let c = 0; c < 8; c++) {
        const cell = grid[r][c];
        if (!cell) {
          emptyCount++;
        } else {
          if (emptyCount > 0) {
            rowStr += String(emptyCount);
            emptyCount = 0;
          }
          rowStr += cell;
        }
      }
      if (emptyCount > 0) rowStr += String(emptyCount);
      rows.push(rowStr);
    }

    const activeTurn = turn === "b" ? "b" : "w";
    const castling = castlingOverride || inferCastlingRights(pieces);
    const ep = enPassantSquare && /^[a-h][36]$/.test(enPassantSquare) ? enPassantSquare : "-";
    return `${rows.join("/")} ${activeTurn} ${castling} ${ep} 0 1`;
  }

  function parseFenToBoard(fen) {
    if (typeof fen !== "string") return null;
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 2) return null;
    const rows = parts[0].split("/");
    if (rows.length !== 8) return null;

    const board = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= "1" && ch <= "8") {
          c += Number(ch);
        } else {
          if (c >= 8) return null;
          board[r][c] = ch;
          c++;
        }
      }
      if (c !== 8) return null;
    }

    return {
      board,
      turn: parts[1] === "b" ? "b" : "w"
    };
  }

  function squareNameToRowCol(squareName) {
    if (typeof squareName !== "string" || !/^[a-h][1-8]$/.test(squareName)) {
      return null;
    }
    return {
      row: 8 - Number(squareName[1]),
      col: squareName.charCodeAt(0) - 97
    };
  }

  function isPieceColor(ch, color) {
    if (!ch) return false;
    return color === "w" ? ch >= "A" && ch <= "Z" : ch >= "a" && ch <= "z";
  }

  function isSquareAttackedBy(board, targetRow, targetCol, attackerColor) {
    const inBounds = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

    // Pawn attacks
    const pawnDir = attackerColor === "w" ? 1 : -1;
    for (const dc of [-1, 1]) {
      const pr = targetRow + pawnDir;
      const pc = targetCol + dc;
      if (inBounds(pr, pc)) {
        const p = board[pr][pc];
        if (p && isPieceColor(p, attackerColor) && p.toLowerCase() === "p") {
          return true;
        }
      }
    }

    // Knight attacks
    const knightDeltas = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1]
    ];
    for (const [dr, dc] of knightDeltas) {
      const nr = targetRow + dr;
      const nc = targetCol + dc;
      if (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p && isPieceColor(p, attackerColor) && p.toLowerCase() === "n") {
          return true;
        }
      }
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const kr = targetRow + dr;
        const kc = targetCol + dc;
        if (inBounds(kr, kc)) {
          const p = board[kr][kc];
          if (p && isPieceColor(p, attackerColor) && p.toLowerCase() === "k") {
            return true;
          }
        }
      }
    }

    // Orthogonal sliders (R, Q)
    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of orthoDirs) {
      let r = targetRow + dr;
      let c = targetCol + dc;
      while (inBounds(r, c)) {
        const p = board[r][c];
        if (p) {
          if (isPieceColor(p, attackerColor)) {
            const low = p.toLowerCase();
            if (low === "r" || low === "q") return true;
          }
          break;
        }
        r += dr;
        c += dc;
      }
    }

    // Diagonal sliders (B, Q)
    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diagDirs) {
      let r = targetRow + dr;
      let c = targetCol + dc;
      while (inBounds(r, c)) {
        const p = board[r][c];
        if (p) {
          if (isPieceColor(p, attackerColor)) {
            const low = p.toLowerCase();
            if (low === "b" || low === "q") return true;
          }
          break;
        }
        r += dr;
        c += dc;
      }
    }

    return false;
  }

  function isSacrificeMove(fen, uci, replyUci = null) {
    const parsed = parseFenToBoard(fen);
    const move = parseUciMove(uci);
    if (!parsed || !move) return false;

    const fromRC = squareNameToRowCol(move.from);
    const toRC = squareNameToRowCol(move.to);
    if (!fromRC || !toRC) return false;

    const { board, turn } = parsed;
    const movingPiece = board[fromRC.row][fromRC.col];
    if (!movingPiece || !isPieceColor(movingPiece, turn)) return false;

    const movingType = movingPiece.toLowerCase();
    const movingValue = PIECE_VALUES[movingType] || 0;
    if (movingValue < 3 || movingType === "k") return false;

    const targetPiece = board[toRC.row][toRC.col];
    const capturedValue = targetPiece ? PIECE_VALUES[targetPiece.toLowerCase()] || 0 : 0;

    // Simulate the move on a cloned board
    const nextBoard = board.map((row) => row.slice());
    nextBoard[fromRC.row][fromRC.col] = null;
    nextBoard[toRC.row][toRC.col] = movingPiece;

    const enemyColor = turn === "w" ? "b" : "w";

    // Case 1: The moved piece lands on an enemy-attacked square and is worth more than what it captured.
    if (movingValue > capturedValue && isSquareAttackedBy(nextBoard, toRC.row, toRC.col, enemyColor)) {
      return true;
    }

    // Case 2: If PV shows the opponent immediately capturing a piece of value >= 3 on their reply
    if (replyUci) {
      const reply = parseUciMove(replyUci);
      if (reply) {
        const replyTo = squareNameToRowCol(reply.to);
        if (replyTo) {
          const victim = nextBoard[replyTo.row][replyTo.col];
          if (victim && isPieceColor(victim, turn)) {
            const victimVal = PIECE_VALUES[victim.toLowerCase()] || 0;
            if (victimVal >= 3 && victimVal > capturedValue) {
              return true;
            }
          }
        }
      }
    }

    return false;
  }

  function applyUciMoveToBoardKey(fen, uci) {
    const parsed = parseFenToBoard(fen);
    const move = parseUciMove(uci);
    if (!parsed || !move) return null;

    const fromRC = squareNameToRowCol(move.from);
    const toRC = squareNameToRowCol(move.to);
    if (!fromRC || !toRC) return null;

    const { board, turn } = parsed;
    const movingPiece = board[fromRC.row][fromRC.col];
    if (!movingPiece) return null;

    const nextBoard = board.map((row) => row.slice());
    nextBoard[fromRC.row][fromRC.col] = null;

    let placedPiece = movingPiece;
    if (move.promotion) {
      placedPiece = turn === "w" ? move.promotion.toUpperCase() : move.promotion.toLowerCase();
    }
    nextBoard[toRC.row][toRC.col] = placedPiece;

    // Handle castling rook movement
    if (movingPiece.toLowerCase() === "k" && Math.abs(toRC.col - fromRC.col) === 2) {
      const rankRow = fromRC.row;
      if (toRC.col === 6) {
        nextBoard[rankRow][5] = nextBoard[rankRow][7];
        nextBoard[rankRow][7] = null;
      } else if (toRC.col === 2) {
        nextBoard[rankRow][3] = nextBoard[rankRow][0];
        nextBoard[rankRow][0] = null;
      }
    }

    const rows = [];
    for (let r = 0; r < 8; r++) {
      let emptyCount = 0;
      let rowStr = "";
      for (let c = 0; c < 8; c++) {
        const cell = nextBoard[r][c];
        if (!cell) {
          emptyCount++;
        } else {
          if (emptyCount > 0) {
            rowStr += String(emptyCount);
            emptyCount = 0;
          }
          rowStr += cell;
        }
      }
      if (emptyCount > 0) rowStr += String(emptyCount);
      rows.push(rowStr);
    }

    const nextTurn = turn === "w" ? "b" : "w";
    return `${rows.join("/")} ${nextTurn}`;
  }

  function squareNameToSvgCenter(squareName, isFlipped) {
    if (typeof squareName !== "string" || !/^[a-h][1-8]$/.test(squareName)) {
      return null;
    }
    const fileIdx = squareName.charCodeAt(0) - 97; // 0..7
    const rankIdx = Number(squareName[1]) - 1; // 0..7
    const col = isFlipped ? 7 - fileIdx : fileIdx;
    const row = isFlipped ? rankIdx : 7 - rankIdx;
    return {
      x: col * 100 + 50,
      y: row * 100 + 50
    };
  }

  function parseUciMove(uci) {
    if (typeof uci !== "string") return null;
    const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci.trim());
    if (!m) return null;
    return {
      uci: m[0],
      from: m[1],
      to: m[2],
      promotion: m[3] || null
    };
  }

  function parseStockfishInfoLine(line) {
    if (typeof line !== "string" || !line.startsWith("info ")) return null;
    const pvMatch = /\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)(?:\s+([a-h][1-8][a-h][1-8][qrbn]?))?/.exec(line);
    if (!pvMatch) return null;

    const depthMatch = /\bdepth\s+(\d+)/.exec(line);
    const multipvMatch = /\bmultipv\s+(\d+)/.exec(line);
    const cpMatch = /\bscore\s+cp\s+(-?\d+)/.exec(line);
    const mateMatch = /\bscore\s+mate\s+(-?\d+)/.exec(line);
    if (!cpMatch && !mateMatch) return null;

    return {
      depth: depthMatch ? Number(depthMatch[1]) : 0,
      multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
      scoreCp: cpMatch ? Number(cpMatch[1]) : null,
      mateIn: mateMatch ? Number(mateMatch[1]) : null,
      uci: pvMatch[1],
      replyUci: pvMatch[2] || null,
      isBound: /\b(upperbound|lowerbound)\b/.test(line)
    };
  }

  function normalizeScore(candidate) {
    if (!candidate) return -Infinity;
    if (candidate.mateIn !== null && candidate.mateIn !== undefined) {
      if (candidate.mateIn > 0) {
        return 100000 - candidate.mateIn * 100;
      }
      if (candidate.mateIn < 0) {
        return -100000 - candidate.mateIn * 100;
      }
      return 100000;
    }
    return Number.isFinite(candidate.scoreCp) ? candidate.scoreCp : -Infinity;
  }

  function selectBestMediumBad(candidates, fen = null, positionCounts = null) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return { brilliant: null, best: null, medium: null, bad: null };
    }

    const byMove = new Map();
    for (const c of candidates) {
      if (!c || !parseUciMove(c.uci)) continue;
      const existing = byMove.get(c.uci);
      if (!existing || c.depth >= existing.depth) {
        byMove.set(c.uci, c);
      }
    }

    const effectiveScore = (cand) => {
      let score = normalizeScore(cand);
      if (fen && positionCounts) {
        const nextKey = applyUciMoveToBoardKey(fen, cand.uci);
        const seen = nextKey ? Number(positionCounts[nextKey] || 0) : 0;
        if (seen >= 2) {
          // Strongly avoid immediate 3-fold repetition draw unless all alternatives are forced mate against us
          score -= 50000;
        } else if (seen === 1) {
          // Discourage 2nd repetition shuffling when advancing moves exist
          score -= 60;
        }
      }
      return score;
    };

    const sorted = Array.from(byMove.values()).sort(
      (a, b) => effectiveScore(b) - effectiveScore(a)
    );

    if (sorted.length === 0) {
      return { brilliant: null, best: null, medium: null, bad: null };
    }

    const topScore = normalizeScore(sorted[0]);

    // Check if top or near-top move (within 25 cp, and not losing) is a Brilliant sacrifice
    let brilliantIndex = -1;
    if (fen && topScore >= -25) {
      for (let i = 0; i < Math.min(2, sorted.length); i++) {
        const cand = sorted[i];
        const loss = topScore - normalizeScore(cand);
        if (loss <= 25 && isSacrificeMove(fen, cand.uci, cand.replyUci || null)) {
          brilliantIndex = i;
          break;
        }
      }
    }

    const brilliant = brilliantIndex >= 0 ? sorted[brilliantIndex] : null;
    // If #1 is Brilliant, use #2 as Best only if #2 is close (<= 60 cp loss); otherwise Brilliant replaces Best so arrows don't overlap needlessly.
    let bestIndex = 0;
    if (brilliantIndex === 0) {
      if (sorted.length >= 2 && topScore - normalizeScore(sorted[1]) <= 60) {
        bestIndex = 1;
      } else {
        bestIndex = -1;
      }
    }
    const best = bestIndex >= 0 ? sorted[bestIndex] : null;

    if (sorted.length === 1) {
      return { brilliant, best, medium: null, bad: null };
    }

    // Pick Bad from the bottom end (avoiding brilliant and best).
    let badIndex = -1;
    const blunderCandidates = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i === brilliantIndex || i === bestIndex) continue;
      const loss = topScore - normalizeScore(sorted[i]);
      if (loss >= 180) {
        blunderCandidates.push({ i, loss });
      }
    }
    if (blunderCandidates.length > 0) {
      const pick = blunderCandidates[Math.round((blunderCandidates.length - 1) * 0.85)];
      badIndex = pick.i;
    } else {
      for (let i = sorted.length - 1; i >= 0; i--) {
        if (i !== brilliantIndex && i !== bestIndex) {
          badIndex = i;
          break;
        }
      }
    }
    const bad = badIndex >= 0 ? sorted[badIndex] : null;

    // Pick Medium from remaining moves (excluding brilliant, best, bad).
    let mediumIndex = -1;
    let bestMediumDist = Infinity;
    for (let i = 0; i < sorted.length; i++) {
      if (i === brilliantIndex || i === bestIndex || i === badIndex) continue;
      const loss = topScore - normalizeScore(sorted[i]);
      const inIdealBand = loss >= 25 && loss <= 220;
      const dist = Math.abs(loss - 90) + (inIdealBand ? 0 : 1000);
      if (dist < bestMediumDist) {
        bestMediumDist = dist;
        mediumIndex = i;
      }
    }

    const medium = mediumIndex >= 0 ? sorted[mediumIndex] : null;
    return { brilliant, best, medium, bad };
  }

  function isKingInCheck(fen, kingColor) {
    const parsed = parseFenToBoard(fen);
    if (!parsed) return false;
    const { board } = parsed;
    const kingChar = kingColor === "w" ? "K" : "k";
    const enemyColor = kingColor === "w" ? "b" : "w";

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] === kingChar) {
          return isSquareAttackedBy(board, r, c, enemyColor);
        }
      }
    }
    return false;
  }

  function flipFenTurn(fen) {
    if (typeof fen !== "string") return null;
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return null;
    const nextTurn = parts[1] === "w" ? "b" : "w";
    return `${parts[0]} ${nextTurn} ${parts[2]} - 0 1`;
  }

  function extractPvMoves(line, maxMoves = 6) {
    if (typeof line !== "string" || !line.startsWith("info ")) return [];
    const idx = line.indexOf(" pv ");
    if (idx < 0) return [];
    const tokens = line.slice(idx + 4).trim().split(/\s+/);
    const moves = [];
    for (const tok of tokens) {
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok)) {
        moves.push(tok);
        if (moves.length >= maxMoves) break;
      } else {
        break;
      }
    }
    return moves;
  }

  function isTacticalMoveOnFen(fen, uci) {
    const parsed = parseFenToBoard(fen);
    const move = parseUciMove(uci);
    if (!parsed || !move) return false;
    const fromRC = squareNameToRowCol(move.from);
    const toRC = squareNameToRowCol(move.to);
    if (!fromRC || !toRC) return false;

    const { board, turn } = parsed;
    const movingPiece = board[fromRC.row][fromRC.col];
    if (!movingPiece) return false;

    // 1. Promotion is always tactical
    if (move.promotion) return true;

    // 2. Capture of any piece (especially >= pawn, or undefended / higher value)
    const targetPiece = board[toRC.row][toRC.col];
    if (targetPiece && !isPieceColor(targetPiece, turn)) {
      return true;
    }

    // 3. Gives check after the move
    const nextKey = applyUciMoveToBoardKey(fen, uci);
    if (nextKey) {
      const enemyColor = turn === "w" ? "b" : "w";
      if (isKingInCheck(`${nextKey} - - 0 1`, enemyColor)) {
        return true;
      }
    }

    return false;
  }

  const LICHESS_ROLE_TO_CHAR = {
    pawn: "p",
    knight: "n",
    bishop: "b",
    rook: "r",
    queen: "q",
    king: "k"
  };

  function parseLichessPieceClasses(classList) {
    if (!classList) return null;
    const tokens =
      typeof classList === "string"
        ? classList.trim().split(/\s+/)
        : Array.from(classList);
    let color = null;
    let role = null;
    for (const cls of tokens) {
      if (cls === "ghost" || cls === "fading") return null;
      if (cls === "white") color = "w";
      else if (cls === "black") color = "b";
      else if (LICHESS_ROLE_TO_CHAR[cls]) role = LICHESS_ROLE_TO_CHAR[cls];
    }
    return color && role ? `${color}${role}` : null;
  }

  function coordsToSquareCode(col, row, isFlipped) {
    if (
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      col < 0 ||
      col > 7 ||
      row < 0 ||
      row > 7
    ) {
      return null;
    }
    const file = isFlipped ? 8 - col : col + 1;
    const rank = isFlipped ? row + 1 : 8 - row;
    return `${file}${rank}`;
  }

  function _parseCssLengthToGridIndex(rawToken, boardDim) {
    const token = String(rawToken || "0").trim();
    const m = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)?$/i.exec(token);
    if (!m) return null;
    const val = Number(m[1]);
    if (!Number.isFinite(val)) return null;
    const unit = (m[2] || "").toLowerCase();
    if (unit === "%") {
      return Math.round(val / 100);
    }
    if (val === 0) return 0;
    if (!Number.isFinite(boardDim) || boardDim <= 0) return null;
    return Math.round(val / (boardDim / 8));
  }

  function parseLichessTransformToSquareCode(
    transformStr,
    boardWidth,
    boardHeight,
    isFlipped
  ) {
    const raw = typeof transformStr === "string" ? transformStr.trim() : "";
    let xToken = "0";
    let yToken = "0";

    if (raw && raw !== "none") {
      const translateMatch = /translate(?:3d)?\(\s*([^,)]+)\s*(?:,\s*([^,)]+)\s*(?:,[^)]+)?)?\)/i.exec(
        raw
      );
      if (translateMatch) {
        xToken = translateMatch[1];
        yToken = translateMatch[2] || "0";
      } else {
        const matrixMatch = /matrix\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([^,]+),\s*([^)]+)\)/i.exec(
          raw
        );
        if (!matrixMatch) return null;
        xToken = matrixMatch[1];
        yToken = matrixMatch[2];
      }
    }

    const col = _parseCssLengthToGridIndex(xToken, boardWidth);
    const row = _parseCssLengthToGridIndex(yToken, boardHeight);
    if (col === null || row === null) return null;
    return coordsToSquareCode(col, row, isFlipped);
  }

  function detectTurnFromLastMoveSquares(lastMoveSquareCodes, pieces) {
    if (!Array.isArray(lastMoveSquareCodes) || lastMoveSquareCodes.length === 0) {
      return null;
    }
    const pieceMap = new Map(
      Array.isArray(pieces) ? pieces.map((p) => [p.square, p.piece]) : []
    );
    for (const sq of lastMoveSquareCodes) {
      const p = pieceMap.get(sq);
      if (p) {
        return p[0] === "w" ? "b" : "w";
      }
    }
    if (lastMoveSquareCodes.length === 2) {
      const [s1, s2] = lastMoveSquareCodes;
      if (typeof s1 === "string" && typeof s2 === "string") {
        if (s1.endsWith("1") && s2.endsWith("1")) return "b";
        if (s1.endsWith("8") && s2.endsWith("8")) return "w";
      }
    }
    return null;
  }

  const api = {
    PIECE_CLASS_TO_FEN,
    LICHESS_ROLE_TO_CHAR,
    PIECE_VALUES,
    squareCodeToIndices,
    parseLichessPieceClasses,
    coordsToSquareCode,
    parseLichessTransformToSquareCode,
    detectTurnFromLastMoveSquares,
    inferCastlingRights,
    updateCastlingState,
    castlingStateToString,
    detectEnPassantSquare,
    evalToWhitePercent,
    buildFenFromPieces,
    parseFenToBoard,
    isSquareAttackedBy,
    isKingInCheck,
    flipFenTurn,
    isSacrificeMove,
    extractPvMoves,
    isTacticalMoveOnFen,
    applyUciMoveToBoardKey,
    squareNameToSvgCenter,
    parseUciMove,
    parseStockfishInfoLine,
    normalizeScore,
    selectBestMediumBad
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ChessBoardArrowsLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
