// render3d.js — software 3D renderer: projected terrain mesh, runway,
// glowing rings, scatter, the aircraft (chase view) and the cockpit.
"use strict";

const Render = (() => {
  let W = 0, H = 0, focal = 0;
  let cam = null; // {x,y,z, fx,fy,fz, rx,ry,rz, ux,uy,uz}

  function resize(canvas) {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
    focal = H * 1.05;
  }

  function setCamera(plane, cockpit) {
    const back = cockpit ? 0 : 30, up = cockpit ? 2.2 : 10;
    const sx = Math.sin(plane.yaw), cz = Math.cos(plane.yaw);
    const pitch = plane.pitch * (cockpit ? 1 : 0.62);
    const roll = plane.roll * (cockpit ? 1 : 0.55);
    const fx = sx * Math.cos(pitch), fy = Math.sin(pitch),
      fz = -cz * Math.cos(pitch);
    // Right/up before roll, then rotate them around the forward axis.
    let rx = cz, ry = 0, rz = sx;
    let ux = -sx * Math.sin(pitch), uy = Math.cos(pitch),
      uz = cz * Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = [rx * cr + ux * sr, ry * cr + uy * sr, rz * cr + uz * sr];
    const u2 = [ux * cr - rx * sr, uy * cr - ry * sr, uz * cr - rz * sr];
    cam = {
      x: plane.x - sx * back, y: plane.y + up, z: plane.z + cz * back,
      fx, fy, fz, rx: r2[0], ry: r2[1], rz: r2[2],
      ux: u2[0], uy: u2[1], uz: u2[2],
    };
  }

  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cx = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
    const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (depth < 4) return null;
    return { x: W / 2 + cx / depth * focal, y: H / 2 - cy / depth * focal,
      depth, scale: focal / depth };
  }

  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t];
  }
  function rgb(c) {
    return "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")";
  }

  function drawSky(ctx, mission, plane) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mission.sky[0]);
    g.addColorStop(0.55, mission.sky[1]);
    g.addColorStop(0.72, mission.sky[2]);
    g.addColorStop(1, mission.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Sun disc placed by heading so it sweeps as you turn.
    const sunYaw = -0.7, sunPitch = 0.38 * mission.sun + 0.08;
    const sp = project(cam.x + Math.sin(sunYaw) * 9000,
      cam.y + Math.tan(sunPitch) * 9000, cam.z - Math.cos(sunYaw) * 9000);
    if (sp) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 190);
      glow.addColorStop(0, "rgba(255,246,200,0.95)");
      glow.addColorStop(0.18, "rgba(255,226,150,0.55)");
      glow.addColorStop(1, "rgba(255,226,150,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(sp.x - 190, sp.y - 190, 380, 380);
      ctx.fillStyle = "#fff8dc";
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 30, 0, 7); ctx.fill();
    }
    // Puffy billboard clouds at fixed valley anchors.
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996, r = 1400 + (i % 7) * 620;
      const p = project(Math.cos(a) * r, 620 + (i % 5) * 90, Math.sin(a) * r);
      if (!p || p.depth > 7000) continue;
      const s = Math.min(150, p.scale * 130);
      for (const [ox, oy, orr] of [[0, 0, 1], [-0.8, 0.16, 0.72],
          [0.85, 0.14, 0.78], [0.1, -0.3, 0.66]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, s * orr, s * orr * 0.42,
          0, 0, 7);
        ctx.fill();
      }
    }
  }

  function biomeColor(x, z, h, slope) {
    if (h < World.WATER_Y) return [38, 110, 178];
    if (h < 8) return [216, 196, 138];                       // shore sand
    if (h > 560) return [240, 246, 252];                     // snow caps
    if (h > 330 || slope > 0.62) return [116, 108, 100];    // rock faces
    if (h > 150) return [86, 122, 78];                       // alpine pasture
    if (h > 95) return [74, 116, 72];                        // pine slopes
    const field = World.hash2(Math.floor(x / 420), Math.floor(z / 420));
    if (field > 0.78) return [214, 178, 84];                 // wheat
    if (field > 0.6) return [128, 178, 82];                  // meadow
    if (field > 0.42) return [92, 158, 74];                  // pasture
    return [70, 138, 66];                                    // deep green
  }

  function drawTerrain(ctx, mission) {
    const cell = 150, half = 26;
    const cx0 = Math.round(cam.x / cell) * cell;
    const cz0 = Math.round(cam.z / cell) * cell;
    const quads = [];
    for (let i = -half; i < half; i++) {
      for (let j = -half; j < half; j++) {
        const x = cx0 + i * cell, z = cz0 + j * cell;
        const corners = [[x, z], [x + cell, z], [x + cell, z + cell],
          [x, z + cell]];
        const pts = [], hs = [];
        let ok = true, depthSum = 0;
        for (const [px, pz] of corners) {
          const h = Math.max(World.terrainHeight(px, pz), World.WATER_Y);
          hs.push(h);
          const p = project(px, h, pz);
          if (!p) { ok = false; break; }
          pts.push(p); depthSum += p.depth;
        }
        if (!ok) continue;
        const depth = depthSum / 4;
        if (depth > 6800) continue;
        const midH = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
        const slope = Math.max(Math.abs(hs[1] - hs[0]),
          Math.abs(hs[3] - hs[0])) / cell;
        let col = biomeColor(x + cell / 2, z + cell / 2, midH, slope);
        const shade = 0.82 + Math.min(0.3, slope * 0.5)
          + ((hs[1] - hs[0]) / cell) * 0.35;
        col = col.map((v) => Math.max(0, Math.min(255, v * shade)));
        const fogT = Math.min(0.62, Math.max(0, (depth - 1100) / 6200));
        col = mix(col, mission.fog, fogT);
        quads.push({ pts, depth, col });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) {
      ctx.fillStyle = rgb(q.col);
      ctx.strokeStyle = rgb(q.col); ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(q.pts[0].x, q.pts[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(q.pts[k].x, q.pts[k].y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function quadOnGround(ctx, x0, z0, x1, z1, y, fill) {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
      .map(([x, z]) => project(x, y, z));
    if (pts.some((p) => !p)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath(); ctx.fill();
  }

  function drawRunway(ctx) {
    const R = World.RUNWAY, y = R.y + 0.35;
    // Apron, asphalt strip, threshold bars, centreline dashes, numbers glow.
    quadOnGround(ctx, -120, R.z0 - 60, 120, R.z1 + 60, y - 0.15, "#8d99a4");
    quadOnGround(ctx, -R.halfWidth, R.z0, R.halfWidth, R.z1, y, "#39424c");
    for (let z = R.z0 + 70; z < R.z1 - 60; z += 130) {
      quadOnGround(ctx, -2.2, z, 2.2, z + 62, y + 0.12, "#f4f8ff");
    }
    for (const end of [R.z0 + 26, R.z1 - 66]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        quadOnGround(ctx, i * 8 - 2.4, end, i * 8 + 2.4, end + 40,
          y + 0.12, "#ffffff");
      }
    }
    // Edge lights: amber dots guiding the eye down the strip.
    for (let z = R.z0; z <= R.z1; z += 120) {
      for (const side of [-R.halfWidth - 4, R.halfWidth + 4]) {
        const p = project(side, y + 1.2, z);
        if (!p) continue;
        ctx.fillStyle = "#ffcf5a";
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 1.1), 0, 7); ctx.fill();
      }
    }
    // Hangars and tower beside the apron.
    drawBuilding(ctx, -150, 420, 90, 26, 60, "#b8543f", "#7c3826");
    drawBuilding(ctx, -155, 240, 80, 22, 54, "#4f7fa8", "#33536e");
    drawBuilding(ctx, 140, 560, 34, 58, 34, "#d8e2ea", "#8fa5b5");
  }

  function drawBuilding(ctx, x, z, w, h, d, wall, roof) {
    const y = World.RUNWAY.y;
    const face = (pts, fill) => {
      const ps = pts.map(([px, py, pz]) => project(px, py, pz));
      if (ps.some((p) => !p)) return;
      ctx.fillStyle = fill; ctx.beginPath();
      ctx.moveTo(ps[0].x, ps[0].y);
      for (let k = 1; k < ps.length; k++) ctx.lineTo(ps[k].x, ps[k].y);
      ctx.closePath(); ctx.fill();
    };
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    face([[x0, y, z1], [x1, y, z1], [x1, y + h, z1], [x0, y + h, z1]], wall);
    face([[x1, y, z0], [x1, y, z1], [x1, y + h, z1], [x1, y + h, z0]], wall);
    face([[x0, y + h, z0], [x1, y + h, z0], [x1, y + h, z1],
      [x0, y + h, z1]], roof);
  }

  function drawScatter(ctx) {
    const items = World.scatterAround(cam.x, cam.z)
      .map((it) => ({ it, p: project(it.x, it.y, it.z) }))
      .filter((e) => e.p && e.p.depth < 3200)
      .sort((a, b) => b.p.depth - a.p.depth);
    for (const { it, p } of items) {
      const s = p.scale * it.size;
      if (it.kind === "tree") {
        const hgt = 17 * s;
        if (hgt < 2) continue;
        ctx.fillStyle = "#5a4230";
        ctx.fillRect(p.x - s, p.y - hgt * 0.25, 2 * s, hgt * 0.25);
        ctx.fillStyle = it.seed > 0.7 ? "#2e6b34" : "#3c7f3a";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hgt);
        ctx.lineTo(p.x - 6.5 * s, p.y - hgt * 0.18);
        ctx.lineTo(p.x + 6.5 * s, p.y - hgt * 0.18);
        ctx.closePath(); ctx.fill();
      } else {
        const w = 26 * s, hgt = 13 * s;
        if (w < 3) continue;
        ctx.fillStyle = "#e8ddc8";
        ctx.fillRect(p.x - w / 2, p.y - hgt, w, hgt);
        ctx.fillStyle = "#a64b38";
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.58, p.y - hgt);
        ctx.lineTo(p.x, p.y - hgt * 1.65);
        ctx.lineTo(p.x + w * 0.58, p.y - hgt);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawRings(ctx, rings, nextIndex, time) {
    const sorted = rings
      .map((r) => ({ r, p: project(r.x, r.y, r.z) }))
      .filter((e) => e.p)
      .sort((a, b) => b.p.depth - a.p.depth);
    for (const { r, p } of sorted) {
      const isNext = r.index === nextIndex;
      // Light pillar so the course reads from across the valley.
      const foot = project(r.x, World.terrainHeight(r.x, r.z), r.z);
      if (foot && isNext) {
        ctx.strokeStyle = "rgba(255,205,70,0.35)";
        ctx.lineWidth = Math.max(2, p.scale * 3);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(foot.x, foot.y);
        ctx.stroke();
      }
      const pulse = isNext ? 1 + Math.sin(time * 4) * 0.035 : 1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 2;
        // Ring plane: horizontal axis perpendicular to normal, plus up.
        const px = r.x + (-r.nz) * Math.cos(a) * r.radius * pulse;
        const pz = r.z + (r.nx) * Math.cos(a) * r.radius * pulse;
        const py = r.y + Math.sin(a) * r.radius * pulse;
        const q = project(px, py, pz);
        if (!q) { started = false; continue; }
        if (!started) { ctx.moveTo(q.x, q.y); started = true; }
        else ctx.lineTo(q.x, q.y);
      }
      ctx.strokeStyle = r.passed ? "rgba(90,230,140,0.5)"
        : isNext ? "#ffd23e" : "rgba(80,210,255,0.75)";
      ctx.lineWidth = Math.max(2, Math.min(16, p.scale * 4.2));
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = isNext ? 18 : 6;
      ctx.stroke(); ctx.shadowBlur = 0;
      if (isNext && p.depth > 260) {
        ctx.fillStyle = "#fff3c4";
        ctx.font = "800 " + Math.max(15, Math.min(30, p.scale * 9))
          + "px system-ui";
        ctx.textAlign = "center";
        ctx.fillText("▼ " + Math.round(p.depth) + " m", p.x,
          p.y - r.radius * p.scale - 14);
      }
    }
  }

  // The Vale Runner herself, drawn as a shaded vector aircraft from behind,
  // banking with roll, prop blur spinning, nav lights blinking.
  function drawAircraft(ctx, plane, time) {
    const cx = W / 2, cy = H * 0.68;
    const s = Math.min(W, H) / 940;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.72);
    ctx.scale(s, s);
    // Ground shadow hint is in the terrain pass; here: wings first.
    const wing = ctx.createLinearGradient(-260, 0, 260, 0);
    wing.addColorStop(0, "#c23324"); wing.addColorStop(0.38, "#d8402f");
    wing.addColorStop(0.5, "#f6f8f9"); wing.addColorStop(0.62, "#d8402f");
    wing.addColorStop(1, "#c23324");
    ctx.fillStyle = wing;
    ctx.beginPath(); // main wing with tapered tips
    ctx.moveTo(-258, 26); ctx.lineTo(-70, -6); ctx.lineTo(70, -6);
    ctx.lineTo(258, 26); ctx.lineTo(246, 44); ctx.lineTo(60, 26);
    ctx.lineTo(-60, 26); ctx.lineTo(-246, 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#a92e22"; // aileron stripes
    ctx.fillRect(-252, 30, 120, 7); ctx.fillRect(132, 30, 120, 7);
    // Tailplane and fin.
    ctx.fillStyle = "#e8edf0";
    ctx.beginPath();
    ctx.moveTo(-96, 118); ctx.lineTo(96, 118); ctx.lineTo(82, 136);
    ctx.lineTo(-82, 136); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c93b2e";
    ctx.beginPath();
    ctx.moveTo(-7, 62); ctx.lineTo(0, 6); ctx.lineTo(9, 62);
    ctx.lineTo(14, 132); ctx.lineTo(-14, 132); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 17px system-ui"; ctx.textAlign = "center";
    ctx.fillText("VR", 0, 96);
    // Fuselage: shaded teardrop toward the viewer.
    const body = ctx.createLinearGradient(-46, 0, 46, 0);
    body.addColorStop(0, "#9fb2bf"); body.addColorStop(0.35, "#ffffff");
    body.addColorStop(0.62, "#eef3f6"); body.addColorStop(1, "#8ba0ae");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -118);
    ctx.bezierCurveTo(40, -96, 47, -30, 38, 44);
    ctx.bezierCurveTo(30, 104, 16, 138, 0, 142);
    ctx.bezierCurveTo(-16, 138, -30, 104, -38, 44);
    ctx.bezierCurveTo(-47, -30, -40, -96, 0, -118);
    ctx.fill();
    ctx.fillStyle = "#c93b2e"; // cheatline
    ctx.beginPath();
    ctx.moveTo(-40, 8); ctx.quadraticCurveTo(0, 26, 40, 8);
    ctx.lineTo(38, 30); ctx.quadraticCurveTo(0, 48, -38, 30);
    ctx.closePath(); ctx.fill();
    // Canopy glass with sky reflection.
    const glass = ctx.createLinearGradient(0, -104, 0, -18);
    glass.addColorStop(0, "#bfe6ff"); glass.addColorStop(0.5, "#2c6ea8");
    glass.addColorStop(1, "#123d63");
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(0, -104);
    ctx.bezierCurveTo(27, -88, 31, -44, 24, -14);
    ctx.quadraticCurveTo(0, -2, -24, -14);
    ctx.bezierCurveTo(-31, -44, -27, -88, 0, -104);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath(); ctx.ellipse(-11, -72, 6, 20, 0.35, 0, 7); ctx.fill();
    // Prop blur disc at the nose.
    ctx.fillStyle = "rgba(30,40,50,0.20)";
    ctx.beginPath(); ctx.ellipse(0, -120, 88, 13, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(30,40,50,0.35)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -120, 88, 13, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = "#26313a";
    ctx.beginPath(); ctx.ellipse(0, -118, 11, 8, 0, 0, 7); ctx.fill();
    // Landing gear legs and wheels when down.
    if (plane.gear) {
      ctx.strokeStyle = "#39434c"; ctx.lineWidth = 7;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * 34, 44);
        ctx.lineTo(side * 62, 96); ctx.stroke();
        ctx.fillStyle = "#14181c";
        ctx.beginPath(); ctx.ellipse(side * 64, 104, 11, 16, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = "#c8d2da";
        ctx.beginPath(); ctx.arc(side * 64, 104, 5, 0, 7); ctx.fill();
      }
    }
    // Blinking nav lights: red port, green starboard, white strobe.
    const blink = Math.sin(time * 6) > 0.4;
    ctx.fillStyle = "#ff3b30";
    ctx.beginPath(); ctx.arc(-254, 34, 7, 0, 7); ctx.fill();
    ctx.fillStyle = "#2ee66b";
    ctx.beginPath(); ctx.arc(254, 34, 7, 0, 7); ctx.fill();
    if (blink) {
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath(); ctx.arc(0, 140, 6, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // Cockpit: glareshield, lit gauges, yoke and window pillars over the view.
  function drawCockpit(ctx, plane, time) {
    const dashY = H * 0.70;
    // Window pillars and roof.
    ctx.fillStyle = "#1d2733";
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(W * 0.16, 0); ctx.lineTo(W * 0.07, dashY);
    ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W * 0.84, 0); ctx.lineTo(W * 0.93, dashY);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, W, H * 0.055);
    // Nose cowling ahead.
    ctx.fillStyle = "#c93b2e";
    ctx.beginPath();
    ctx.moveTo(W * 0.40, dashY + 6); ctx.quadraticCurveTo(W / 2, dashY - H * 0.075,
      W * 0.60, dashY + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(30,40,50,0.22)";
    ctx.beginPath();
    ctx.ellipse(W / 2, dashY - H * 0.062, W * 0.085, 9, 0, 0, 7); ctx.fill();
    // Instrument panel.
    const panel = ctx.createLinearGradient(0, dashY, 0, H);
    panel.addColorStop(0, "#2b3745"); panel.addColorStop(1, "#141c26");
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.moveTo(W * 0.05, H); ctx.lineTo(W * 0.09, dashY);
    ctx.quadraticCurveTo(W / 2, dashY - H * 0.045, W * 0.91, dashY);
    ctx.lineTo(W * 0.95, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#54687c"; ctx.lineWidth = 2; ctx.stroke();
    Hud.drawGauges(ctx, W, H, plane, time);
    // Yoke that moves with roll and pitch.
    const yx = W / 2 + plane.roll * 26, yy = H * 0.94 - plane.pitch * 40;
    ctx.strokeStyle = "#0d1218"; ctx.lineWidth = 13; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(yx, yy); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(yx - 74, yy - 16); ctx.quadraticCurveTo(yx, yy + 26, yx + 74, yy - 16);
    ctx.stroke();
    ctx.fillStyle = "#ffd23e";
    ctx.beginPath(); ctx.arc(yx, yy + 2, 9, 0, 7); ctx.fill();
  }

  function drawScene(ctx, state) {
    setCamera(state.plane, state.cockpit);
    drawSky(ctx, state.mission, state.plane);
    drawTerrain(ctx, state.mission);
    drawRunway(ctx);
    drawScatter(ctx);
    drawRings(ctx, state.rings, state.nextRing, state.time);
    if (state.cockpit) drawCockpit(ctx, state.plane, state.time);
    else if (!state.hideAircraft) drawAircraft(ctx, state.plane, state.time);
  }

  return { resize, drawScene, project,
    size: () => ({ W, H }) };
})();
