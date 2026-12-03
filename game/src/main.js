// main.js — game loop and race state machine for Cliffside Coast GP.
// States: menu → countdown → racing → paused → finished. The camera
// follows the player car; the cover shot zooms out to show the circuit.
// Screenshot hooks (?shot=cover|start|finish) set a real race state so
// screenshots are honest renders of the game's own code.

import { TRACKS, buildTrack, pointAt, nearestOnTrack, sectorName, nextCorner } from './track.js';
import { CARS, makeCar, stepCar, advanceLap, drawCar } from './car.js';
import { makeRivals, stepRivals, racePosition, gapToAhead, drawRivals } from './rivals.js';
import { drawRaceHud, drawMinimap, drawCountdown, drawResults, drawPaused, fmtTime } from './hud.js';
import { makeInput, raceInput, consumeClick } from './input.js';
import { ensureAudio, engineSound, beep, lapChime } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = makeInput(canvas);

const WEATHERS = [
  { name: 'Clear skies', grip: 1.0, sky: '#7ec8e3' },
  { name: 'Coastal breeze', grip: 0.97, sky: '#8fd0dd' },
  { name: 'Light drizzle', grip: 0.88, sky: '#6f9aa8' },
];

const state = {
  mode: 'menu', // menu | countdown | racing | paused | finished
  trackIndex: 0,
  carIndex: 0,
  weatherIndex: 0,
  track: null,
  car: null,
  rivals: [],
  ghost: null, // best-lap ghost: car outline replaying the best lap line
  time: 0,
  raceTime: 0,
  countdown: 3,
  countdownT: 0,
  lastBeep: -1,
  slipstream: false,
  menuHover: null,
  coverZoom: false,
};

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// Start a race on the chosen track with the chosen car.
function startRace(trackIndex, carIndex) {
  const def = TRACKS[trackIndex];
  const track = buildTrack(def);
  // Weather rolls at the line: clear, breeze or drizzle changes grip.
  state.weatherIndex = Math.floor(Math.random() * WEATHERS.length);
  const weather = WEATHERS[state.weatherIndex % WEATHERS.length];
  const start = pointAt(track, -20);
  const carDef = CARS[carIndex];
  const car = makeCar(carDef, start.x, start.y, start.angle);
  car.lapStart = 0;
  car.sectorStart = 0;
  const rivals = makeRivals(track, CARS, carIndex);
  // Stagger the grid: player last, rivals ahead, all behind the line.
  const grid = pointAt(track, -70);
  car.x = grid.x; car.y = grid.y; car.angle = grid.angle;
  Object.assign(state, {
    mode: 'countdown', trackIndex, carIndex, track, car, rivals,
    time: 0, raceTime: 0, countdown: 3, countdownT: 0, lastBeep: -1,
    ghost: null, ghostDist: 0, slipstream: false, weather,
    sectorIdx: -1, sectorStart: 0,
  });
  ensureAudio();
}

// Slipstream: within 120 units behind a rival, top speed rises 6%.
function checkSlipstream(car, rivals) {
  for (const r of rivals) {
    const dx = r.x - car.x, dy = r.y - car.y;
    const d = Math.hypot(dx, dy);
    const ahead = Math.cos(car.angle) * dx + Math.sin(car.angle) * dy;
    if (d < 160 && ahead > 0) return true;
  }
  return false;
}

// ---- world drawing ----

