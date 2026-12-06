(function (root) {
  "use strict";

  function extractOpeningName(pgn) {
    if (typeof pgn !== "string") return "Bilinmeyen Açılış";
    const ecoUrlMatch = /\[ECOUrl\s+"https:\/\/www\.chess\.com\/openings\/([^"]+)"\]/i.exec(pgn);
    if (ecoUrlMatch) {
      return ecoUrlMatch[1].replace(/-/g, " ").split(/\s+\d/)[0].slice(0, 38);
    }
    const openingHeaderMatch = /\[Opening\s+"([^"]+)"\]/i.exec(pgn);
    if (openingHeaderMatch) {
      return openingHeaderMatch[1].slice(0, 38);
    }
    const ecoMatch = /\[ECO\s+"([^"]+)"\]/i.exec(pgn);
    return ecoMatch ? `ECO ${ecoMatch[1]}` : "Bilinmeyen Açılış";
  }

  function mapLichessPlayerResult(color, winner, status) {
    if (winner === color) return "win";
    if (!winner) return "agreed";
    switch (status) {
      case "mate":
        return "checkmated";
      case "outoftime":
        return "timeout";
      case "resign":
        return "resigned";
      case "timeout":
        return "abandoned";
      default:
        return "lose";
    }
  }

  function normalizeLichessGameForInsights(g) {
    if (!g || !g.players) return null;
    const wPlayer = g.players.white || {};
    const bPlayer = g.players.black || {};
    const wName =
      (wPlayer.user && wPlayer.user.name) ||
      (wPlayer.aiLevel ? `Stockfish ${wPlayer.aiLevel}` : "Anonim");
    const bName =
      (bPlayer.user && bPlayer.user.name) ||
      (bPlayer.aiLevel ? `Stockfish ${bPlayer.aiLevel}` : "Anonim");

    const openingFallback =
      g.opening && g.opening.name ? `[Opening "${g.opening.name}"]` : "";

    return {
      url: g.id ? `https://lichess.org/${g.id}` : "",
      time_class: g.speed || g.perf || "other",
      end_time: Math.floor((g.lastMoveAt || g.createdAt || 0) / 1000),
      white: {
        username: wName,
        rating: Number.isFinite(wPlayer.rating) ? wPlayer.rating : undefined,
        result: mapLichessPlayerResult("white", g.winner, g.status)
      },
      black: {
        username: bName,
        rating: Number.isFinite(bPlayer.rating) ? bPlayer.rating : undefined,
        result: mapLichessPlayerResult("black", g.winner, g.status)
      },
      pgn: g.pgn || openingFallback
    };
  }

  function classifyResult(resultStr) {
    if (resultStr === "win") return "win";
    if (
      ["checkmated", "timeout", "resigned", "abandoned", "lose"].includes(resultStr)
    ) {
      return "loss";
    }
    return "draw";
  }

  function formatLossReason(resultStr) {
    switch (resultStr) {
      case "checkmated": return "Mat Oldu";
      case "timeout": return "Süre Bitti";
      case "resigned": return "Terk Etti";
      case "abandoned": return "Bağlantı Koptu";
      default: return "Diğer";
    }
  }

  function computePlayerInsights(username, games) {
    const target = String(username || "").trim().toLowerCase();
    const summary = {
      total: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      asWhite: { total: 0, wins: 0, draws: 0, losses: 0 },
      asBlack: { total: 0, wins: 0, draws: 0, losses: 0 },
      byTimeClass: {},
      lossReasons: {},
      topOpenings: [],
      ratingHistory: [],
      recentGames: []
    };

    if (!Array.isArray(games) || !target) return summary;

    const openingMap = new Map();

    for (const g of games) {
      if (!g || !g.white || !g.black) continue;
      const wName = String(g.white.username || "").toLowerCase();
      const bName = String(g.black.username || "").toLowerCase();
      const isWhite = wName === target;
      const isBlack = bName === target;
      if (!isWhite && !isBlack) continue;

      const me = isWhite ? g.white : g.black;
      const opp = isWhite ? g.black : g.white;
      const outcome = classifyResult(me.result);

      summary.total++;
      if (outcome === "win") summary.wins++;
      else if (outcome === "loss") {
        summary.losses++;
        const reason = formatLossReason(me.result);
        summary.lossReasons[reason] = (summary.lossReasons[reason] || 0) + 1;
      } else {
        summary.draws++;
      }

      const colorBucket = isWhite ? summary.asWhite : summary.asBlack;
      colorBucket.total++;
      if (outcome === "win") colorBucket.wins++;
      else if (outcome === "loss") colorBucket.losses++;
      else colorBucket.draws++;

      const tc = g.time_class || "other";
      if (!summary.byTimeClass[tc]) {
        summary.byTimeClass[tc] = { total: 0, wins: 0, draws: 0, losses: 0 };
      }
      summary.byTimeClass[tc].total++;
      if (outcome === "win") summary.byTimeClass[tc].wins++;
      else if (outcome === "loss") summary.byTimeClass[tc].losses++;
      else summary.byTimeClass[tc].draws++;

      const opening = extractOpeningName(g.pgn);
      if (!openingMap.has(opening)) {
        openingMap.set(opening, { name: opening, total: 0, wins: 0, draws: 0, losses: 0 });
      }
      const op = openingMap.get(opening);
      op.total++;
      if (outcome === "win") op.wins++;
      else if (outcome === "loss") op.losses++;
      else op.draws++;

      if (Number.isFinite(me.rating)) {
        summary.ratingHistory.push({
          rating: me.rating,
          timeClass: tc,
          endTime: g.end_time || 0
        });
      }

      if (g.pgn) {
        summary.recentGames.push({
          url: g.url || "",
          pgn: g.pgn,
          white: g.white.username || "Beyaz",
          black: g.black.username || "Siyah",
          myColor: isWhite ? "w" : "b",
          myRating: me.rating || "?",
          oppName: opp.username || "Rakip",
          oppRating: opp.rating || "?",
          outcome,
          opening,
          timeClass: tc,
          endTime: g.end_time || 0
        });
      }
    }

    summary.topOpenings = Array.from(openingMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    summary.recentGames = summary.recentGames.slice(-20).reverse();

    return summary;
  }

  const api = {
    extractOpeningName,
    classifyResult,
    normalizeLichessGameForInsights,
    computePlayerInsights
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ChessInsightsLogic = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
