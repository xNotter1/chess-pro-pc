const test = require("node:test");
const assert = require("node:assert/strict");

const {
  detectOpeningFromUciList,
  decodeChessComTcn,
  parseChessComGameUrl,
  parseLichessGameUrl,
  classifyReviewedMove,
  computeAccuracy,
  formatEvalText,
  buildTurkishExplanation
} = require("../extension/shared/reviewLogic.js");

test("parseChessComGameUrl and parseLichessGameUrl extract all supported game URLs", () => {
  assert.deepEqual(
    parseChessComGameUrl("https://www.chess.com/game/live/1234567890"),
    { type: "live", id: "1234567890" }
  );
  assert.deepEqual(
    parseChessComGameUrl("https://www.chess.com/analysis/game/live/987654321?tab=review"),
    { type: "live", id: "987654321" }
  );
  assert.deepEqual(
    parseChessComGameUrl("https://www.chess.com/game/daily/555444"),
    { type: "daily", id: "555444" }
  );
  assert.deepEqual(
    parseChessComGameUrl("https://www.chess.com/game/123456789012"),
    { type: "live", id: "123456789012" }
  );
  assert.equal(parseLichessGameUrl("https://lichess.org/AbCd1234/black"), "AbCd1234");
  assert.equal(parseLichessGameUrl("https://lichess.org/AbCd1234EfGh"), "AbCd1234");
  assert.equal(parseLichessGameUrl("https://lichess.org/AbCd1234EfGh/white#42"), "AbCd1234");
  assert.equal(parseLichessGameUrl("https://lichess.org/game/AbCd1234EfGh"), "AbCd1234");
  assert.equal(parseLichessGameUrl("https://lichess.org/game/XyZw9876/black"), "XyZw9876");
  assert.equal(parseLichessGameUrl("https://lichess.org/training/12345"), null);
  assert.equal(parseLichessGameUrl("https://lichess.org/analysis"), null);
  assert.equal(parseLichessGameUrl("https://lichess.org/study/xyz"), null);
  assert.equal(parseChessComGameUrl("not a url"), null);
});

test("decodeChessComTcn decodes standard opening moves (e2e4 e7e5)", () => {
  const moves = decodeChessComTcn("mC0K");
  assert.deepEqual(moves, [
    { from: "e2", to: "e4", promotion: undefined },
    { from: "e7", to: "e5", promotion: undefined }
  ]);
});

test("detectOpeningFromUciList identifies Alekhine and Italian openings", () => {
  const alekhine = detectOpeningFromUciList(["e2e4", "g8f6", "e4e5", "f6d5", "d2d4"]);
  assert.equal(alekhine.name, "Alekhine Savunması");
  assert.equal(alekhine.bookPlyCount, 4);

  const italian = detectOpeningFromUciList(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5"]);
  assert.ok(italian.name.includes("İtalyan Açılışı"));
  assert.equal(italian.bookPlyCount, 6);
});

test("classifyReviewedMove handles book, great, checkmate, brilliant, best, and blunder", () => {
  const book = classifyReviewedMove({
    evalBeforeSideCp: 20,
    evalAfterSideCp: 10,
    playedUci: "e2e4",
    bestUci: "d2d4",
    isBookMove: true
  });
  assert.equal(book.key, "book");
  assert.equal(book.cpLoss, 0);

  const checkmate = classifyReviewedMove({
    evalBeforeSideCp: 10000,
    evalAfterSideCp: 10000,
    playedUci: "f1a6",
    bestUci: "a7b8",
    isCheckmateMove: true
  });
  assert.equal(checkmate.key, "best");
  assert.equal(checkmate.cpLoss, 0);

  const great = classifyReviewedMove({
    evalBeforeSideCp: 120,
    evalAfterSideCp: 120,
    playedUci: "d1e2",
    bestUci: "d1e2",
    secondBestGapCp: 220
  });
  assert.equal(great.key, "great");

  const brilliant = classifyReviewedMove({
    evalBeforeSideCp: 250,
    evalAfterSideCp: 250,
    playedUci: "d3h7",
    bestUci: "d3h7",
    isSacrifice: true
  });
  assert.equal(brilliant.key, "brilliant");

  const blunder = classifyReviewedMove({
    evalBeforeSideCp: 150,
    evalAfterSideCp: -250,
    playedUci: "g2g4",
    bestUci: "g1f3"
  });
  assert.equal(blunder.key, "blunder");
});

test("computeAccuracy, formatEvalText, and buildTurkishExplanation produce clean outputs", () => {
  assert.equal(computeAccuracy([0, 0, 5]), 99.3);
  assert.equal(formatEvalText(10000, 0), "MAT");
  assert.equal(formatEvalText(10000, 3), "+M3");

  const exp = buildTurkishExplanation({
    classification: { key: "blunder", symbol: "??", label: "Büyük Hata" },
    playedSan: "Qh5",
    bestSan: "Nf3",
    cpLoss: 350
  });
  assert.ok(exp.title.includes("Qh5"));
  assert.ok(exp.reason.includes("3.5"));
  assert.ok(exp.alternative.includes("Nf3"));
});
