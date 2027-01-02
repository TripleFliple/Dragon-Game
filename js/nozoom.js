// Keeps the page itself from zooming on phones and tablets. iPhones and iPads ignore "user-scalable=no",
// so a quick double tap or a pinch could enlarge the page, and the game's own touch handling then blocked the way back.
// The big map's pinch is not affected: it uses pointer events.
const vv = window.visualViewport, root = document.documentElement;
const zoomed = () => !!vv && vv.scale > 1.02;
const quiet = { passive: false };

// pinches: Safari's own event, then any other browser
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => { if (!zoomed()) e.preventDefault(); }, quiet);
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !zoomed() && e.cancelable) e.preventDefault(); }, quiet);
// double taps: the game controls listen to pointer events, so the browser has no use for these touches
for (const id of ['touch', 'bJump', 'bGrab', 'bBreath', 'roarBtn']) document.getElementById(id).addEventListener('touchstart', e => { if (!zoomed() && e.cancelable) e.preventDefault(); }, quiet);
document.addEventListener('dblclick', e => e.preventDefault());
// everywhere else (menus, egg screen): swallow the second of two quick taps and press the button ourselves, so fast tapping still counts
let lastTap = -1e9, startX = 0, startY = 0;
document.addEventListener('touchstart', e => { const t = e.changedTouches[0]; startX = t.clientX; startY = t.clientY; }, { passive: true });
document.addEventListener('touchend', e => {
  const t = e.changedTouches[0], tap = !e.touches.length && Math.hypot(t.clientX - startX, t.clientY - startY) < 12, second = tap && e.timeStamp - lastTap < 400;
  lastTap = tap ? e.timeStamp : -1e9;
  if (!second || zoomed() || !e.cancelable || e.defaultPrevented || e.target.closest('input,#touch,.ab:not(#bPower),#roarBtn')) return;
  e.preventDefault();
  e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY }));
}, quiet);

// Way out if the page is zoomed anyway (a phone's accessibility zoom, a zoom kept from before a reload):
// ask the browser to go back to normal size, and let pinches through until it has.
const meta = document.querySelector('meta[name=viewport]'), view = meta.content;
let timer = 0;
function check() {
  const z = zoomed(); root.classList.toggle('zoomed', z);
  clearTimeout(timer);
  if (z) timer = setTimeout(() => {
    if (!zoomed()) return;
    meta.content = view + ',minimum-scale=1.0001'; setTimeout(() => { meta.content = view; }, 60);
  }, 250);
}
if (vv) { vv.addEventListener('resize', check); addEventListener('pageshow', check); check(); }
