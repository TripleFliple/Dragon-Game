// Touch first (virtual stick left, buttons right), keyboard as a backup.
// A gamepad mapping can be added here later without touching the game code.

import { clamp } from './core.js';
const $ = id => document.getElementById(id);

export const ctrl = { mv: { x: 0, y: 0 }, tjs: { x: 0, y: 0 }, tJump: false, kJump: false, jumpHeld: false, jumpPressed: false, jumpReleased: false, holdT: 0, grabPressed: false, tBreath: false, tSprint: false, look: { dx: 0, dy: 0 } };
export const keys = {};

export function initInput(game) {
  const jumpDown = () => { if (!ctrl.jumpHeld) { ctrl.jumpPressed = true; ctrl.holdT = 0; } ctrl.jumpHeld = true; $('bJump').classList.add('held'); };
  const jumpUp = () => { ctrl.jumpHeld = ctrl.tJump || ctrl.kJump; if (!ctrl.jumpHeld) { ctrl.jumpReleased = true; $('bJump').classList.remove('held'); } };
  // double tap to sprint: touch the stick again (or press a direction key again) right after letting go
  let lastJoyEnd = -1e9; const keyUpT = {}, MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  const ptr = {}, joyEl = $('joy'), knob = $('knob'), touch = $('touch');
  touch.addEventListener('pointerdown', e => {
    e.preventDefault(); touch.setPointerCapture(e.pointerId);
    const joySide = document.body.classList.contains('swapped') ? e.clientX > innerWidth * .55 : e.clientX < innerWidth * .45;   // the stick can be on either side (menu)
    if (joySide && !Object.values(ptr).some(p => p.role === 'joy')) { ctrl.dblSprint = performance.now() - lastJoyEnd < 330; ptr[e.pointerId] = { role: 'joy', x: e.clientX, y: e.clientY }; joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; joyEl.classList.add('act'); }
    else ptr[e.pointerId] = { role: 'look', x: e.clientX, y: e.clientY };
  });
  touch.addEventListener('pointermove', e => {
    const p = ptr[e.pointerId]; if (!p) return;
    if (p.role === 'joy') { let dx = e.clientX - p.x, dy = e.clientY - p.y; const d = Math.hypot(dx, dy), R = 55; if (d > R) { dx *= R / d; dy *= R / d; } ctrl.mv.x = dx / R; ctrl.mv.y = -dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; }
    else { ctrl.look.dx += e.clientX - p.x; ctrl.look.dy += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; }
  });
  const endPtr = e => { const p = ptr[e.pointerId]; if (!p) return; if (p.role === 'joy') { lastJoyEnd = performance.now(); ctrl.dblSprint = false; ctrl.mv.x = ctrl.mv.y = 0; knob.style.transform = ''; joyEl.classList.remove('act'); joyEl.style.left = ''; joyEl.style.top = ''; } delete ptr[e.pointerId]; };
  touch.addEventListener('pointerup', endPtr); touch.addEventListener('pointercancel', endPtr);
  // jump doubles as a mini stick while held
  const bJ = $('bJump'), jk = $('jk'); let jOrg = null;
  bJ.addEventListener('pointerdown', e => { e.preventDefault(); bJ.setPointerCapture(e.pointerId); jOrg = { x: e.clientX, y: e.clientY, id: e.pointerId }; ctrl.tJump = true; jumpDown(); jk.style.display = 'block'; jk.style.transform = ''; });
  bJ.addEventListener('pointermove', e => { if (!jOrg || e.pointerId !== jOrg.id) return; let dx = e.clientX - jOrg.x, dy = e.clientY - jOrg.y; const d = Math.hypot(dx, dy), R = 45; if (d > R) { dx *= R / d; dy *= R / d; } ctrl.tjs.x = Math.abs(dx) > 8 ? dx / R : 0; ctrl.tjs.y = Math.abs(dy) > 8 ? -dy / R : 0; jk.style.transform = `translate(${dx}px,${dy}px)`; });
  const jEnd = e => { if (!jOrg || e.pointerId !== jOrg.id) return; jOrg = null; ctrl.tJump = false; ctrl.tjs.x = ctrl.tjs.y = 0; jk.style.display = 'none'; jumpUp(); };
  bJ.addEventListener('pointerup', jEnd); bJ.addEventListener('pointercancel', jEnd);
  $('bGrab').addEventListener('pointerdown', e => { e.preventDefault(); ctrl.grabPressed = true; });
  const bB = $('bBreath'); bB.addEventListener('pointerdown', e => { e.preventDefault(); bB.setPointerCapture(e.pointerId); ctrl.tBreath = true; });
  ['pointerup', 'pointercancel'].forEach(n => bB.addEventListener(n, () => { ctrl.tBreath = false; }));
  ['bJump', 'bGrab', 'bBreath', 'bPower', 'roarBtn'].forEach(id => $(id).addEventListener('contextmenu', e => e.preventDefault()));
  $('roarBtn').addEventListener('pointerdown', e => { e.preventDefault(); game.contest && game.contest.tap(); });
  addEventListener('keydown', e => {
    if (game.phase !== 'game') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return; keys[e.code] = true;
    if (MOVE.includes(e.code) && performance.now() - (keyUpT[e.code] || -1e9) < 330) ctrl.dblSprint = true;
    if (e.code === 'Space') { ctrl.kJump = true; jumpDown(); if (game.contest) game.contest.tap(); }
    if (e.code === 'KeyG' || e.code === 'Enter') ctrl.grabPressed = true;
    if (e.code === 'KeyR') game.ui.cyclePower();
    if (e.code === 'KeyM') game.ui.openMap();
    if (e.code === 'Escape') game.ui.openMenu();
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (MOVE.includes(e.code)) { keyUpT[e.code] = performance.now(); if (!MOVE.some(k => keys[k])) ctrl.dblSprint = false; } if (e.code === 'Space') { ctrl.kJump = false; jumpUp(); } });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; ctrl.kJump = false; jumpUp(); });
  return { endFrame() { ctrl.jumpPressed = false; ctrl.jumpReleased = false; ctrl.grabPressed = false; ctrl.look.dx = ctrl.look.dy = 0; } };
}
export { clamp };
