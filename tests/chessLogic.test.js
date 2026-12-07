const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildFenFromPieces,
  parseLichessPieceClasses,
  coordsToSquareCode,
  parseLichessTransformToSquareCode,
  detectTurnFromLastMoveSquares,
  updateCastlingState,
  castlingStateToString,
  detectEnPassantSquare,
  evalToWhitePercent,
  isKingInCheck,
  flipFenTurn,
  isSacrificeMove,
  applyUciMoveToBoardKey,
  squareNameToSvgCenter,
  parseUciMove,
  parseStockfishInfoLine,
  selectBestMediumBad,
  findHangingPieces,
  detectOpeningFromFen,
  compareSemver
} = require("../extension/shared/chessLogic.js");

function makeStartingPieces() {
  const pieces = [];
  const backRank = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let f = 1; f <= 8; f++) {
    pieces.push({ piece: `w${backRank[f - 1]}`, square: `${f}1` });
    pieces.push({ piece: "wp", square: `${f}2` });
    pieces.push({ piece: "bp", square: `${f}7` });
    pieces.push({ piece: `b${backRank[f - 1]}`, square: `${f}8` });
  }
  return pieces;
}

test("buildFenFromPieces builds accurate starting FEN", () => {
  const fen = buildFenFromPieces(makeStartingPieces(), "w");
  assert.equal(
    fen,
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  );
});

test("buildFenFromPieces drops castling rights when king or rook moved", () => {
  const pieces = makeStartingPieces().filter((p) => p.square !== "81");
  pieces.push({ piece: "wr", square: "71" }); // h1 rook moved to g1
  const fen = buildFenFromPieces(pieces, "b");
  assert.equal(
    fen,
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBR1 b Qkq - 0 1"
  );
});

test("buildFenFromPieces returns null if a king is missing", () => {
  const pieces = makeStartingPieces().filter((p) => p.piece !== "bk");
  assert.equal(buildFenFromPieces(pieces, "w"), null);
});

test("squareNameToSvgCenter maps white and flipped black orientations", () => {
  assert.deepEqual(squareNameToSvgCenter("a1", false), { x: 50, y: 750 });
  assert.deepEqual(squareNameToSvgCenter("h8", false), { x: 750, y: 50 });
  assert.deepEqual(squareNameToSvgCenter("e2", false), { x: 450, y: 650 });

  assert.deepEqual(squareNameToSvgCenter("a1", true), { x: 750, y: 50 });
  assert.deepEqual(squareNameToSvgCenter("h8", true), { x: 50, y: 750 });
  assert.deepEqual(squareNameToSvgCenter("e2", true), { x: 350, y: 150 });
});

test("parseUciMove handles normal and promotion moves", () => {
  assert.deepEqual(parseUciMove("e2e4"), {
    uci: "e2e4",
    from: "e2",
    to: "e4",
    promotion: null
  });
  assert.deepEqual(parseUciMove("a7a8q"), {
    uci: "a7a8q",
    from: "a7",
    to: "a8",
    promotion: "q"
  });
  assert.equal(parseUciMove("invalid"), null);
});

test("parseStockfishInfoLine parses cp and mate MultiPV lines", () => {
  const cpLine =
    "info depth 12 seldepth 16 multipv 2 score cp -45 nodes 12345 nps 500000 pv d2d4 d7d5";
  assert.deepEqual(parseStockfishInfoLine(cpLine), {
    depth: 12,
    multipv: 2,
    scoreCp: -45,
    mateIn: null,
    uci: "d2d4",
    replyUci: "d7d5",
    pvMoves: ["d2d4", "d7d5"],
    isBound: false
  });

  const mateLine =
    "info depth 14 multipv 1 score mate 3 nodes 999 pv h5f7";
  assert.deepEqual(parseStockfishInfoLine(mateLine), {
    depth: 14,
    multipv: 1,
    scoreCp: null,
    mateIn: 3,
    uci: "h5f7",
    replyUci: null,
    pvMoves: ["h5f7"],
    isBound: false
  });
});

test("selectBestMediumBad picks distinct best, medium, and bad moves", () => {
  const candidates = [
    { depth: 10, multipv: 1, scoreCp: 60, mateIn: null, uci: "e2e4" },
    { depth: 10, multipv: 2, scoreCp: 45, mateIn: null, uci: "d2d4" },
    { depth: 10, multipv: 3, scoreCp: -25, mateIn: null, uci: "c2c3" },
    { depth: 10, multipv: 4, scoreCp: -160, mateIn: null, uci: "a2a3" },
    { depth: 10, multipv: 5, scoreCp: -420, mateIn: null, uci: "g2g4" },
    { depth: 10, multipv: 6, scoreCp: -700, mateIn: null, uci: "f2f3" }
  ];

  const picked = selectBestMediumBad(candidates);
  assert.equal(picked.best.uci, "e2e4");
  assert.equal(picked.medium.uci, "c2c3"); // 85 cp loss, closest to 90 cp target
  assert.ok(["g2g4", "f2f3"].includes(picked.bad.uci));
  assert.notEqual(picked.best.uci, picked.medium.uci);
  assert.notEqual(picked.medium.uci, picked.bad.uci);
});

