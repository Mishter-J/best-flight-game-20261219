// main.js — Aurora Vale: Ring Runner. Game state, input, missions,
// ring scoring, landing judgement and the main loop.
"use strict";

(() => {
  const canvas = document.getElementById("sky");
  const ctx = canvas.getContext("2d");
  const menuEl = document.getElementById("menu");
  const bannerEl = document.getElementById("banner");
  const params = new URLSearchParams(location.search);
  const shot = params.get("shot");

  const state = {
    mode: "menu", missionIndex: 0, mission: World.MISSIONS[0],
    plane: null, rings: [], nextRing: 0, score: 0, combo: 1,
    elapsed: 0, time: 0, cockpit: false, hideAircraft: false,
    prevRingSide: null, landed: false, bannerUntil: 0,
  };

  function reset(missionIndex) {
    state.missionIndex = missionIndex;
    state.mission = World.MISSIONS[missionIndex];
    state.plane = Flight.newPlane(state.mission);
    state.rings = World.makeRings(state.mission.altScale);
    state.nextRing = 0;
    state.score = 0; state.combo = 1; state.elapsed = 0;
    state.prevRingSide = null; state.landed = false;
  }
  reset(0);

  function banner(big, small, seconds) {
    bannerEl.innerHTML = "<div class='big'>" + big + "</div>"
      + (small ? "<div class='small'>" + small + "</div>" : "");
    state.bannerUntil = state.time + (seconds || 2.6);
  }

  function startFlight() {
    reset(state.missionIndex);
    state.mode = "flying";
    state.cockpit = false;
    menuEl.classList.add("hidden");
    Sound.start();
    banner("RUNWAY 36 — CLEARED FOR TAKEOFF",
      "Shift for full throttle · rotate at 100 kt · gear up with G", 3.4);
  }

  // ---- input -------------------------------------------------------------
  const keys = new Set();
  const mouse = { x: 0, y: 0, active: false };
  addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]
        .includes(e.key)) e.preventDefault();
    const k = e.key.toLowerCase();
    keys.add(k);
    if (e.repeat) return;
    if (k === "enter" && state.mode !== "flying") startFlight();
    if (k === "r" && state.mode !== "menu") startFlight();
    if (k === "c" && state.mode === "flying") {
      state.cockpit = !state.cockpit;
      banner(state.cockpit ? "COCKPIT VIEW" : "CHASE VIEW", "", 1.1);
    }
    if ((k === "p" || k === "escape") && state.mode === "flying") {
      state.mode = "paused";
    } else if (k === "p" && state.mode === "paused") {
      state.mode = "flying";
    }
    if (k === "g" && state.mode === "flying" && !state.plane.onGround) {
      state.plane.gear = !state.plane.gear;
      Sound.chime(state.plane.gear ? 520 : 380);
    }
    if (k === "f" && state.mode === "flying") {
      state.plane.flaps = !state.plane.flaps;
      Sound.chime(state.plane.flaps ? 660 : 440);
    }
    if (k === "m") banner(Sound.toggleMute() ? "SOUND OFF" : "SOUND ON", "", 1.1);
    if (state.mode === "menu" && ["1", "2", "3"].includes(k)) {
      pickMission(Number(k) - 1);
    }
  });
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener("mousemove", (e) => {
    mouse.x = (e.clientX / innerWidth - 0.5) * 2;
    mouse.y = (e.clientY / innerHeight - 0.5) * 2;
    mouse.active = true;
  });
  canvas.addEventListener("mouseleave", () => { mouse.active = false; });
  canvas.addEventListener("wheel", (e) => {
    if (state.mode === "flying") {
      state.plane.throttle = Flight.clamp(
        state.plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
    }
  }, { passive: true });

  function readInput() {
    const input = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0,
      brake: false };
    if (keys.has("w") || keys.has("arrowup")) input.pitch += 1;
    if (keys.has("s") || keys.has("arrowdown")) input.pitch -= 1;
    if (keys.has("a") || keys.has("arrowleft")) input.roll -= 1;
    if (keys.has("d") || keys.has("arrowright")) input.roll += 1;
    if (keys.has("q")) input.rudder -= 1;
    if (keys.has("e")) input.rudder += 1;
    if (keys.has("shift") || keys.has("pageup") || keys.has("=")) {
      input.throttleDelta += 1;
    }
    if (keys.has("control") || keys.has("pagedown") || keys.has("-")) {
      input.throttleDelta -= 1;
    }
    if (keys.has(" ")) input.brake = true;
    if (mouse.active && Math.abs(mouse.x) + Math.abs(mouse.y) > 0.22) {
      input.roll += Flight.clamp(mouse.x * 1.15, -1, 1);
      input.pitch += Flight.clamp(-mouse.y * 0.95, -1, 1);
    }
    input.pitch = Flight.clamp(input.pitch, -1, 1);
    input.roll = Flight.clamp(input.roll, -1, 1);
    return input;
  }

  // ---- mission logic -----------------------------------------------------
  function checkRing() {
    if (state.nextRing >= state.rings.length) return;
    const r = state.rings[state.nextRing];
    const p = state.plane;
    const side = (p.x - r.x) * r.nx + (p.z - r.z) * r.nz;
    if (state.prevRingSide !== null
        && Math.sign(side) !== Math.sign(state.prevRingSide)
        && Math.abs(side) < 90) {
      const lateral = (p.x - r.x) * (-r.nz) + (p.z - r.z) * r.nx;
      const offset = Math.hypot(lateral, p.y - r.y);
      if (offset < r.radius) {
        r.passed = true;
        const gained = 400 + state.combo * 100
          + Math.round((1 - offset / r.radius) * 200);
        state.score += gained;
        banner("◎ RING " + (state.nextRing + 1) + " — +" + gained,
          offset < 18 ? "Dead centre! Combo ×" + (state.combo + 1)
            : "Clean through · combo ×" + (state.combo + 1), 2.2);
        state.combo = Math.min(8, state.combo + 1);
        state.nextRing++;
        Sound.chime(740 + state.combo * 60);
        if (state.nextRing >= state.rings.length) {
          banner("ALL RINGS CLEAR!", "Bring her home — land on runway 36", 3.4);
        }
      } else if (offset < r.radius * 2.4) {
        state.combo = 1;
        banner("MISSED THE RING", "Circle back and thread it cleanly", 2.2);
        Sound.chime(220);
      }
    }
    state.prevRingSide = side;
  }

  function handleEvents(events) {
    for (const ev of events) {
      if (ev === "liftoff") {
        banner("AIRBORNE", "Gear up (G) · follow the gold ring", 2.2);
        Sound.chime(590);
      } else if (ev === "touchdown") {
        const sink = state.plane.touchdown.sink;
        state.landed = true;
        banner(sink < 2 ? "GREASER! BUTTER-SMOOTH TOUCHDOWN"
            : sink < 4.5 ? "TOUCHDOWN" : "HEAVY TOUCHDOWN",
          "Brake with Space · stop on the runway", 2.6);
        Sound.thud();
      } else if (ev === "crash") {
        state.mode = "crashed";
        banner("✕ CRASHED IN THE VALE",
          "Score " + state.score + " · press R to fly again", 99);
        Sound.thud();
      } else if (ev === "stopped") {
        if (state.nextRing >= state.rings.length && state.landed) {
          const timeBonus = Math.max(0,
            Math.round((state.mission.par - state.elapsed) * 8));
          const fuelBonus = Math.round(state.plane.fuel * 6);
          state.score += timeBonus + fuelBonus;
          state.mode = "complete";
          banner("🏆 MISSION COMPLETE — " + state.score + " PTS",
            "Time bonus +" + timeBonus + " · fuel bonus +" + fuelBonus
            + " · press Enter to fly again", 99);
          Sound.chime(1046);
        } else if (state.landed) {
          banner("BACK ON THE GROUND",
            "Rings remain — throttle up and take off again", 3);
          state.plane.airborneTime = 0; state.landed = false;
        }
      }
    }
  }

  // ---- menu backdrop: a slow scenic circuit of the valley ----------------
  function menuBackdrop(dt) {
    const p = state.plane;
    const a = state.time * 0.045 + 2.4;
    p.x = Math.cos(a) * 1650; p.z = Math.sin(a) * 1650;
    p.y = 360 + Math.sin(state.time * 0.3) * 26;
    p.yaw = Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI;
    p.pitch = 0.03; p.roll = 0.34; p.speed = 96; p.throttle = 0.72;
    p.gear = false;
  }

  // ---- screenshot staging (?shot=cover|cockpit|menu|sunset) --------------
  function stageShot(name) {
    const p = state.plane;
    state.time = 2.0;
    if (name === "menu") {
      state.mode = "menu";
      Object.assign(p, { x: -1250, y: 390, z: 1250, yaw: 0.72, pitch: 0.02,
        roll: 0.3, speed: 96, throttle: 0.72, gear: false, onGround: false });
      return;
    }
    menuEl.classList.add("hidden");
    state.mode = "flying";
    if (name === "cover") {
      Object.assign(p, { x: 360, y: 224, z: -1870, yaw: 0.57, pitch: 0.04,
        roll: -0.26, speed: 97, throttle: 0.8, gear: false, onGround: false,
        fuel: 84, vy: 4.2 });
      state.rings[0].passed = true; state.nextRing = 1;
      state.score = 1250; state.combo = 3; state.elapsed = 74;
    } else if (name === "cockpit") {
      Object.assign(p, { x: 0, y: 128, z: 1780, yaw: 0, pitch: -0.055,
        roll: 0.04, speed: 76, throttle: 0.42, gear: true, flaps: true,
        onGround: false, fuel: 57, vy: -3.8 });
      state.rings.forEach((r) => { r.passed = true; });
      state.nextRing = state.rings.length;
      state.score = 6850; state.combo = 6; state.elapsed = 196;
      state.cockpit = true;
    } else if (name === "sunset") {
      reset(2); state.mode = "flying";
      Object.assign(state.plane, { x: 1180, y: 210, z: 920, yaw: 0.78,
        pitch: 0.08, roll: 0.52, speed: 104, throttle: 0.86, gear: false,
        onGround: false, fuel: 44, vy: 6.1 });
      for (let i = 0; i < 4; i++) state.rings[i].passed = true;
      state.nextRing = 4; state.score = 3400; state.combo = 4;
      state.elapsed = 128;
    }
  }

  // ---- menu wiring --------------------------------------------------------
  function pickMission(i) {
    state.missionIndex = i;
    document.querySelectorAll(".mission").forEach((el, j) => {
      el.classList.toggle("picked", i === j);
    });
    reset(i);
  }
  document.querySelectorAll(".mission").forEach((el) => {
    el.addEventListener("click", () => pickMission(Number(el.dataset.mission)));
  });
  document.getElementById("fly").addEventListener("click", startFlight);

  addEventListener("resize", () => Render.resize(canvas));
  Render.resize(canvas);
  if (shot) stageShot(shot);

  // ---- main loop ----------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (shot) {
      // Staged screenshots hold a frozen, deterministic pose.
      Render.drawScene(ctx, state);
      if (state.mode !== "menu") Hud.drawHud(ctx, state);
      return;
    }
    state.time += dt;
    if (state.bannerUntil && state.time > state.bannerUntil
        && state.mode === "flying") {
      bannerEl.innerHTML = ""; state.bannerUntil = 0;
    }
    if (state.mode === "menu") {
      menuBackdrop(dt);
    } else if (state.mode === "flying") {
      state.elapsed += dt;
      const input = readInput();
      const steps = 2;
      for (let i = 0; i < steps; i++) {
        handleEvents(Flight.step(state.plane, input, dt / steps,
          state.mission));
        if (state.mode !== "flying") break;
      }
      if (state.mode === "flying") checkRing();
      Sound.update(state.plane.throttle, state.plane.speed);
    }
    Render.drawScene(ctx, state);
    if (state.mode !== "menu") Hud.drawHud(ctx, state);
  }
  requestAnimationFrame(frame);

  window.__vale = state; // handy for play-testing in the console
})();
