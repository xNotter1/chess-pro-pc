const test = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");

const { BOT_PROFILES, PUZZLES, LESSONS } = require("../extension/shared/puzzlesAndLessons.js");
const {
  extractOpeningName,
  normalizeLichessGameForInsights,
  computePlayerInsights
} = require("../extension/shared/insightsLogic.js");
const { parseUciMove, extractPvMoves, isTacticalMoveOnFen } = require("../extension/shared/chessLogic.js");
const { getPieceInnerSvg, computeMaterialDiff } = require("../extension/shared/boardUi.js");

test("all 18 curated puzzles have valid FENs and legal solution sequences", () => {
  assert.equal(PUZZLES.length, 18);
  for (const puz of PUZZLES) {
    const chess = new Chess(puz.fen);
    for (const uci of puz.solution) {
      const m = parseUciMove(uci);
      assert.ok(m, `Invalid UCI ${uci} in ${puz.id}`);
      const res = chess.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
      assert.ok(res, `Illegal move ${uci} in puzzle ${puz.id}`);
    }
  }
});

test("all 5 curated courses and 6 bot profiles are valid", () => {
  assert.equal(LESSONS.length, 5);
  assert.equal(BOT_PROFILES.length, 6);
  for (const lesson of LESSONS) {
    for (const step of lesson.steps) {
      const chess = new Chess(step.fen);
      const m = parseUciMove(step.expectedUci);
      assert.ok(m, `Invalid UCI ${step.expectedUci} in ${lesson.id}`);
      const res = chess.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
      assert.ok(res, `Illegal move ${step.expectedUci} in lesson ${lesson.id}`);
    }
  }
});

test("SVG piece templates and material diff work for all piece types", () => {
  for (const t of ["p", "n", "b", "r", "q", "k"]) {
    assert.ok(getPieceInnerSvg(t, true).includes("<path") || getPieceInnerSvg(t, true).includes("<g"));
    assert.ok(getPieceInnerSvg(t, false).includes("<path") || getPieceInnerSvg(t, false).includes("<g"));
  }
  const mat = computeMaterialDiff("rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  assert.equal(mat.diff, 9);
  assert.deepEqual(mat.capturedByWhite, ["q"]);
});

test("extractPvMoves and isTacticalMoveOnFen detect multi-move PV and captures/checks", () => {
  const pv = extractPvMoves("info depth 12 multipv 1 score cp 45 pv e2e4 e7e5 g1f3 b8c6", 4);
  assert.deepEqual(pv, ["e2e4", "e7e5", "g1f3", "b8c6"]);

  const startFen = "rnbqkbnr/pppp1ppp/8/4p3/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2";
  assert.equal(isTacticalMoveOnFen(startFen, "d4e5"), true);
  assert.equal(isTacticalMoveOnFen(startFen, "c2c3"), false);
});

test("computePlayerInsights aggregates white/black winrates, loss reasons, and recent games", () => {
  const games = [
    {
      time_class: "blitz",
      end_time: 1700000000,
      white: { username: "TestPlayer", result: "win", rating: 1520 },
      black: { username: "Opp1", result: "resigned", rating: 1500 },
      pgn: '[ECOUrl "https://www.chess.com/openings/Italian-Game"]\n1. e4 e5'
    },
    {
      time_class: "rapid",
      end_time: 1700001000,
      white: { username: "Opp2", result: "win", rating: 1600 },
      black: { username: "TestPlayer", result: "checkmated", rating: 1580 },
      pgn: '[ECOUrl "https://www.chess.com/openings/Sicilian-Defense"]\n1. e4 c5'
    }
  ];

  const stats = computePlayerInsights("testplayer", games);
  assert.equal(stats.total, 2);
  assert.equal(stats.wins, 1);
  assert.equal(stats.losses, 1);
  assert.equal(stats.lossReasons["Mat Oldu"], 1);
  assert.equal(stats.recentGames.length, 2);
});

test("extractOpeningName and normalizeLichessGameForInsights work with Lichess games", () => {
  assert.equal(
    extractOpeningName('[Opening "Italian Game: Giuoco Piano"]\n1. e4 e5'),
    "Italian Game: Giuoco Piano"
  );

  const rawLichessGames = [
    {
      id: "AbCd1234",
      speed: "blitz",
      lastMoveAt: 1700000000000,
      status: "resign",
      winner: "white",
      players: {
        white: { user: { name: "LichessHero" }, rating: 1920 },
        black: { user: { name: "Opp1" }, rating: 1900 }
      },
      opening: { name: "Italian Game: Giuoco Piano" },
      pgn: '[Opening "Italian Game: Giuoco Piano"]\n1. e4 e5'
    },
    {
      id: "EfGh5678",
      speed: "rapid",
      lastMoveAt: 1700005000000,
      status: "mate",
      winner: "white",
      players: {
        white: { user: { name: "Opp2" }, rating: 1950 },
        black: { user: { name: "LichessHero" }, rating: 1910 }
      },
      opening: { name: "Sicilian Defense" },
      pgn: '[Opening "Sicilian Defense"]\n1. e4 c5'
    }
  ];

  const normalized = rawLichessGames.map(normalizeLichessGameForInsights);
  const stats = computePlayerInsights("lichesshero", normalized);
  assert.equal(stats.total, 2);
  assert.equal(stats.wins, 1);
  assert.equal(stats.losses, 1);
  assert.equal(stats.lossReasons["Mat Oldu"], 1);
  assert.equal(stats.topOpenings[0].total, 1);
  assert.equal(stats.recentGames[0].url, "https://lichess.org/EfGh5678");
});