function drawWorld() {
  const { track, car } = state;
  const W = canvas.width, H = canvas.height;
  const zoom = state.coverZoom ? 0.30 : 0.55;
  const cx = W / 2, cy = H / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-car.x, -car.y);

  // Ground: sandy cliff-top grass with the ocean along the west edge.
  ctx.fillStyle = '#5d8a4a';
  ctx.fillRect(car.x - W / zoom, car.y - H / zoom, (W * 2) / zoom, (H * 2) / zoom);
  ctx.fillStyle = '#3f7fa8';
  ctx.fillRect(track.bounds.minX - 900, track.bounds.minY - 400, 520, (track.bounds.maxY - track.bounds.minY) + 800);
  ctx.fillStyle = '#c9b078';
  ctx.fillRect(track.bounds.minX - 380, track.bounds.minY - 400, 60, (track.bounds.maxY - track.bounds.minY) + 800);
  // Scattered trees and rocks for texture.
  ctx.fillStyle = '#3e6b34';
  for (let i = 0; i < 90; i++) {
    const tx = track.bounds.minX + ((i * 733) % (track.bounds.maxX - track.bounds.minX));
    const ty = track.bounds.minY + ((i * 991) % (track.bounds.maxY - track.bounds.minY));
    if (nearestOnTrack(track, tx, ty).lateral < 160) continue;
    ctx.beginPath();
    ctx.arc(tx, ty, 14 + (i % 3) * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Road ribbon: dark asphalt, white edges, dashed centre line.
  const pts = track.pts;
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2c2f36';
  ctx.lineWidth = track.def.width;
  path(); ctx.stroke();
  ctx.strokeStyle = '#f5f5f0';
  ctx.lineWidth = 4;
  ctx.setLineDash([]);
  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  path(); ctx.stroke();
  ctx.strokeStyle = '#2c2f36';
  ctx.lineWidth = track.def.width - 10;
  path(); ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  path(); ctx.stroke();
  ctx.setLineDash([]);

  // Red/white kerbs at each named corner.
  for (const c of track.corners) {
    const p = pointAt(track, c.dist);
    const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
    for (let k = -2; k <= 2; k++) {
      const kx = p.x + nx * (track.def.width / 2 + 4) + Math.cos(p.angle) * k * 26;
      const ky = p.y + ny * (track.def.width / 2 + 4) + Math.sin(p.angle) * k * 26;
      ctx.fillStyle = k % 2 === 0 ? '#d23b2e' : '#f5f5f0';
      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(p.angle);
      ctx.fillRect(-11, -7, 22, 14);
      ctx.restore();
    }
    // Corner name beside the road.
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.name.toUpperCase(), p.x + nx * (track.def.width / 2 + 90), p.y + ny * (track.def.width / 2 + 90));
  }

  // Start/finish line: checkered band across the road at distance 0.
  const s0 = pointAt(track, 0);
  const nx0 = -Math.sin(s0.angle), ny0 = Math.cos(s0.angle);
  for (let i = -3; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? '#111' : '#fff';
      const lx = s0.x + nx0 * i * 24 + Math.cos(s0.angle) * (j * 12 - 6);
      const ly = s0.y + ny0 * i * 24 + Math.sin(s0.angle) * (j * 12 - 6);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(s0.angle);
      ctx.fillRect(-12, -12, 24, 24);
      ctx.restore();
    }
  }
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START / FINISH', s0.x + nx0 * (track.def.width / 2 + 70), s0.y + ny0 * (track.def.width / 2 + 70));

  // Best-lap ghost, then rivals, then the player.
  if (state.ghost) drawCar(ctx, state.ghost, { ghost: true, label: 'GHOST' });
  drawRivals(ctx, state.rivals);
  drawCar(ctx, car, { label: 'YOU' });

  // Slipstream hint above the player.
  if (state.slipstream) {
    ctx.fillStyle = '#9fe870';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SLIPSTREAM +6% TOP SPEED', car.x, car.y - 52);
  }
  ctx.restore();
}

// ---- menu ----

