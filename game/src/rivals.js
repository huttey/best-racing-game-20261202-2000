// rivals.js — rival AI: each rival follows the racing line at its own pace,
// with a lateral offset, small speed wobble and rubber-banding that keeps
// the field close for a whole race. Positions come from total lap distance.

import { pointAt } from './track.js';
import { drawCar } from './car.js';

const RIVAL_NAMES = ['Mara', 'Kiko', 'Dune', 'Sable'];

export function makeRivals(track, carDefs, playerIndex) {
  const rivals = [];
  const defs = carDefs.filter((_, i) => i !== playerIndex);
  for (let i = 0; i < 3; i++) {
    const def = defs[i % defs.length];
    const startDist = -40 - i * 34; // staggered grid behind the line
    const p = pointAt(track, startDist);
    rivals.push({
      def, name: RIVAL_NAMES[i],
      x: p.x, y: p.y, angle: p.angle, speed: 0,
      dist: startDist, totalDist: startDist,
      lateral: (i - 1) * 42,
      pace: 0.92 + i * 0.035 + Math.random() * 0.02,
      wobble: Math.random() * Math.PI * 2,
      lap: 1, lapDist: startDist,
      finished: false, finishTime: null,
    });
  }
  return rivals;
}

// Race position of the player (1 = leading) from total lap distance.
export function racePosition(playerTotalDist, rivals) {
  let pos = 1;
  for (const r of rivals) if (r.totalDist > playerTotalDist) pos++;
  return pos;
}

// Gap to the car ahead, in metres (1 world unit ≈ 1.05 m on this scale).
export function gapToAhead(playerTotalDist, rivals) {
  let best = Infinity;
  for (const r of rivals) {
    const g = r.totalDist - playerTotalDist;
    if (g > 0 && g < best) best = g;
  }
  if (best === Infinity) return null;
  return Math.round(best * 1.05);
}

export function drawRivals(ctx, rivals) {
  for (const r of rivals) drawCar(ctx, r, { label: r.name });
}

// One AI step: chase a point ahead on the line, ease toward target speed.
export function stepRivals(rivals, track, dt, time, playerTotalDist) {
  for (const r of rivals) {
    if (r.finished) continue;
    // Rubber-band: a rival far behind the player gets a little faster.
    const gap = playerTotalDist - r.totalDist;
    const band = Math.max(-0.06, Math.min(0.08, gap / 4000));
    const target = r.def.top * (r.pace + band) * (0.97 + 0.03 * Math.sin(time * 0.7 + r.wobble));
    r.speed += (target - r.speed) * Math.min(1, dt * 0.8);
    r.dist += r.speed * dt;
    r.totalDist += r.speed * dt;
    const ahead = pointAt(track, r.dist + 90);
    const me = pointAt(track, r.dist);
    // Lateral offset follows a gentle sine so rivals do not sit on one line.
    const lat = r.lateral + Math.sin(time * 0.4 + r.wobble) * 18;
    const nx = -Math.sin(me.angle), ny = Math.cos(me.angle);
    const tx = ahead.x + nx * lat, ty = ahead.y + ny * lat;
    const want = Math.atan2(ty - r.y, tx - r.x);
    let da = want - r.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    r.angle += da * Math.min(1, dt * 6);
    r.x += Math.cos(r.angle) * r.speed * dt;
    r.y += Math.sin(r.angle) * r.speed * dt;
    r.lapDist = ((r.dist % track.total) + track.total) % track.total;
    r.lap = 1 + Math.floor(r.totalDist / track.total);
  }
  return rivals;
}
