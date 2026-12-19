// hud.js — flight instruments: speed/altitude tapes, compass strip,
// artificial horizon, minimap, gauges for the cockpit, mission readouts.
"use strict";

const Hud = (() => {
  const clamp = Flight.clamp;

  function panel(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r || 12);
    ctx.fillStyle = "rgba(7,24,42,0.72)"; ctx.fill();
    ctx.strokeStyle = "rgba(140,205,255,0.55)"; ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function tape(ctx, x, y, h, value, step, label, unit, fmt) {
    panel(ctx, x, y, 92, h);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, 92, h, 12); ctx.clip();
    ctx.font = "600 15px system-ui"; ctx.textAlign = "left";
    const pxPer = h / (step * 6);
    const first = Math.floor((value - step * 3) / step) * step;
    for (let v = first; v < value + step * 3.5; v += step) {
      if (v < 0) continue;
      const ty = y + h / 2 - (v - value) * pxPer;
      ctx.strokeStyle = "rgba(190,225,255,0.7)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 62, ty); ctx.lineTo(x + 84, ty);
      ctx.stroke();
      ctx.fillStyle = "#cfe8ff";
      ctx.fillText(fmt(v), x + 8, ty + 5);
    }
    ctx.restore();
    // Current-value readout in an amber box in the middle.
    ctx.fillStyle = "#ffb52e";
    ctx.beginPath(); ctx.roundRect(x + 4, y + h / 2 - 17, 72, 34, 8); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 92, y + h / 2 - 13); ctx.lineTo(x + 92, y + h / 2 + 13);
    ctx.lineTo(x + 76, y + h / 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#0b2239"; ctx.font = "800 19px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(fmt(Math.round(value)), x + 40, y + h / 2 + 7);
    ctx.fillStyle = "rgba(7,24,42,0.85)";
    ctx.fillRect(x + 2, y + 2, 88, 24);
    ctx.fillStyle = "#9fd4f5"; ctx.font = "700 12px system-ui";
    ctx.fillText(label + " " + unit, x + 46, y + 19);
  }

  function compass(ctx, W, heading) {
    const w = Math.min(560, W * 0.46), x = W / 2 - w / 2, y = 14;
    panel(ctx, x, y, w, 46);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, 46, 12); ctx.clip();
    ctx.textAlign = "center";
    const names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S",
      225: "SW", 270: "W", 315: "NW" };
    for (let d = -90; d <= 90; d += 15) {
      const deg = ((Math.round(heading / 15) * 15 + d) % 360 + 360) % 360;
      const offset = ((deg - heading + 540) % 360) - 180;
      const tx = W / 2 + offset * (w / 150);
      ctx.strokeStyle = "#cfe8ff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tx, y + 30); ctx.lineTo(tx, y + 42);
      ctx.stroke();
      ctx.fillStyle = names[deg] ? "#ffd76a" : "#cfe8ff";
      ctx.font = names[deg] ? "800 17px system-ui" : "600 13px system-ui";
      ctx.fillText(names[deg] || String(Math.round(deg / 10)).padStart(2, "0"),
        tx, y + 24);
    }
    ctx.restore();
    ctx.fillStyle = "#ffb52e";
    ctx.beginPath();
    ctx.moveTo(W / 2 - 9, y + 46); ctx.lineTo(W / 2 + 9, y + 46);
    ctx.lineTo(W / 2, y + 58); ctx.closePath(); ctx.fill();
  }

  function horizon(ctx, W, H, plane) {
    const cx = W / 2, cy = H * 0.315, r = Math.min(W, H) * 0.07;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
    ctx.translate(cx, cy); ctx.rotate(-plane.roll);
    const pitchPx = plane.pitch * r * 1.5;
    ctx.fillStyle = "#3d8fd1"; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx,
      r * 3.2, r * 1.6);
    ctx.fillStyle = "#8a6238"; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (const a of [-20, -10, 10, 20]) {
      const ty = pitchPx - a * r * 0.026, len = a % 20 === 0 ? 34 : 20;
      ctx.beginPath(); ctx.moveTo(-len, ty); ctx.lineTo(len, ty); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(190,225,255,0.8)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    // Fixed aircraft symbol.
    ctx.strokeStyle = "#ffd23e"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy);
    ctx.lineTo(cx - r * 0.2, cy + 9);
    ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.2, cy + 9);
    ctx.stroke();
    ctx.fillStyle = "#ffd23e";
    ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, 7); ctx.fill();
  }

  function minimap(ctx, W, H, state) {
    const size = Math.min(196, H * 0.27), x = W - size - 18, y = H - size - 18;
    panel(ctx, x, y, size, size, 16);
    const scale = size / 5600;
    const mx = (wx) => x + size / 2 + wx * scale;
    const mz = (wz) => y + size / 2 + wz * scale;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, size, size, 16); ctx.clip();
    ctx.fillStyle = "#2c6e46"; ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#2f7fc4"; // lake
    ctx.beginPath(); ctx.ellipse(mx(2100), mz(-2300), 1050 * scale,
      1050 * scale, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#e8eef2"; ctx.lineWidth = 5; // runway
    ctx.beginPath(); ctx.moveTo(mx(0), mz(-950)); ctx.lineTo(mx(0), mz(950));
    ctx.stroke();
    for (const r of state.rings) {
      ctx.fillStyle = r.passed ? "#57e389"
        : r.index === state.nextRing ? "#ffd23e" : "#59d6ff";
      ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z),
        r.index === state.nextRing ? 7 : 5, 0, 7); ctx.fill();
      if (r.index === state.nextRing) {
        ctx.strokeStyle = "#fff3c4"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), 11, 0, 7); ctx.stroke();
      }
    }
    // Own ship: triangle pointing along heading.
    const p = state.plane;
    ctx.save();
    ctx.translate(mx(p.x), mz(p.z)); ctx.rotate(p.yaw);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 9); ctx.lineTo(0, 4);
    ctx.lineTo(-7, 9); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = "#cfe8ff"; ctx.font = "700 12px system-ui";
    ctx.textAlign = "left"; ctx.fillText("VALE MAP · N ↑", x + 12, y + 19);
  }

  function bar(ctx, x, y, w, frac, color, label) {
    ctx.fillStyle = "rgba(7,24,42,0.72)";
    ctx.beginPath(); ctx.roundRect(x, y, w, 20, 7); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, Math.max(0, (w - 4) * clamp(frac, 0, 1)), 16, 5);
    ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.font = "700 12px system-ui";
    ctx.textAlign = "left"; ctx.fillText(label, x + 8, y + 15);
  }

  function drawHud(ctx, state) {
    const { W, H } = Render.size();
    const p = state.plane;
    const knots = p.speed * 1.94;
    const feet = Math.max(0, (p.y - World.RUNWAY.y) * 3.28);
    compass(ctx, W, Flight.headingDeg(p));
    tape(ctx, 18, H * 0.30, H * 0.40, knots, 20, "SPEED", "kt",
      (v) => String(v));
    tape(ctx, W - 110, H * 0.30, H * 0.40, feet, 200, "ALTITUDE", "ft",
      (v) => v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(v));
    if (!state.cockpit) horizon(ctx, W, H, p);
    minimap(ctx, W, H, state);

    // Mission card, top-left.
    panel(ctx, 18, 14, 300, 96);
    ctx.textAlign = "left"; ctx.fillStyle = "#ffd76a";
    ctx.font = "800 17px system-ui";
    ctx.fillText(state.mission.name.toUpperCase(), 34, 40);
    ctx.fillStyle = "#ffffff"; ctx.font = "700 16px system-ui";
    const objective = state.nextRing < state.rings.length
      ? "Ring " + (state.nextRing + 1) + " of " + state.rings.length
      : "Return and land on runway 36";
    ctx.fillText("◎ " + objective, 34, 66);
    ctx.fillStyle = "#cfe8ff"; ctx.font = "600 15px system-ui";
    const mm = Math.floor(state.elapsed / 60), ss = Math.floor(state.elapsed % 60);
    ctx.fillText("Score " + state.score + "   ⏱ " + mm + ":"
      + String(ss).padStart(2, "0") + "   Combo ×" + state.combo, 34, 92);

    // Throttle / fuel / damage, bottom-left.
    bar(ctx, 18, H - 92, 210, p.throttle, "#ffb52e",
      "THROTTLE " + Math.round(p.throttle * 100) + "%");
    bar(ctx, 18, H - 64, 210, p.fuel / 100,
      p.fuel < 18 ? "#ff5147" : "#3ecf6e",
      "FUEL " + Math.round(p.fuel) + "%");
    bar(ctx, 18, H - 36, 210, 1 - p.damage / 100,
      p.damage > 55 ? "#ff5147" : "#59d6ff",
      "AIRFRAME " + Math.round(100 - p.damage) + "%");

    // Status lamps, bottom-centre.
    ctx.textAlign = "center"; ctx.font = "800 15px system-ui";
    const lamps = [
      ["GEAR " + (p.gear ? "DOWN" : "UP"), p.gear ? "#57e389" : "#8fb6d4"],
      ["FLAPS " + (p.flaps ? "SET" : "UP"), p.flaps ? "#ffd76a" : "#8fb6d4"],
      ["V/S " + (p.vy >= 0 ? "+" : "") + Math.round(p.vy * 3.28 * 60 / 10) * 10
        + " fpm", "#cfe8ff"],
    ];
    lamps.forEach(([text, color], i) => {
      const lx = W / 2 + (i - 1) * 168;
      panel(ctx, lx - 78, H - 44, 156, 32, 9);
      ctx.fillStyle = color; ctx.fillText(text, lx, H - 23);
    });

    if (p.stall && state.mode === "flying") {
      ctx.fillStyle = Math.sin(state.time * 10) > 0 ? "#ff5147" : "#ffb3ad";
      ctx.font = "900 34px system-ui";
      ctx.fillText("⚠ STALL — NOSE DOWN, ADD POWER", W / 2, H * 0.24);
    }
    if (p.fuel < 18 && p.fuel > 0 && state.mode === "flying") {
      ctx.fillStyle = "#ffb52e"; ctx.font = "800 21px system-ui";
      ctx.fillText("LOW FUEL — PLAN YOUR LANDING", W / 2, H * 0.285);
    }
    if (state.mode === "paused") {
      ctx.fillStyle = "rgba(4,16,30,0.55)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffffff"; ctx.font = "900 54px system-ui";
      ctx.fillText("PAUSED", W / 2, H / 2 - 12);
      ctx.font = "600 20px system-ui"; ctx.fillStyle = "#cfe8ff";
      ctx.fillText("P resume · C cockpit · R restart · M sound", W / 2, H / 2 + 30);
    }
  }

  // Round steam gauges drawn on the cockpit panel (render3d calls this).
  function drawGauges(ctx, W, H, plane, time) {
    const cy = H * 0.845, r = Math.min(W, H) * 0.072;
    const gauges = [
      { label: "AIRSPEED kt", frac: clamp(plane.speed * 1.94 / 260, 0, 1),
        text: String(Math.round(plane.speed * 1.94)) },
      { label: "ALTITUDE ft", frac: clamp((plane.y - 6) * 3.28 / 4000, 0, 1),
        text: String(Math.round(Math.max(0, (plane.y - 6) * 3.28))) },
      { label: "HEADING", frac: Flight.headingDeg(plane) / 360,
        text: String(Math.round(Flight.headingDeg(plane))).padStart(3, "0") + "°" },
      { label: "RPM ×100", frac: plane.throttle,
        text: String(Math.round(6 + plane.throttle * 19)) },
      { label: "FUEL %", frac: plane.fuel / 100,
        text: String(Math.round(plane.fuel)) },
    ];
    gauges.forEach((g, i) => {
      const cx = W / 2 + (i - 2) * r * 2.55;
      ctx.fillStyle = "#0a141f";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
      ctx.strokeStyle = "#7d97ad"; ctx.lineWidth = 3; ctx.stroke();
      for (let t = 0; t <= 10; t++) {
        const a = Math.PI * 0.75 + t / 10 * Math.PI * 1.5;
        ctx.strokeStyle = t >= 8 ? "#ff5147" : "#cfe8ff"; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
        ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
        ctx.stroke();
      }
      const a = Math.PI * 0.75 + g.frac * Math.PI * 1.5;
      ctx.strokeStyle = "#ffb52e"; ctx.lineWidth = 4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fill();
      ctx.textAlign = "center";
      ctx.font = "800 " + Math.round(r * 0.34) + "px system-ui";
      ctx.fillText(g.text, cx, cy + r * 0.52);
      ctx.fillStyle = "#9fd4f5";
      ctx.font = "700 " + Math.max(10, Math.round(r * 0.2)) + "px system-ui";
      ctx.fillText(g.label, cx, cy + r * 1.24);
    });
    // Annunciator lamps above the gauges.
    const lamps = [["GEAR", plane.gear, "#57e389"],
      ["FLAPS", plane.flaps, "#ffd76a"], ["STALL", plane.stall, "#ff5147"]];
    lamps.forEach(([label, on, color], i) => {
      const lx = W / 2 + (i - 1) * 118, ly = H * 0.735;
      ctx.fillStyle = on ? color : "#22303e";
      ctx.beginPath(); ctx.roundRect(lx - 50, ly - 14, 100, 28, 8); ctx.fill();
      ctx.fillStyle = on ? "#10202f" : "#5d7488";
      ctx.font = "800 14px system-ui"; ctx.textAlign = "center";
      ctx.fillText(label, lx, ly + 5);
    });
  }

  return { drawHud, drawGauges };
})();
