(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  // Crisp Staunton / Cburnett-inspired 45x45 vector chess piece templates
  function getPieceInnerSvg(typeLower, isWhite) {
    const fill = isWhite ? "#ffffff" : "#222225";
    const stroke = "#111113";
    const detail = isWhite ? "#111113" : "#e4e4e7";
    const sw = "1.6";

    switch (typeLower) {
      case "p":
        return `
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>
        `;
      case "r":
        return `
          <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
            <path d="M34 14l-3 3H14l-3-3"/>
            <path d="M31 17v12.5H14V17"/>
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
            <path d="M11 14h23" fill="none" stroke="${detail}" stroke-width="1.2"/>
            <path d="M14 29.5h17" fill="none" stroke="${detail}" stroke-width="1.2"/>
          </g>
        `;
      case "n":
        return `
          <g fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="${fill}"/>
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="${fill}"/>
            <circle cx="15" cy="15.5" r="1" fill="${detail}" stroke="none"/>
            <path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z" fill="${detail}" stroke="none"/>
            ${!isWhite ? `<path d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z" fill="${detail}" stroke="none" opacity="0.7"/>` : ""}
          </g>
        `;
      case "b":
        return `
          <g fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
            <g fill="${fill}">
              <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>
              <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
              <circle cx="22.5" cy="8" r="2.5"/>
            </g>
            <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="${detail}" stroke-width="1.4"/>
          </g>
        `;
      case "q":
        return `
          <g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="6" cy="12" r="2.3"/>
            <circle cx="14" cy="9" r="2.3"/>
            <circle cx="22.5" cy="8" r="2.3"/>
            <circle cx="31" cy="9" r="2.3"/>
            <circle cx="39" cy="12" r="2.3"/>
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
            <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
          </g>
        `;
      case "k":
        return `
          <g fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22.5 11.63V6M20 8h5" stroke="${stroke}" stroke-width="1.8"/>
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="${fill}"/>
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="${fill}"/>
            <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke="${detail}" stroke-width="1.3"/>
          </g>
        `;
      default:
        return "";
    }
  }

  function createPieceSvg(fenChar) {
    if (!fenChar) return null;
    const isWhite = fenChar >= "A" && fenChar <= "Z";
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 45 45");
    svg.setAttribute("class", "cb-piece-svg");
    svg.style.width = "88%";
    svg.style.height = "88%";
    svg.style.pointerEvents = "none";
    svg.style.filter = "drop-shadow(0 2px 2px rgba(0,0,0,0.32))";
    svg.innerHTML = getPieceInnerSvg(fenChar.toLowerCase(), isWhite);
    return svg;
  }

  // Seamless single-polygon arrow (no line+head neck overlap!)
  function createSeamlessArrow(squareToCenterFn, fromSq, toSq, isFlipped, opts = {}) {
    const start = squareToCenterFn(fromSq, isFlipped);
    const end = squareToCenterFn(toSq, isFlipped);
    if (!start || !end) return null;

    const color = opts.color || "#22c55e";
    const opacity = opts.opacity !== undefined ? opts.opacity : 0.88;
    const width = opts.width || 18;
    const dashed = opts.dash || null;

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;

    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("class", "cba-arrow-group");
    group.setAttribute("opacity", String(opacity));
    if (opts.filter) {
      group.setAttribute("filter", opts.filter);
    }

    // Check if knight move (2x1 squares = 200x100 in 800x800 space) and not dashed
    const absDx = Math.round(Math.abs(dx));
    const absDy = Math.round(Math.abs(dy));
    const isKnight = !dashed && ((absDx === 100 && absDy === 200) || (absDx === 200 && absDy === 100));

    if (isKnight) {
      // Draw L-shaped knight path: go along the 2-square axis first, then turn 90 deg toward target
      const corner = absDx === 200
        ? { x: end.x, y: start.y }
        : { x: start.x, y: end.y };

      const leg1Dx = corner.x - start.x;
      const leg1Dy = corner.y - start.y;
      const leg1Len = Math.hypot(leg1Dx, leg1Dy);
      const u1x = leg1Dx / leg1Len;
      const u1y = leg1Dy / leg1Len;

      const leg2Dx = end.x - corner.x;
      const leg2Dy = end.y - corner.y;
      const leg2Len = Math.hypot(leg2Dx, leg2Dy);
      const u2x = leg2Dx / leg2Len;
      const u2y = leg2Dy / leg2Len;

      const sX = start.x + u1x * 20;
      const sY = start.y + u1y * 20;
      const tipX = end.x - u2x * 8;
      const tipY = end.y - u2y * 8;
      const headLen = width * 2.15;
      const headW = width * 2.1;
      const neckX = tipX - u2x * headLen;
      const neckY = tipY - u2y * headLen;

      const path = document.createElementNS(SVG_NS, "polyline");
      path.setAttribute(
        "points",
        `${sX.toFixed(1)},${sY.toFixed(1)} ${corner.x.toFixed(1)},${corner.y.toFixed(1)} ${neckX.toFixed(1)},${neckY.toFixed(1)}`
      );
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", color);
      path.setAttribute("stroke-width", String(width));
      path.setAttribute("stroke-linecap", "butt");
      path.setAttribute("stroke-linejoin", "round");

      const p2x = -u2y;
      const p2y = u2x;
      const head = document.createElementNS(SVG_NS, "polygon");
      head.setAttribute(
        "points",
        `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(neckX + p2x * headW / 2).toFixed(1)},${(neckY + p2y * headW / 2).toFixed(1)} ${(neckX - p2x * headW / 2).toFixed(1)},${(neckY - p2y * headW / 2).toFixed(1)}`
      );
      head.setAttribute("fill", color);

      group.appendChild(path);
      group.appendChild(head);
      return group;
    }

    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    const startTrim = 22;
    const endTrim = 8;
    const headLen = width * 2.2;
    const headHalfW = width * 1.1;
    const halfShaft = width / 2;

    const sx = start.x + ux * startTrim;
    const sy = start.y + uy * startTrim;
    const tipX = end.x - ux * endTrim;
    const tipY = end.y - uy * endTrim;
    const neckX = tipX - ux * headLen;
    const neckY = tipY - uy * headLen;

    if (dashed) {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", sx.toFixed(1));
      line.setAttribute("y1", sy.toFixed(1));
      line.setAttribute("x2", neckX.toFixed(1));
      line.setAttribute("y2", neckY.toFixed(1));
      line.setAttribute("stroke", color);
      line.setAttribute("stroke-width", String(width));
      line.setAttribute("stroke-linecap", "butt");
      line.setAttribute("stroke-dasharray", dashed);

      const head = document.createElementNS(SVG_NS, "polygon");
      head.setAttribute(
        "points",
        `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(neckX + px * headHalfW).toFixed(1)},${(neckY + py * headHalfW).toFixed(1)} ${(neckX - px * headHalfW).toFixed(1)},${(neckY - py * headHalfW).toFixed(1)}`
      );
      head.setAttribute("fill", color);

      group.appendChild(line);
      group.appendChild(head);
      return group;
    }

    // Single seamless polygon for solid arrows -> zero overlap seam!
    const pts = [
      [sx + px * halfShaft, sy + py * halfShaft],
      [neckX + px * halfShaft, neckY + py * halfShaft],
      [neckX + px * headHalfW, neckY + py * headHalfW],
      [tipX, tipY],
      [neckX - px * headHalfW, neckY - py * headHalfW],
      [neckX - px * halfShaft, neckY - py * halfShaft],
      [sx - px * halfShaft, sy - py * halfShaft]
    ]
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");

    const poly = document.createElementNS(SVG_NS, "polygon");
    poly.setAttribute("points", pts);
    poly.setAttribute("fill", color);
    group.appendChild(poly);
    return group;
  }

  // Synthesized Web Audio Chess Sounds (no external files required)
  const SoundFX = {
    muted: false,
    _ctx: null,
    _getCtx() {
      if (this.muted || typeof AudioContext === "undefined") return null;
      if (!this._ctx) this._ctx = new AudioContext();
      if (this._ctx.state === "suspended") this._ctx.resume().catch(() => {});
      return this._ctx;
    },
    play(type = "move") {
      const ctx = this._getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const tone = (freq, dur, gainVal = 0.12, wave = "triangle", delay = 0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), now + delay + dur);
        gain.gain.setValueAtTime(gainVal, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur);
      };

      if (type === "capture") {
        tone(190, 0.08, 0.18, "sawtooth", 0);
        tone(120, 0.09, 0.16, "triangle", 0.02);
      } else if (type === "check") {
        tone(520, 0.11, 0.14, "sine", 0);
        tone(680, 0.14, 0.12, "sine", 0.06);
      } else if (type === "success") {
        tone(523.25, 0.12, 0.12, "sine", 0);
        tone(659.25, 0.15, 0.12, "sine", 0.09);
        tone(783.99, 0.22, 0.14, "sine", 0.18);
      } else if (type === "error") {
        tone(220, 0.14, 0.14, "sawtooth", 0);
        tone(165, 0.18, 0.14, "sawtooth", 0.09);
      } else {
        tone(240, 0.065, 0.15, "triangle", 0);
      }
    }
  };

  function computeMaterialSummary(fen) {
    const startCounts = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
    const values = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const current = { P: 0, N: 0, B: 0, R: 0, Q: 0, p: 0, n: 0, b: 0, r: 0, q: 0 };

    const placement = String(fen || "").split(" ")[0] || "";
    for (const ch of placement) {
      if (current[ch] !== undefined) current[ch]++;
    }

    let whiteScore = 0;
    let blackScore = 0;
    for (const k of ["P", "N", "B", "R", "Q"]) {
      whiteScore += current[k] * values[k.toLowerCase()];
    }
    for (const k of ["p", "n", "b", "r", "q"]) {
      blackScore += current[k] * values[k];
    }

    // Captured by White = missing black pieces
    const capturedByWhite = [];
    for (const k of ["q", "r", "b", "n", "p"]) {
      const missing = Math.max(0, startCounts[k] - current[k]);
      for (let i = 0; i < missing; i++) capturedByWhite.push(k);
    }

    // Captured by Black = missing white pieces
    const capturedByBlack = [];
    for (const k of ["Q", "R", "B", "N", "P"]) {
      const missing = Math.max(0, startCounts[k] - current[k]);
      for (let i = 0; i < missing; i++) capturedByBlack.push(k);
    }

    return {
      diff: whiteScore - blackScore,
      capturedByWhite,
      capturedByBlack
    };
  }

  const api = {
    getPieceInnerSvg,
    createPieceSvg,
    createSeamlessArrow,
    SoundFX,
    computeMaterialDiff: computeMaterialSummary
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.ChessBoardUi = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