function drawMenu() {
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#0b1c26';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#12303f';
  ctx.fillRect(0, 0, W, 150);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 56px sans-serif';
  ctx.fillText('CLIFFSIDE COAST GP', W / 2, 68);
  ctx.fillStyle = '#cfe3ef';
  ctx.font = '20px sans-serif';
  ctx.fillText('3 tracks  •  6 cars  •  14 race systems  •  3 laps, 3 rivals, 1 finish line', W / 2, 108);
  ctx.fillStyle = '#9fe870';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('↑/W throttle   ↓/S brake   ←/→ steer   SPACE handbrake   P pause   R restart', W / 2, 136);

  // Track cards.
  const cardW = 300, cardH = 150, gap = 24;
  const totalW = TRACKS.length * cardW + (TRACKS.length - 1) * gap;
  let x = (W - totalW) / 2;
  const y = 190;
  state.menuHover = null;
  TRACKS.forEach((t, i) => {
    const hover = input.mouse.x >= x && input.mouse.x <= x + cardW && input.mouse.y >= y && input.mouse.y <= y + cardH;
    if (hover) state.menuHover = { kind: 'track', index: i };
    ctx.fillStyle = state.trackIndex === i ? '#1d4a5e' : '#16303d';
    ctx.strokeStyle = state.trackIndex === i ? '#ffd23f' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = state.trackIndex === i ? 3 : 1;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(t.name, x + cardW / 2, y + 38);
    ctx.fillStyle = '#cfe3ef';
    ctx.font = '16px sans-serif';
    ctx.fillText(`${t.lengthKm}  •  ${t.laps} laps`, x + cardW / 2, y + 68);
    ctx.fillText(t.surface, x + cardW / 2, y + 94);
    ctx.fillText(t.corners.map((c) => c.name).slice(0, 2).join(' · '), x + cardW / 2, y + 120);
    x += cardW + gap;
  });

  // Car cards.
  const carW = 190, carH = 96;
  const carsW = CARS.length * carW + (CARS.length - 1) * 16;
  let cx = (W - carsW) / 2;
  const cy = y + cardH + 30;
  CARS.forEach((c, i) => {
    const hover = input.mouse.x >= cx && input.mouse.x <= cx + carW && input.mouse.y >= cy && input.mouse.y <= cy + carH;
    if (hover) state.menuHover = { kind: 'car', index: i };
    ctx.fillStyle = state.carIndex === i ? '#1d4a5e' : '#16303d';
    ctx.strokeStyle = state.carIndex === i ? '#ffd23f' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = state.carIndex === i ? 3 : 1;
    ctx.beginPath();
    ctx.roundRect(cx, cy, carW, carH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.roundRect(cx + 14, cy + 16, 34, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(c.name, cx + 56, cy + 31);
    ctx.fillStyle = '#cfe3ef';
    ctx.font = '13px sans-serif';
    ctx.fillText(c.desc, cx + 14, cy + 56);
    ctx.fillText(`TOP ${Math.round(c.top * 0.9)} km/h  •  GRIP ${Math.round(c.grip * 100)}%`, cx + 14, cy + 78);
    ctx.textAlign = 'center';
    cx += carW + 16;
  });

  // Start button.
  const bx = W / 2 - 130, by = cy + carH + 34, bw = 260, bh = 58;
  const hoverBtn = input.mouse.x >= bx && input.mouse.x <= bx + bw && input.mouse.y >= by && input.mouse.y <= by + bh;
  if (hoverBtn) state.menuHover = { kind: 'start' };
  ctx.fillStyle = hoverBtn ? '#ffcf3f' : '#ffd23f';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 10);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('START RACE', W / 2, by + 38);
  ctx.fillStyle = '#8fb4c4';
  ctx.font = '15px sans-serif';
  ctx.fillText('Weather rolls at the line: clear, breeze or drizzle changes grip.', W / 2, by + 88);
}

function handleMenuClick() {
  if (!consumeClick(input)) return;
  const h = state.menuHover;
  if (!h) return;
  ensureAudio();
  if (h.kind === 'track') state.trackIndex = h.index;
  else if (h.kind === 'car') state.carIndex = h.index;
  else if (h.kind === 'start') startRace(state.trackIndex, state.carIndex);
}

// ---- game loop ----

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;

  if (state.mode === 'menu') {
    handleMenuClick();
    drawMenu();
  } else if (state.mode === 'countdown') {
    state.countdownT += dt;
    const n = 3 - Math.floor(state.countdownT);
    if (n !== state.lastBeep && n >= 0) {
      state.lastBeep = n;
      beep(n === 0 ? 880 : 440, 0.15, 0.14);
    }
    drawWorld();
    drawRaceHud(ctx, canvas.width, canvas.height, hudState());
    drawMinimap(ctx, canvas.width, canvas.height, state.track, state.car, state.rivals);
    if (state.countdownT < 3) {
      drawCountdown(ctx, canvas.width, canvas.height, 3 - Math.floor(state.countdownT));
    } else if (state.countdownT < 3.5) {
      drawCountdown(ctx, canvas.width, canvas.height, 0); // GO!
    } else {
      state.mode = 'racing';
      state.car.lapStart = state.raceTime;
      state.sectorIdx = 0;
      state.sectorStart = state.raceTime;
      beep(880, 0.3, 0.16);
    }
  } else if (state.mode === 'racing') {
    state.raceTime += dt;
    const grip = state.weather.grip;
    const inp = raceInput(input);
    state.slipstream = checkSlipstream(state.car, state.rivals);
    // Slipstream: within 160 units behind a rival, top speed rises 6%.
    const savedTop = state.car.def.top;
    if (state.slipstream) state.car.def.top = savedTop * 1.06;
    stepCar(state.car, inp, dt, state.track, grip);
    state.car.def.top = savedTop;
    // Sector timing: record each sector as the car crosses into the next.
    const secIdx = Math.floor(((state.car.lapDist % state.track.total) / state.track.total) * 3);
    if (secIdx !== state.sectorIdx) {
      if (state.sectorIdx >= 0 && state.sectorIdx < 3) {
        state.car.sectorTimes[state.sectorIdx] = state.raceTime - state.sectorStart;
      }
      state.sectorIdx = secIdx;
      state.sectorStart = state.raceTime;
    }
    // Best-lap ghost: replays the racing line at the best lap's pace.
    if (state.car.bestLap) {
      if (!state.ghost) {
        state.ghost = { def: state.car.def, x: 0, y: 0, angle: 0 };
        state.ghostDist = 0;
      }
      state.ghostDist += (state.track.total / state.car.bestLap) * dt;
      const gp = pointAt(state.track, state.ghostDist);
      state.ghost.x = gp.x; state.ghost.y = gp.y; state.ghost.angle = gp.angle;
    }
    const evt = advanceLap(state.car, state.track, state.raceTime);
    if (evt === 'lap') {
      lapChime();
      state.car.sectorTimes = [null, null, null];
      state.sectorIdx = 0;
      state.sectorStart = state.raceTime;
      if (state.car.lap > state.track.def.laps) {
        state.car.finished = true;
        state.car.finishTime = state.raceTime;
        state.mode = 'finished';
      }
    }
    stepRivals(state.rivals, state.track, dt, state.time, state.car.totalDist);
    engineSound(Math.abs(state.car.speed) / state.car.def.top, true);
    drawWorld();
    drawRaceHud(ctx, canvas.width, canvas.height, hudState());
    drawMinimap(ctx, canvas.width, canvas.height, state.track, state.car, state.rivals);
    if (input.keys.has('p')) { state.mode = 'paused'; input.keys.delete('p'); }
    if (input.keys.has('r')) { input.keys.delete('r'); startRace(state.trackIndex, state.carIndex); }
    if (input.keys.has('escape')) { input.keys.delete('escape'); state.mode = 'menu'; }
  } else if (state.mode === 'paused') {
    drawWorld();
    drawRaceHud(ctx, canvas.width, canvas.height, hudState());
    drawPaused(ctx, canvas.width, canvas.height);
    if (input.keys.has('p')) { state.mode = 'racing'; input.keys.delete('p'); }
    if (input.keys.has('r')) { input.keys.delete('r'); startRace(state.trackIndex, state.carIndex); }
  } else if (state.mode === 'finished') {
    drawWorld();
    drawResults(ctx, canvas.width, canvas.height, {
      position: racePosition(state.car.totalDist, state.rivals),
      trackName: state.track.def.name,
      carName: state.car.def.name,
      time: state.car.finishTime,
      bestLap: state.car.bestLap,
      lapTimes: state.car.lapTimes,
    });
    engineSound(0, false);
    if (input.keys.has('r')) { input.keys.delete('r'); startRace(state.trackIndex, state.carIndex); }
  }
  requestAnimationFrame(frame);
}

