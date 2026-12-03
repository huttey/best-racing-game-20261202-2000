// car.js — player car physics: throttle, braking, steering, grip, drift,
// off-track slowdown, tyre wear and fuel. Speeds are world units per second;
// the HUD converts to km/h (1 unit ≈ 0.9 km/h at the display scale).

export const CARS = [
  { id: 'comet', name: 'Comet S', color: '#e33f2f', top: 620, accel: 340, grip: 1.00, wear: 1.00, desc: 'Balanced all-rounder' },
  { id: 'falcon', name: 'Falcon GT', color: '#2f7de3', top: 680, accel: 300, grip: 0.94, wear: 1.05, desc: 'Top speed monster' },
  { id: 'viper', name: 'Viper X', color: '#f2b705', top: 590, accel: 400, grip: 1.06, wear: 1.10, desc: 'Grippy sprinter' },
  { id: 'orca', name: 'Orca R', color: '#22b8a0', top: 640, accel: 330, grip: 0.98, wear: 0.90, desc: 'Gentle on tyres' },
  { id: 'ember', name: 'Ember F1', color: '#e36ab0', top: 660, accel: 360, grip: 1.02, wear: 1.20, desc: 'Fast but chews tyres' },
  { id: 'turtle', name: 'Turtle Cup', color: '#7ec850', top: 540, accel: 380, grip: 1.10, wear: 0.85, desc: 'Slow, sticks like glue' },
];

export function makeCar(def, x, y, angle) {
  return {
    def, x, y, angle, speed: 0,
    steer: 0, drift: 0,
    tyre: 100, fuel: 100,
    lap: 1, lapDist: 0, totalDist: 0,
    lastCheckpoint: 0, wrongWay: false,
    lapStart: 0, lapTimes: [], bestLap: null,
    sectorStart: 0, sectorTimes: [null, null, null],
    finished: false, finishTime: null,
  };
}

// One physics step. `input` is {up, down, left, right, brake} booleans;
// `grip` is the track-condition multiplier (weather + surface).
export function stepCar(car, input, dt, track, grip) {
  const onTrack = track ? true : true;
  const near = track ? nearestLateral(track, car.x, car.y) : 0;
  const offTrack = near > track.def.width / 2;
  const surfaceGrip = offTrack ? 0.45 : 1.0;
  const wearFactor = 1 - (100 - car.tyre) / 100 * 0.35;
  const effGrip = grip * surfaceGrip * wearFactor * car.def.grip;

  // Throttle / brake.
  if (input.up) car.speed += car.def.accel * dt * (offTrack ? 0.45 : 1);
  if (input.down) car.speed -= 520 * dt;
  if (input.brake) car.speed -= 900 * dt;
  // Drag and rolling resistance; off-track drags much harder.
  car.speed -= car.speed * (offTrack ? 0.9 : 0.22) * dt;
  if (!input.up && !input.down) car.speed -= Math.sign(car.speed) * 40 * dt;
  const maxSpeed = car.def.top * (offTrack ? 0.42 : 1);
  if (car.speed > maxSpeed) car.speed = maxSpeed;
  if (car.speed < -120) car.speed = -120;
  if (Math.abs(car.speed) < 4 && !input.up) car.speed = 0;

  // Steering: sharper at low speed, gentler flat-out; drift on handbrake.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const turnRate = 2.6 * (1 - speedFactor * 0.55) * effGrip;
  car.angle += car.steer * turnRate * dt * Math.sign(car.speed || 1);
  car.drift = input.brake ? Math.min(1, car.drift + dt * 3) : Math.max(0, car.drift - dt * 4);

  const slide = car.drift * 0.5;
  const moveAngle = car.angle + (car.steer * slide * 0.35);
  car.x += Math.cos(moveAngle) * car.speed * dt;
  car.y += Math.sin(moveAngle) * car.speed * dt;

  // Tyre wear grows with drifting, hard steering at speed and off-track.
  const wearRate = (car.drift * 2.2 + Math.abs(car.steer) * speedFactor * 0.35 + (offTrack ? 1.6 : 0)) * car.def.wear;
  car.tyre = Math.max(0, car.tyre - wearRate * dt);
  // Fuel drains with throttle; a lap crossing refills it (pit stop).
  if (input.up) car.fuel = Math.max(0, car.fuel - 0.55 * dt);
  if (car.fuel <= 0) car.speed = Math.min(car.speed, 260);
  car.offTrack = offTrack;
  return car;
}

function nearestLateral(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.pts.length; i += 3) {
    const dx = track.pts[i][0] - x, dy = track.pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// Advance lap/checkpoint progress from the car's centre-line distance.
// Returns 'lap' when a lap completes, 'checkpoint' when one is passed.
export function advanceLap(car, track, now) {
  const n = nearestOnTrackSimple(track, car.x, car.y);
  const prev = car.lapDist;
  let dist = n.dist;
  // Wrap-aware delta: the loop wraps at track.total.
  let delta = dist - prev;
  if (delta < -track.total / 2) delta += track.total;
  if (delta > track.total / 2) delta -= track.total;
  car.lapDist = dist;
  car.totalDist += Math.max(0, delta);
  car.wrongWay = delta < -2;
  if (car.wrongWay) return null;
  for (let i = 0; i < track.checkpoints.length; i++) {
    const cp = track.checkpoints[i];
    if (car.lastCheckpoint === i && crossed(prev, dist, cp, track.total)) {
      car.lastCheckpoint = i + 1;
      return 'checkpoint';
    }
  }
  if (car.lastCheckpoint === track.checkpoints.length && crossed(prev, dist, 0, track.total)) {
    car.lastCheckpoint = 0;
    const lapTime = now - car.lapStart;
    car.lapTimes.push(lapTime);
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap += 1;
    car.lapStart = now;
    car.fuel = 100; // pit crew refuels on the line
    return 'lap';
  }
  return null;
}

function crossed(prev, cur, mark, total) {
  if (prev <= cur) return prev < mark && cur >= mark;
  return cur >= mark || prev < mark; // wrapped past the line
}

function nearestOnTrackSimple(track, x, y) {
  let best = Infinity, bestI = 0;
  for (let i = 0; i < track.pts.length; i += 4) {
    const dx = track.pts[i][0] - x, dy = track.pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; bestI = i; }
  }
  return { dist: track.cum[bestI] };
}

// Draw a top-down car: body, cabin, wheels, number and headlights.
export function drawCar(ctx, car, opts = {}) {
  const { ghost = false, label = '' } = opts;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.globalAlpha = ghost ? 0.35 : 1;
  const L = 46, W = 24;
  // Wheels.
  ctx.fillStyle = '#111';
  for (const [wx, wy] of [[-14, -W / 2 - 2], [14, -W / 2 - 2], [-14, W / 2 - 2], [14, W / 2 - 2]]) {
    ctx.fillRect(wx - 7, wy, 14, 6);
  }
  // Body.
  ctx.fillStyle = car.def.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 7);
  ctx.fill();
  // Nose stripe and cabin.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(L / 2 - 12, -3, 9, 6);
  ctx.fillStyle = '#101418';
  roundRect(ctx, -6, -8, 18, 16, 4);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-L / 2 - 2, -W / 2 - 2, 5, W + 4);
  ctx.globalAlpha = 1;
  if (label) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, -W / 2 - 8);
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
