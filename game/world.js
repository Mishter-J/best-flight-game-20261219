// world.js — Aurora Vale: terrain heightfield, runway, ring course, scatter.
// Deterministic: the same valley on every load, no assets, no network.
"use strict";

const World = (() => {
  const RUNWAY = { x: 0, z0: -950, z1: 950, halfWidth: 34, y: 6 };
  const WATER_Y = 3;

  // Small deterministic hash for scatter placement and field colours.
  function hash2(a, b) {
    let h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }

  // Layered ridges: gentle farmland in the valley, snow peaks at the rim,
  // a lake basin to the north-east. Flattened around the runway strip.
  function terrainHeight(x, z) {
    const rolling = 16
      + 11 * Math.sin(x * 0.0011 + 1.7) * Math.cos(z * 0.0009)
      + 7 * Math.sin((x + z) * 0.0021);
    const rim = Math.max(0, (Math.hypot(x, z) - 2100) / 1500);
    const ridge = Math.abs(Math.sin(x * 0.00085 + Math.sin(z * 0.0006) * 2.2))
      * Math.abs(Math.cos(z * 0.00075 - Math.sin(x * 0.0005) * 1.8));
    const crag = Math.abs(Math.sin(x * 0.0042 + z * 0.0017))
      * Math.abs(Math.sin(z * 0.0036 - x * 0.0013));
    let h = rolling + rim * rim * (120 + ridge * 300 + crag * 150);
    // Lake basin north-east of the field.
    const lake = Math.hypot(x - 2100, z + 2300);
    if (lake < 1150) h = Math.min(h, -6 + (lake / 1150) * 26);
    // A river arm curling south-west.
    const river = Math.abs(x + 900 + Math.sin(z * 0.0012) * 420);
    if (river < 130 && z > 300) h = Math.min(h, 1 + river * 0.05);
    // Flatten the airfield plateau.
    const dx = Math.max(0, Math.abs(x) - 150);
    const dz = Math.max(0, Math.abs(z) - 1150);
    const flat = Math.min(1, Math.hypot(dx, dz) / 650);
    return RUNWAY.y + (h - RUNWAY.y) * flat * flat * (3 - 2 * flat);
  }

  function onRunway(x, z) {
    return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth
      && z >= RUNWAY.z0 && z <= RUNWAY.z1;
  }

  // Ring course: a loop around the valley, each ring facing its tangent.
  const COURSE = [
    [0, -1450, 190], [650, -2250, 250], [1500, -2000, 330],
    [2050, -850, 280], [1650, 450, 215], [700, 1350, 250],
    [-450, 1650, 315], [-1350, 750, 235], [-1250, -550, 195],
    [-600, -1500, 175],
  ];

  function makeRings(altScale) {
    return COURSE.map((c, i) => {
      const next = COURSE[(i + 1) % COURSE.length];
      const prev = COURSE[(i + COURSE.length - 1) % COURSE.length];
      const tx = next[0] - prev[0], tz = next[1] - prev[1];
      const len = Math.hypot(tx, tz) || 1;
      return {
        x: c[0], z: c[1], y: c[2] * altScale, radius: 58,
        nx: tx / len, nz: tz / len, passed: false, index: i,
      };
    });
  }

  // Trees and farmhouses scattered on low ground, seeded by cell.
  function scatterAround(cx, cz) {
    const out = [];
    const cell = 170, reach = 2600;
    const gx0 = Math.floor((cx - reach) / cell), gx1 = Math.floor((cx + reach) / cell);
    const gz0 = Math.floor((cz - reach) / cell), gz1 = Math.floor((cz + reach) / cell);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const r = hash2(gx, gz);
        if (r < 0.42) continue;
        const x = gx * cell + hash2(gx, gz + 99) * cell;
        const z = gz * cell + hash2(gx + 57, gz) * cell;
        if (Math.abs(x) < 220 && Math.abs(z) < 1250) continue; // keep field clear
        const y = terrainHeight(x, z);
        if (y < WATER_Y + 2 || y > 190) continue;
        out.push({ x, z, y, kind: r > 0.93 ? "house" : "tree",
          size: 0.8 + hash2(gx + 3, gz + 8) * 0.9, seed: r });
      }
    }
    return out;
  }

  const MISSIONS = [
    { name: "Ring Circuit", altScale: 1.0, wind: 0, fuel: 100, par: 240,
      sky: ["#2f7fd0", "#9fd4f5", "#e8f6ff"], sun: 0.9, fog: [150, 210, 240] },
    { name: "Low Valley Dash", altScale: 0.62, wind: 7, fuel: 90, par: 200,
      sky: ["#2a6fc4", "#8fc8f2", "#dff2ff"], sun: 0.85, fog: [140, 200, 235] },
    { name: "Sunset Sortie", altScale: 0.85, wind: 3, fuel: 62, par: 215,
      sky: ["#3a3f7d", "#c96f4a", "#ffd9a0"], sun: 0.45, fog: [235, 180, 140] },
  ];

  return { RUNWAY, WATER_Y, terrainHeight, onRunway, makeRings,
    scatterAround, hash2, MISSIONS };
})();
