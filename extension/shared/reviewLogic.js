(function (root) {
  "use strict";

  const TCN_CHARS =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=";
  const PROMO_PIECES = "qnrbkp";

  // Curated Opening Book (prefix of UCI moves -> Turkish opening name)
  const OPENING_LINES = [
    { moves: "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6", name: "İspanyol Açılışı: Morphy Savunması" },
    { moves: "e2e4 e7e5 g1f3 b8c6 f1b5", name: "İspanyol Açılışı (Ruy Lopez)" },
    { moves: "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5", name: "İtalyan Açılışı: Giuoco Piano" },
    { moves: "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6", name: "İtalyan Açılışı: İki At Savunması" },
    { moves: "e2e4 e7e5 g1f3 b8c6 f1c4", name: "İtalyan Açılışı" },
    { moves: "e2e4 e7e5 g1f3 b8c6 d2d4", name: "İskoç Açılışı" },
    { moves: "e2e4 e7e5 g1f3 b8c6 b1c3 g8f6", name: "Dört At Oyunu" },
    { moves: "e2e4 e7e5 g1f3 g8f6", name: "Rus Savunması (Petrov)" },
    { moves: "e2e4 e7e5 g1f3 d7d6", name: "Philidor Savunması" },
    { moves: "e2e4 e7e5 f2f4", name: "Şah Gambiti" },
    { moves: "e2e4 e7e5 b1c3", name: "Viyana Oyunu" },
    { moves: "e2e4 e7e5 f1c4", name: "Fil Açılışı" },
    { moves: "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6", name: "Sicilya Savunması: Najdorf" },
    { moves: "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6", name: "Sicilya Savunması: Ejderha" },
    { moves: "e2e4 c7c5 g1f3 b8c6", name: "Sicilya Savunması: Açık Varyant" },
    { moves: "e2e4 c7c5 c2c3", name: "Sicilya Savunması: Alapin" },
    { moves: "e2e4 c7c5", name: "Sicilya Savunması" },
    { moves: "e2e4 e7e6 d2d4 d7d5", name: "Fransız Savunması" },
    { moves: "e2e4 e7e6", name: "Fransız Savunması" },
    { moves: "e2e4 c7c6 d2d4 d7d5", name: "Caro-Kann Savunması" },
    { moves: "e2e4 c7c6", name: "Caro-Kann Savunması" },
    { moves: "e2e4 d7d5 e4d5 d8d5", name: "İskandinav Savunması" },
    { moves: "e2e4 d7d5", name: "İskandinav Savunması" },
    { moves: "e2e4 g8f6 e4e5 f6d5", name: "Alekhine Savunması" },
    { moves: "e2e4 g8f6", name: "Alekhine Savunması" },
    { moves: "e2e4 d7d6 d2d4 g8f6", name: "Pirc Savunması" },
    { moves: "e2e4 g7g6", name: "Modern Savunma" },
    { moves: "d2d4 d7d5 c2c4 e7e6", name: "Reddedilen Vezir Gambiti" },
    { moves: "d2d4 d7d5 c2c4 d5c4", name: "Kabul Edilen Vezir Gambiti" },
    { moves: "d2d4 d7d5 c2c4 c7c6", name: "Slav Savunması" },
    { moves: "d2d4 d7d5 c2c4", name: "Vezir Gambiti" },
    { moves: "d2d4 d7d5 c1f4", name: "Londra Sistemi" },
    { moves: "d2d4 g8f6 c1f4", name: "Londra Sistemi" },
    { moves: "d2d4 g8f6 c2c4 g7g6 b1c3 f8g7", name: "Şah Hint Savunması" },
    { moves: "d2d4 g8f6 c2c4 g7g6 b1c3 d7d5", name: "Grünfeld Savunması" },
    { moves: "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4", name: "Nimzo-Hint Savunması" },
    { moves: "d2d4 g8f6 c2c4 c7c5 d4d5", name: "Benoni Savunması" },
    { moves: "c2c4 e7e5", name: "İngiliz Açılışı: Ters Sicilya" },
    { moves: "c2c4", name: "İngiliz Açılışı" },
    { moves: "g1f3 d7d5 g2g3", name: "Réti Açılışı" },
    { moves: "e2e4", name: "Şah Piyonu Açılışı" },
    { moves: "d2d4", name: "Vezir Piyonu Açılışı" }
  ];

  function detectOpeningFromUciList(uciMoves) {
    if (!Array.isArray(uciMoves) || uciMoves.length === 0) {
      return { name: "Başlangıç Konumu", bookPlyCount: 0 };
    }
    const joined = uciMoves.join(" ");
    let bestName = "Standart Açılış";
    let bookPlyCount = 0;

    for (const entry of OPENING_LINES) {
      if (joined === entry.moves || joined.startsWith(entry.moves + " ")) {
        const len = entry.moves.split(" ").length;
        if (len >= bookPlyCount) {
          bookPlyCount = len;
          bestName = entry.name;
        }
      } else if (entry.moves.startsWith(joined + " ")) {
        if (uciMoves.length > bookPlyCount) {
          bookPlyCount = uciMoves.length;
          bestName = entry.name;
        }
      }
    }

    return { name: bestName, bookPlyCount };
  }

  function decodeChessComTcn(tcn) {
    if (typeof tcn !== "string" || tcn.length < 2) return [];
    const moves = [];
    for (let i = 0; i + 1 < tcn.length; i += 2) {
      const a = TCN_CHARS.indexOf(tcn[i]);
      let b = TCN_CHARS.indexOf(tcn[i + 1]);
      if (a < 0 || b < 0) continue;

      let promotion = null;
      if (b > 63) {
        promotion = PROMO_PIECES[Math.floor((b - 64) / 3)] || "q";
        b = a + (a < 16 ? -8 : 8) + ((b - 1) % 3) - 1;
      }

      const fromFile = String.fromCharCode(97 + (a % 8));
      const fromRank = String(Math.floor(a / 8) + 1);
      const toFile = String.fromCharCode(97 + (b % 8));
      const toRank = String(Math.floor(b / 8) + 1);
      moves.push({
        from: fromFile + fromRank,
        to: toFile + toRank,
        promotion: promotion || undefined
      });
    }
    return moves;
  }

  function parseChessComGameUrl(input) {
    if (typeof input !== "string") return null;
    const trimmed = input.trim();
    const m =
      /chess\.com\/(?:(?:analysis\/)?game\/(?:(live|daily)\/)?|(live|daily)\/game\/)(\d+)/i.exec(
        trimmed
      );
    if (!m) return null;
    return {
      type: (m[1] || m[2] || "live").toLowerCase(),
      id: m[3]
    };
  }

  const LICHESS_NON_GAME_PATHS = new Set([
    "training",
    "analysis",
    "practice",
    "streamer",
    "settings",
    "timeline",
    "messages",
    "insights",
    "bookmark",
    "correspondence",
    "tournament",
    "broadcast",
    "simul",
    "study",
    "editor",
    "lobby",
    "inbox",
    "about",
    "forum",
    "team",
    "blog",
    "faq",
    "api",
    "tv",
    "game"
  ]);

  function parseLichessGameUrl(input) {
    if (typeof input !== "string") return null;
    const m = /lichess\.org\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?(?:[?#]|$)/i.exec(
      input.trim()
    );
    if (!m) return null;
    const id = m[1];
    if (LICHESS_NON_GAME_PATHS.has(id.toLowerCase())) return null;
    return id;
  }

  function clampEvalForLoss(cp) {
    if (!Number.isFinite(cp)) return 0;
    return Math.max(-1000, Math.min(1000, cp));
  }

  function classifyReviewedMove({
    evalBeforeSideCp,
    evalAfterSideCp,
    mateBefore = null,
    mateAfter = null,
    playedUci,
    bestUci,
    isSacrifice = false,
    isBookMove = false,
    isCheckmateMove = false,
    secondBestGapCp = 0
  }) {
    if (isCheckmateMove) {
      if (isSacrifice) {
        return {
          key: "brilliant",
          symbol: "!!",
          label: "Parlak Mat",
          color: "#06b6d4",
          cpLoss: 0
        };
      }
      return {
        key: "best",
        symbol: "★",
        label: "En İyi Hamle (Mat)",
        color: "#22c55e",
        cpLoss: 0
      };
    }

    const beforeCapped = clampEvalForLoss(evalBeforeSideCp);
    const afterCapped = clampEvalForLoss(evalAfterSideCp);
    const cpLoss = Math.max(0, beforeCapped - afterCapped);

    if (isBookMove && cpLoss <= 55) {
      return {
        key: "book",
        symbol: "📖",
        label: "Kitap Hamlesi",
        color: "#a88865",
        cpLoss: 0
      };
    }

    const allowedMate = mateAfter !== null && mateAfter < 0 && (mateBefore === null || mateBefore >= 0);
    const missedMate = mateBefore !== null && mateBefore > 0 && (mateAfter === null || mateAfter <= 0);

    if ((playedUci === bestUci || cpLoss <= 20) && isSacrifice && afterCapped >= -50) {
      return {
        key: "brilliant",
        symbol: "!!",
        label: "Parlak Hamle",
        color: "#06b6d4",
        cpLoss
      };
    }

    if (playedUci === bestUci && secondBestGapCp >= 160 && afterCapped >= -80) {
      return {
        key: "great",
        symbol: "!",
        label: "Harika Hamle",
        color: "#3b82f6",
        cpLoss: 0
      };
    }

    if (playedUci === bestUci || (cpLoss <= 15 && !allowedMate && !missedMate)) {
      return {
        key: "best",
        symbol: "★",
        label: "En İyi Hamle",
        color: "#22c55e",
        cpLoss
      };
    }

    if (allowedMate || (missedMate && afterCapped < 300) || cpLoss > 240) {
      return {
        key: "blunder",
        symbol: "??",
        label: "Büyük Hata",
        color: "#ef4444",
        cpLoss
      };
    }

    if (cpLoss > 120 || missedMate) {
      return {
        key: "mistake",
        symbol: "?",
        label: "Hata",
        color: "#f97316",
        cpLoss
      };
    }

    if (cpLoss > 55) {
      return {
        key: "inaccuracy",
        symbol: "?!",
        label: "Hafif Hata",
        color: "#eab308",
        cpLoss
      };
    }

    return {
      key: "good",
      symbol: "✓",
      label: "İyi Hamle",
      color: "#84cc16",
      cpLoss
    };
  }

  function computeAccuracy(cpLosses) {
    if (!Array.isArray(cpLosses) || cpLosses.length === 0) return 100;
    const avg = cpLosses.reduce((acc, v) => acc + Math.max(0, v), 0) / cpLosses.length;
    const raw = 103.1668 * Math.exp(-0.004354 * avg) - 3.1669;
    return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
  }

  function formatEvalText(whiteEvalCp, mateWhite = null) {
    if (mateWhite !== null && mateWhite !== undefined) {
      if (mateWhite === 0) return "MAT";
      return (mateWhite > 0 ? "+M" : "-M") + Math.abs(mateWhite);
    }
    const pawns = (Number(whiteEvalCp) || 0) / 100;
    return (pawns >= 0 ? "+" : "") + pawns.toFixed(1);
  }

  function buildTurkishExplanation({
    classification,
    playedSan,
    bestSan,
    cpLoss,
    mateBefore = null,
    mateAfter = null,
    bestCaptures = false,
    bestChecks = false,
    openingName = null
  }) {
    const lossPawns = (cpLoss / 100).toFixed(1);
    const title = `${playedSan} — ${classification.label} (${classification.symbol})`;

    let reason = "";
    let alternative = "";

    if (classification.key === "book") {
      reason = openingName
        ? `${playedSan} bilinen açılış teorisine (${openingName}) uygun standart bir kitap hamlesi.`
        : `${playedSan} bilinen açılış teorisine uygun sağlam bir gelişim hamlesi.`;
      alternative = "";
    } else if (classification.key === "brilliant") {
      reason = playedSan.includes("#")
        ? `${playedSan} fedayla gelen muhteşem bir mat bitirişi!`
        : `${playedSan} müthiş bir taş fedası! Rakip fedayı kabul etse bile taktik üstünlük ve hücum tamamen sende.`;
      alternative = "Konumdaki en parlak ve en keskin hamleyi buldun.";
    } else if (classification.key === "great") {
      reason = `${playedSan} bu kritik konumda avantajı koruyan veya oyunu kurtaran tek doğru hamleydi!`;
      alternative = "Diğer tüm seçenekler ciddi kayba yol açıyordu; harika görüş.";
    } else if (classification.key === "best") {
      reason = playedSan.includes("#")
        ? `${playedSan} ile oyunu şah-matla bitirdin!`
        : `${playedSan} bu konumdaki en doğru motor hamlesi; baskıyı ve konum dengesini en üst düzeyde tutuyor.`;
      alternative = "";
    } else if (classification.key === "good") {
      reason = `${playedSan} gayet oynanabilir sağlam bir hamle; sadece en keskin devam yoluna kıyasla ufak (${lossPawns} puan) bir fark var.`;
      alternative = bestSan && bestSan !== playedSan
        ? `Alternatif olarak ${bestSan} biraz daha aktif bir baskı kurabilirdi (yeşil ok).`
        : "";
    } else {
      if (mateAfter !== null && mateAfter < 0) {
        reason = `${playedSan} savunmayı düşürüyor ve rakibe ${Math.abs(mateAfter)} hamlede zorunlu mat fırsatı veriyor!`;
      } else if (mateBefore !== null && mateBefore > 0) {
        reason = `${playedSan} elindeki ${mateBefore} hamlelik zorunlu mat dizisini kaçırıyor.`;
      } else if (classification.key === "blunder") {
        reason = `${playedSan} ağır bir hata (${lossPawns} puan kayıp); taş kaybına veya rakibin yıkıcı bir taktik vurmasına izin veriyor.`;
      } else if (classification.key === "mistake") {
        reason = `${playedSan} konumun kontrolünü zayıflatıyor ve yaklaşık ${lossPawns} puanlık avantaj kaybına yol açıyor.`;
      } else {
        reason = `${playedSan} hafif bir pasiflik/hata (${lossPawns} puan fark); taşlarını daha etkili kullanabileceğin bir yol vardı.`;
      }

      if (bestSan && bestSan !== playedSan) {
        const extras = [];
        if (bestSan.includes("#")) extras.push("doğrudan mat eder");
        else {
          if (bestCaptures) extras.push("materyal kazanır");
          if (bestChecks) extras.push("şah çekerek tempoyu alır");
        }
        const detail = extras.length > 0 ? ` (${extras.join(" ve ")})` : "";
        alternative = `Bunun yerine ${bestSan}${detail} oynamalıydın. Tahtadaki yeşil ok bu hamleyi gösteriyor; istersen "Devamını Gör" ile motor dizisini izleyebilirsin.`;
      }
    }

    return { title, reason, alternative };
  }

  const api = {
    OPENING_LINES,
    detectOpeningFromUciList,
    decodeChessComTcn,
    parseChessComGameUrl,
    parseLichessGameUrl,
    classifyReviewedMove,
    computeAccuracy,
    formatEvalText,
    buildTurkishExplanation
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ChessReviewLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