test("selectBestMediumBad handles 1 or 2 legal moves gracefully", () => {
  const one = selectBestMediumBad([
    { depth: 8, multipv: 1, scoreCp: 10, mateIn: null, uci: "h1g1" }
  ]);
  assert.equal(one.best.uci, "h1g1");
  assert.equal(one.medium, null);
  assert.equal(one.bad, null);

  const two = selectBestMediumBad([
    { depth: 8, multipv: 1, scoreCp: 100, mateIn: null, uci: "h1g1" },
    { depth: 8, multipv: 2, scoreCp: -300, mateIn: null, uci: "h1h2" }
  ]);
  assert.equal(two.best.uci, "h1g1");
  assert.equal(two.medium, null);
  assert.equal(two.bad.uci, "h1h2");
});

test("isSacrificeMove and selectBestMediumBad detect Brilliant sacrifice", () => {
  // Classic Greek Gift position: White Bishop on d3 captures h7 pawn (defended by Black King on g8)
  const greekGiftFen = "rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQ - 0 6";
  assert.equal(isSacrificeMove(greekGiftFen, "d3h7", "g8h7"), true);
  assert.equal(isSacrificeMove(greekGiftFen, "e1g1", null), false);

  const picked = selectBestMediumBad(
    [
      { depth: 12, multipv: 1, scoreCp: 320, mateIn: null, uci: "d3h7", replyUci: "g8h7" },
      { depth: 12, multipv: 2, scoreCp: 80, mateIn: null, uci: "e1g1", replyUci: "c7c5" },
      { depth: 12, multipv: 3, scoreCp: 220, mateIn: null, uci: "b1c3", replyUci: "c7c5" },
      { depth: 12, multipv: 4, scoreCp: -150, mateIn: null, uci: "a2a3", replyUci: "c7c5" }
    ],
    greekGiftFen
  );

  assert.equal(picked.brilliant.uci, "d3h7");
  assert.equal(picked.best, null); // #2 is >60 cp behind, so Brilliant stands alone as the top arrow
  assert.equal(picked.medium.uci, "b1c3");
  assert.equal(picked.bad.uci, "a2a3");
});

test("selectBestMediumBad avoids 3-fold repetition draw", () => {
  const fen = "6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1";
  const repeatMoveKey = applyUciMoveToBoardKey(fen, "e1e8");
  assert.equal(repeatMoveKey, "4Q1k1/5ppp/8/8/8/8/5PPP/6K1 b");

  const positionCounts = {
    [repeatMoveKey]: 2
  };

  const picked = selectBestMediumBad(
    [
      { depth: 12, multipv: 1, scoreCp: 500, mateIn: null, uci: "e1e8" },
      { depth: 12, multipv: 2, scoreCp: 420, mateIn: null, uci: "e1e4" },
      { depth: 12, multipv: 3, scoreCp: 310, mateIn: null, uci: "e1c3" },
      { depth: 12, multipv: 4, scoreCp: -200, mateIn: null, uci: "e1h4" }
    ],
    fen,
    positionCounts
  );

  assert.equal(picked.best.uci, "e1e4"); // Skips e1e8 because it causes 3-fold repetition
  assert.notEqual(picked.best.uci, "e1e8");
});

test("updateCastlingState permanently removes castling right even if rook returns", () => {
  let state = { K: true, Q: true, k: true, q: true };
  const start = makeStartingPieces();
  state = updateCastlingState(state, start);
  assert.equal(castlingStateToString(state), "KQkq");

  // White h1 rook moves to g1
  const moved = start.map((p) => (p.square === "81" ? { piece: "wr", square: "71" } : p));
  state = updateCastlingState(state, moved);
  assert.equal(castlingStateToString(state), "Qkq");

  // Rook returns to h1 -> K right must stay false
  state = updateCastlingState(state, start);
  assert.equal(castlingStateToString(state), "Qkq");
});

test("detectEnPassantSquare detects double pawn advance", () => {
  const prev = makeStartingPieces();
  // White plays e2->e4 (square 52 -> 54), now it's black's turn
  const curr = prev.map((p) => (p.square === "52" ? { piece: "wp", square: "54" } : p));
  assert.equal(detectEnPassantSquare(prev, curr, "b"), "e3");
  assert.equal(detectEnPassantSquare(prev, prev, "b"), "-");
});

test("evalToWhitePercent and isKingInCheck/flipFenTurn work accurately", () => {
  assert.equal(evalToWhitePercent(0), 50);
  assert.equal(evalToWhitePercent(10000), 100);
  assert.equal(evalToWhitePercent(-10000), 0);
  assert.ok(evalToWhitePercent(300) > 70 && evalToWhitePercent(300) < 96);

  const checkFen = "4r1k1/8/8/8/8/8/8/4K3 w - - 0 1";
  assert.equal(isKingInCheck(checkFen, "w"), true);
  assert.equal(isKingInCheck(checkFen, "b"), false);
  assert.equal(flipFenTurn(checkFen), "4r1k1/8/8/8/8/8/8/4K3 b - - 0 1");
});