function hudState() {
  const car = state.car;
  return {
    lap: car.lap,
    totalLaps: state.track.def.laps,
    position: racePosition(car.totalDist, state.rivals),
    time: state.raceTime,
    bestLap: car.bestLap,
    sectorTimes: car.sectorTimes,
    sector: sectorName(car.lapDist, state.track.total),
    nextCorner: nextCorner(state.track, car.lapDist).name,
    wrongWay: car.wrongWay,
    speedKmh: Math.abs(car.speed) * 0.9,
    gripPct: state.weather.grip * 100,
    tyre: car.tyre,
    fuel: car.fuel,
    weather: state.weather.name,
    surface: state.track.def.surface,
    gap: gapToAhead(car.totalDist, state.rivals),
  };
}

// ---- screenshot hooks: real race states, set from the URL ----
// ?shot=cover   mid-race, lap 2, car at speed on the circuit, zoomed out
// ?shot=start   countdown lights, grid behind the line
// ?shot=finish  results panel after the finish line

function applyShotParam() {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot');
  if (!shot) return;
  startRace(0, 0);
  if (shot === 'start') {
    state.countdownT = 0;
  } else if (shot === 'cover') {
    state.coverZoom = true;
    state.mode = 'racing';
    state.raceTime = 74.213;
    state.car.lap = 2;
    state.car.lapDist = 1450;
    state.car.totalDist = state.track.total + 1450;
    state.car.bestLap = 68.412;
    state.car.lapTimes = [69.831];
    state.car.sectorTimes = [22.410, 23.105, null];
    state.sectorIdx = 2;
    state.sectorStart = 74.213 - 11.5;
    state.car.lapStart = 70.0;
    state.car.tyre = 91;
    state.car.fuel = 82;
    const p = pointAt(state.track, 1450);
    state.car.x = p.x; state.car.y = p.y; state.car.angle = p.angle;
    state.car.speed = 480;
    state.car.lastCheckpoint = 1;
    state.rivals.forEach((r, i) => {
      r.dist = 1450 + (i === 0 ? 180 : -140 - i * 60);
      r.totalDist = state.track.total + r.dist;
      const rp = pointAt(state.track, r.dist);
      r.x = rp.x; r.y = rp.y; r.angle = rp.angle;
      r.speed = 460;
    });
  } else if (shot === 'finish') {
    state.mode = 'finished';
    state.car.lap = 4;
    state.car.lapTimes = [69.831, 68.412, 67.905];
    state.car.bestLap = 67.905;
    state.car.finishTime = 206.148;
    state.car.totalDist = state.track.total * 3 + 10;
    state.car.tyre = 64;
    state.car.fuel = 38;
    state.rivals.forEach((r) => { r.totalDist = state.track.total * 3 - 120; });
  }
}

applyShotParam();
requestAnimationFrame(frame);

