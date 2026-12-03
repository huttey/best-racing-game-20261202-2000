// track.js — track centre lines, named corners, sectors and checkpoints.
// Each track is a closed loop of control points, sampled into a dense
// polyline with Catmull-Rom smoothing. All distances are world units;
// one lap of Cliffside Coast is about 4,200 units.

export const TRACKS = [
  {
    id: 'cliffside',
    name: 'Cliffside Coast',
    lengthKm: '4.2 km',
    laps: 3,
    width: 150,
    surface: 'coastal asphalt',
    control: [
      [600, 500], [1500, 380], [2400, 420], [3100, 700], [3500, 1250],
      [3300, 1900], [2700, 2250], [2100, 2050], [1600, 2400], [900, 2350],
      [450, 1900], [350, 1200],
    ],
    corners: [
      { at: 0.06, name: 'Gull Turn' },
      { at: 0.22, name: 'Lighthouse Bend' },
      { at: 0.38, name: 'Cliff Drop' },
      { at: 0.55, name: 'Salt Spray Esses' },
      { at: 0.71, name: 'Harbour Hairpin' },
      { at: 0.88, name: 'Home Straight' },
    ],
  },
  {
    id: 'harbour',
    name: 'Harbour Hairpins',
    lengthKm: '3.1 km',
    laps: 4,
    width: 140,
    surface: 'harbour concrete',
    control: [
      [800, 700], [1800, 550], [2600, 800], [3000, 1500], [2600, 2100],
      [1700, 2250], [1100, 1850], [700, 1300],
    ],
    corners: [
      { at: 0.10, name: 'Dockside' },
      { at: 0.30, name: 'Crane Corner' },
      { at: 0.52, name: 'Fishmarket Hairpin' },
      { at: 0.74, name: 'Quay Sweep' },
      { at: 0.90, name: 'Flag Straight' },
    ],
  },
  {
    id: 'dune',
    name: 'Dune Ridge',
    lengthKm: '5.0 km',
    laps: 3,
    width: 160,
    surface: 'desert tarmac',
    control: [
      [500, 1500], [1100, 600], [2100, 450], [3000, 700], [3600, 1400],
      [3400, 2200], [2500, 2500], [1500, 2300], [700, 2100],
    ],
    corners: [
      { at: 0.08, name: 'Crest Rise' },
      { at: 0.26, name: 'Sandtrap Bend' },
      { at: 0.44, name: 'Ridge Drop' },
      { at: 0.62, name: 'Oasis Hairpin' },
      { at: 0.82, name: 'Mirage Straight' },
    ],
  },
];

// Sample a closed Catmull-Rom spline through the control points.
function sampleLoop(control, stepsPerSegment = 24) {
  const pts = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      pts.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return pts;
}

// Build the runtime track: dense points, cumulative distance, bounds.
export function buildTrack(def) {
  const pts = sampleLoop(def.control);
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[pts.length];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    def, pts, cum, total,
    bounds: { minX, minY, maxX, maxY },
    corners: def.corners.map((c) => ({ ...c, dist: c.at * total })),
    // Checkpoints at quarter, half and three-quarter lap keep lap counting honest.
    checkpoints: [0.25, 0.5, 0.75].map((f) => f * total),
  };
}

// Point and heading at a distance along the loop (wraps around the lap).
export function pointAt(track, dist) {
  const d = ((dist % track.total) + track.total) % track.total;
  let lo = 0, hi = track.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= d) lo = mid; else hi = mid;
  }
  const a = track.pts[lo];
  const b = track.pts[(lo + 1) % track.pts.length];
  const seg = track.cum[lo + 1] - track.cum[lo] || 1;
  const t = (d - track.cum[lo]) / seg;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

// Nearest centre-line distance for a world point (coarse scan, then refine).
export function nearestOnTrack(track, x, y) {
  let best = Infinity, bestI = 0;
  const step = 4;
  for (let i = 0; i < track.pts.length; i += step) {
    const dx = track.pts[i][0] - x, dy = track.pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; bestI = i; }
  }
  for (let i = bestI - step; i <= bestI + step; i++) {
    const j = ((i % track.pts.length) + track.pts.length) % track.pts.length;
    const dx = track.pts[j][0] - x, dy = track.pts[j][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; bestI = j; }
  }
  return { dist: track.cum[bestI], lateral: Math.sqrt(best) };
}

// Name of the sector (0-2) a lap distance sits in.
export function sectorName(dist, total) {
  const f = ((dist % total) + total) % total / total;
  return f < 1 / 3 ? 'SECTOR 1' : f < 2 / 3 ? 'SECTOR 2' : 'SECTOR 3';
}

// Name of the next named corner ahead of a lap distance.
export function nextCorner(track, dist) {
  const d = ((dist % track.total) + track.total) % track.total;
  for (const c of track.corners) if (c.dist > d + 40) return c;
  return track.corners[0];
}
