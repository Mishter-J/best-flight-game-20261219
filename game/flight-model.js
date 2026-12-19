// flight-model.js — arcade-but-honest flight physics for the Vale Runner.
// Throttle, lift, stall, coordinated turns, fuel, damage and landing rules.
"use strict";

const Flight = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function newPlane(mission) {
    return {
      x: 0, y: World.RUNWAY.y + 3.2, z: 720,      // parked on runway 36
      yaw: 0, pitch: 0, roll: 0,                    // radians, yaw 0 = north
      speed: 0, throttle: 0, vy: 0,
      gear: true, flaps: false, onGround: true,
      fuel: mission.fuel, damage: 0, stall: false,
      airborneTime: 0, touchdown: null,
    };
  }

  // input: {pitch:-1..1, roll:-1..1, rudder:-1..1, throttleDelta, brake}
  // Returns event strings: "liftoff" | "touchdown" | "crash" | "stopped".
  function step(p, input, dt, mission) {
    const events = [];
    if (p.fuel > 0) {
      p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    } else {
      p.throttle = Math.max(0, p.throttle - dt * 0.4);
    }
    p.fuel = Math.max(0, p.fuel - dt * (0.16 + p.throttle * 0.85));

    // Control authority grows with airspeed: sluggish slow, crisp fast.
    const authority = clamp(p.speed / 70, 0.12, 1.15);
    if (!p.onGround || p.speed > 42) {
      p.pitch = clamp(p.pitch + input.pitch * dt * 0.85 * authority, -0.85, 0.75);
    }
    p.roll = clamp(p.roll + input.roll * dt * 2.1 * authority, -1.25, 1.25);
    if (Math.abs(input.roll) < 0.05 && !p.onGround) {
      p.roll -= p.roll * dt * 0.55; // gentle self-levelling
    }

    // Speed: thrust vs drag vs gravity along the flight path.
    const thrust = p.throttle * 34;
    const dragK = 0.0016 + (p.gear ? 0.0007 : 0) + (p.flaps ? 0.0011 : 0);
    const drag = dragK * p.speed * p.speed + (input.brake ? p.speed * 0.55 : 0);
    p.speed = Math.max(0, p.speed
      + (thrust - drag - Math.sin(p.pitch) * 21) * dt);
    if (p.onGround) p.speed = Math.max(0, p.speed - dt * 2.2); // rolling friction

    // Stall: too slow for the wing, nose drops and lift fades.
    const stallSpeed = p.flaps ? 34 : 43;
    p.stall = !p.onGround && p.speed < stallSpeed;
    if (p.stall) p.pitch = clamp(p.pitch - dt * 0.9, -0.85, 0.75);

    // Coordinated turn from bank, plus rudder skid.
    if (!p.onGround) {
      const turn = Math.sin(p.roll) * 9.8 / Math.max(38, p.speed) * 2.6;
      p.yaw += (turn + input.rudder * 0.16 * authority) * dt;
    } else if (p.speed > 4) {
      p.yaw += input.rudder * dt * 0.35; // nose-wheel steering
    }

    const climb = Math.sin(p.pitch) * p.speed
      - (p.stall ? (stallSpeed - p.speed) * 0.55 : 0)
      + (p.flaps && !p.onGround ? 2.2 : 0);
    p.vy = p.onGround ? 0 : climb;

    p.x += (Math.sin(p.yaw) * Math.cos(p.pitch) * p.speed
      + mission.wind) * dt;
    p.z += (-Math.cos(p.yaw) * Math.cos(p.pitch) * p.speed) * dt;
    p.y += p.vy * dt;

    const ground = World.terrainHeight(p.x, p.z);
    const deck = ground + 3.2;

    if (p.onGround) {
      p.y = deck;
      p.roll -= p.roll * dt * 6;
      if (p.speed > 52 && p.pitch > 0.05) {
        p.onGround = false; p.y = deck + 1; events.push("liftoff");
      }
    } else {
      p.airborneTime += dt;
      if (p.y <= deck) {
        const sink = -p.vy;
        const onStrip = World.onRunway(p.x, p.z);
        const aligned = Math.abs(Math.sin(p.yaw)) < 0.34;
        if (onStrip && p.gear && aligned && sink < 7.5 && p.speed < 105
            && Math.abs(p.roll) < 0.35) {
          p.onGround = true; p.y = deck; p.pitch = Math.max(0, p.pitch * 0.3);
          p.touchdown = { sink, speed: p.speed };
          if (sink > 4.5) p.damage = Math.min(100, p.damage + 18);
          events.push("touchdown");
        } else {
          p.damage = 100; p.y = deck; events.push("crash");
        }
      }
    }
    if (p.onGround && p.airborneTime > 3 && p.speed < 1.2
        && p.throttle < 0.05) {
      events.push("stopped");
    }
    // Soft world edge: nudge the pilot back toward the valley.
    const r = Math.hypot(p.x, p.z);
    if (r > 5200) { p.x *= 5200 / r; p.z *= 5200 / r; }
    return events;
  }

  function headingDeg(p) {
    return ((p.yaw * 180 / Math.PI) % 360 + 360) % 360;
  }

  return { newPlane, step, headingDeg, clamp };
})();
