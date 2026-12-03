// hud.js — every overlay the player sees: lap counter, speed readout,
// position, timer, best lap, sector times, tyre/fuel gauges, weather,
// minimap, countdown, pause and results. All drawing is canvas 2D.

export function fmtTime(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 14, 20, 0.72)';
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

// Top-left: lap, position, timer, best lap, sector times.
export function drawRaceHud(ctx, W, H, s) {
  panel(ctx, 12, 12, 250, 132);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`LAP ${Math.min(s.lap, s.totalLaps)}/${s.totalLaps}`, 24, 44);
  ctx.fillStyle = s.position === 1 ? '#ffd23f' : '#fff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`P${s.position}/4`, 168, 44);
  ctx.fillStyle = '#cfe3ef';
  ctx.font = '15px sans-serif';
  ctx.fillText(`TIME ${fmtTime(s.time)}`, 24, 70);
  ctx.fillText(`BEST ${fmtTime(s.bestLap)}`, 24, 92);
  const s1 = s.sectorTimes[0] === null ? '--.-' : s.sectorTimes[0].toFixed(1);
  const s2 = s.sectorTimes[1] === null ? '--.-' : s.sectorTimes[1].toFixed(1);
  const s3 = s.sectorTimes[2] === null ? '--.-' : s.sectorTimes[2].toFixed(1);
  ctx.fillText(`S1 ${s1}   S2 ${s2}   S3 ${s3}`, 24, 114);
  ctx.fillStyle = s.wrongWay ? '#ff5a4e' : '#9fe870';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(s.wrongWay ? '⚠ WRONG WAY' : `${s.sector}  •  NEXT: ${s.nextCorner}`, 24, 134);

  // Top-right: speed, grip, tyre, fuel.
  panel(ctx, W - 262, 12, 250, 132);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`${Math.round(s.speedKmh)}`, W - 66, 62);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#cfe3ef';
  ctx.fillText('km/h', W - 26, 62);
  gauge(ctx, W - 250, 78, 226, 'GRIP', s.gripPct, '#4ecdc4');
  gauge(ctx, W - 250, 100, 226, 'TYRE', s.tyre, s.tyre < 30 ? '#ff5a4e' : '#f2b705');
  gauge(ctx, W - 250, 122, 226, 'FUEL', s.fuel, '#7ec850');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cfe3ef';
  ctx.font = '12px sans-serif';
  ctx.fillText(`${s.weather}  •  GAP ${s.gap === null ? '—' : s.gap + ' m'}`, W - 250, 138);
}

function gauge(ctx, x, y, w, label, pct, color) {
  ctx.fillStyle = '#cfe3ef';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 3);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(x + 46, y - 6, w - 46, 8);
  ctx.fillStyle = color;
  ctx.fillRect(x + 46, y - 6, Math.max(0, (w - 46) * Math.max(0, Math.min(1, pct / 100))), 8);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(pct)}%`, x + w, y + 3);
  ctx.textAlign = 'left';
}

// Bottom-right minimap: whole track shape, dots for every car, finish line.
export function drawMinimap(ctx, W, H, track, player, rivals) {
  const size = 190;
  const x0 = W - size - 12, y0 = H - size - 12;
  panel(ctx, x0 - 6, y0 - 6, size + 12, size + 12);
  const b = track.bounds;
  const scale = Math.min(size / (b.maxX - b.minX), size / (b.maxY - b.minY));
  const ox = x0 + (size - (b.maxX - b.minX) * scale) / 2;
  const oy = y0 + (size - (b.maxY - b.minY) * scale) / 2;
  const px = (x) => ox + (x - b.minX) * scale;
  const py = (y) => oy + (y - b.minY) * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  track.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(px(x), py(y)) : ctx.lineTo(px(x), py(y))));
  ctx.closePath();
  ctx.stroke();
  // Start/finish marker.
  const s = track.pts[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(px(s[0]) - 3, py(s[1]) - 3, 6, 6);
  for (const r of rivals) {
    ctx.fillStyle = r.def.color;
    ctx.beginPath();
    ctx.arc(px(r.x), py(r.y), 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(px(player.x), py(player.y), 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#cfe3ef';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(track.def.name.toUpperCase(), x0, y0 + size + 4);
}

// Big centre countdown number or GO.
export function drawCountdown(ctx, W, H, n) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = n === 0 ? '#9fe870' : '#fff';
  ctx.font = 'bold 120px sans-serif';
  ctx.fillText(n === 0 ? 'GO!' : String(n), W / 2, H / 2 + 40);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = '#cfe3ef';
  ctx.fillText(n === 0 ? 'Flat out — first corner is Gull Turn' : 'Get ready…', W / 2, H / 2 + 90);
}

// Results panel after the finish line.
export function drawResults(ctx, W, H, s) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 260, H / 2 - 170, 520, 340);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(s.position === 1 ? '🏆 YOU WIN!' : `FINISHED P${s.position}`, W / 2, H / 2 - 118);
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`${s.trackName}  •  ${s.carName}`, W / 2, H / 2 - 82);
  ctx.fillText(`TOTAL TIME  ${fmtTime(s.time)}`, W / 2, H / 2 - 48);
  ctx.fillText(`BEST LAP  ${fmtTime(s.bestLap)}`, W / 2, H / 2 - 16);
  ctx.fillStyle = '#cfe3ef';
  ctx.font = '16px sans-serif';
  s.lapTimes.forEach((t, i) => ctx.fillText(`Lap ${i + 1} — ${fmtTime(t)}`, W / 2, H / 2 + 18 + i * 24));
  ctx.fillStyle = '#9fe870';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Press R to race again — Esc for menu', W / 2, H / 2 + 18 + s.lapTimes.length * 24 + 16);
}

// Paused overlay.
export function drawPaused(ctx, W, H) {
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#cfe3ef';
  ctx.fillText('P to resume  •  R to restart  •  Esc for menu', W / 2, H / 2 + 36);
}