test("parseLichessPieceClasses parses piece color and role and ignores ghost/fading", () => {
  assert.equal(parseLichessPieceClasses(["white", "knight"]), "wn");
  assert.equal(parseLichessPieceClasses(["black", "queen", "anim"]), "bq");
  assert.equal(parseLichessPieceClasses(["white", "pawn", "ghost"]), null);
  assert.equal(parseLichessPieceClasses(["black", "rook", "fading"]), null);
  assert.equal(parseLichessPieceClasses(["white"]), null);
});

test("coordsToSquareCode and parseLichessTransformToSquareCode map white and black orientations", () => {
  assert.equal(coordsToSquareCode(0, 0, false), "18"); // a8
  assert.equal(coordsToSquareCode(7, 7, false), "81"); // h1
  assert.equal(coordsToSquareCode(0, 0, true), "81");  // h1 when black at bottom
  assert.equal(coordsToSquareCode(7, 7, true), "18");  // a8 when black at bottom
  assert.equal(coordsToSquareCode(-1, 0, false), null);

  // 800x800 board -> 100px per square; e4 is col=4, row=4 (white orientation) -> "54"
  assert.equal(
    parseLichessTransformToSquareCode("translate(400px, 400px)", 800, 800, false),
    "54"
  );
  // translate3d in black orientation: col=4, row=4 -> file=4(d), rank=5 -> "45"
  assert.equal(
    parseLichessTransformToSquareCode("translate3d(400px, 400px, 0px)", 800, 800, true),
    "45"
  );
  // percentage transforms (each 100% = 1 square)
  assert.equal(
    parseLichessTransformToSquareCode("translate(400%, 600%)", 800, 800, false),
    "52"
  );
  // zero / none transform -> col=0, row=0 -> "18"
  assert.equal(parseLichessTransformToSquareCode("translate(0, 0)", 800, 800, false), "18");
  assert.equal(parseLichessTransformToSquareCode("none", 800, 800, false), "18");
});

test("detectTurnFromLastMoveSquares detects normal, capture, castling, and empty cases", () => {
  const afterE4 = makeStartingPieces().map((p) =>
    p.square === "52" ? { piece: "wp", square: "54" } : p
  );
  assert.equal(detectTurnFromLastMoveSquares(["52", "54"], afterE4), "b");

  const afterE5 = afterE4.map((p) =>
    p.square === "57" ? { piece: "bp", square: "55" } : p
  );
  assert.equal(detectTurnFromLastMoveSquares(["57", "55"], afterE5), "w");

  // White castled kingside: Chessground highlights e1 ("51") and h1 ("81") which may be empty if king on g1, rook on f1
  const whiteCastledPieces = [
    { piece: "wk", square: "71" },
    { piece: "wr", square: "61" },
    { piece: "bk", square: "58" }
  ];
  assert.equal(detectTurnFromLastMoveSquares(["51", "81"], whiteCastledPieces), "b");

  // Black castled queenside: highlights e8 ("58") and a8 ("18")
  const blackCastledPieces = [
    { piece: "wk", square: "51" },
    { piece: "bk", square: "38" },
    { piece: "br", square: "48" }
  ];
  assert.equal(detectTurnFromLastMoveSquares(["58", "18"], blackCastledPieces), "w");

  assert.equal(detectTurnFromLastMoveSquares([], afterE4), null);
});

test("parseStockfishInfoLine extracts pvMoves up to 6 moves", () => {
  const info = parseStockfishInfoLine(
    "info depth 14 multipv 1 score cp 38 pv e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4"
  );
  assert.ok(info);
  assert.equal(info.uci, "e2e4");
  assert.equal(info.replyUci, "e7e5");
  assert.deepEqual(info.pvMoves, ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6"]);
});

test("findHangingPieces detects undefended and lower-attacker threatened pieces", () => {
  // White queen on d4 undefended and attacked by black bishop on g7
  const fen = "4k3/6b1/8/8/3Q4/8/8/4K3 w - - 0 1";
  const hanging = findHangingPieces(fen);
  assert.ok(hanging.some((h) => h.square === "d4" && h.piece === "q" && h.reason === "undefended"));

  // White rook on e4 defended by pawn on d3, but attacked by black bishop on g6 (lower value)
  const fen2 = "4k3/8/6b1/8/4R3/3P4/8/4K3 w - - 0 1";
  const hanging2 = findHangingPieces(fen2);
  assert.ok(hanging2.some((h) => h.square === "e4" && h.piece === "r" && h.reason === "lower-attacker"));
});

test("detectOpeningFromFen and compareSemver work accurately", () => {
  assert.equal(
    detectOpeningFromFen("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3"),
    "İtalyan Açılışı"
  );
  assert.equal(detectOpeningFromFen("8/8/8/8/8/8/8/4K2k w - - 0 1"), null);

  assert.equal(compareSemver("2.2.0", "v2.3.0"), 1);
  assert.equal(compareSemver("2.2.0", "2.2.0"), 0);
  assert.equal(compareSemver("2.2.0", "v2.1.9"), -1);
});
