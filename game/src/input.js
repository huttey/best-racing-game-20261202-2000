// input.js — keyboard and mouse state, shared by the menu and the race.
// Keys are read live each frame; the mouse reports clicks in canvas pixels.

export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, clicked: false, down: false };
  const onKey = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    keys.add(e.key.toLowerCase());
  };
  const onKeyUp = (e) => keys.delete(e.key.toLowerCase());
  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  };
  const onDown = (e) => { onMove(e); mouse.down = true; mouse.clicked = true; };
  const onUp = () => { mouse.down = false; };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);
  return { keys, mouse };
}

// Racing controls from the live key set.
export function raceInput(input) {
  const k = input.keys;
  return {
    up: k.has('arrowup') || k.has('w'),
    down: k.has('arrowdown') || k.has('s'),
    left: k.has('arrowleft') || k.has('a'),
    right: k.has('arrowright') || k.has('d'),
    brake: k.has(' '),
  };
}

// True once when a key was pressed since the last frame; callers clear it.
export function pressed(input, ...names) {
  for (const n of names) if (input.keys.has(n)) return true;
  return false;
}

export function consumeClick(input) {
  const c = input.mouse.clicked;
  input.mouse.clicked = false;
  return c;
}
