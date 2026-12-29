// Little pictures for the panel by the mini-map: what the dragon carries, and its pets. Drawn as SVG, so they stay sharp.
import { LOOKS } from './friends.js';

const svg = s => `<svg viewBox="0 0 40 40" aria-hidden="true">${s}</svg>`, L = 'stroke="#2b2140" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
const gem = (a, b) => svg(`<path d="M11 8h18l7 9-16 17L4 17z" fill="${a}" ${L}/><path d="M11 8l4 9h10l4-9M15 17l5 17 5-17M4 17h32" fill="none" ${L} stroke-width="1.1"/><path d="M15 17h10l-5 17z" fill="${b}" opacity=".65"/>`);
const pearl = svg(`<path d="M4 23c0 8 7 12 16 12s16-4 16-12z" fill="#f2a9bd" ${L}/><circle cx="20" cy="18" r="10" fill="#f7f5ff" ${L}/><circle cx="16.5" cy="14.5" r="3" fill="#fff"/><path d="M13 23a9 9 0 0 0 14 0" fill="none" stroke="#cfc8ea" stroke-width="2"/>`);
const PICS = {
  gem: gem('#9b6bff', '#e2d2ff'), ruby: gem('#e8344e', '#ffc0c8'), sapphire: gem('#3a7bea', '#c4dcff'), pearl,
  shell: svg(`<path d="M20 34C9 30 3 22 6 13c3-3 6-2 8 0 1-5 4-7 6-7s5 2 6 7c2-2 5-3 8 0 3 9-3 17-14 21z" fill="#ffb7cf" ${L}/><path d="M20 33V8M18 32L10 14M22 32l8-18" fill="none" ${L} stroke-width="1.2"/>`),
  feather: svg(`<path d="M9 33C7 18 16 6 33 5c1 14-7 25-22 24z" fill="#6fd3ff" ${L}/><path d="M6 36C13 25 20 17 28 11M16 24l1-8M20 20l9 0M13 28l10 0" fill="none" ${L} stroke-width="1.3"/>`),
  coin: svg(`<circle cx="20" cy="20" r="15" fill="#ffc92e" ${L}/><circle cx="20" cy="20" r="10.5" fill="#ffe07a" stroke="#c98a10" stroke-width="1.4"/><path d="M20 12.500l2.3 4.9 5.3.7-3.9 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3-3.9-3.7 5.3-.7z" fill="#e09a14"/>`),
  crown: svg(`<path d="M5 31L4 12l9 8 7-13 7 13 9-8-1 19z" fill="#ffc92e" ${L}/><path d="M5 27h30" ${L}/><circle cx="20" cy="23" r="2.6" fill="#e8344e"/><circle cx="11.5" cy="24" r="1.9" fill="#3a7bea"/><circle cx="28.5" cy="24" r="1.9" fill="#3a7bea"/>`),
  cup: svg(`<path d="M11 6h18c0 11-3 17-9 17S11 17 11 6z" fill="#d5dbe6" ${L}/><path d="M11 9H5c0 6 3 9 8 9M29 9h6c0 6-3 9-8 9M20 23v7M13 34c0-3 3-4 7-4s7 1 7 4z" fill="#d5dbe6" ${L}/><path d="M15 10c0 5 1 7 3 9" fill="none" stroke="#fff" stroke-width="2"/>`),
  necklace: svg(`<path d="M6 6c0 14 6 19 14 19S34 20 34 6" fill="none" stroke="#e0a020" stroke-width="3.5" stroke-dasharray="1 4.2" stroke-linecap="round"/><path d="M20 22l6 6-6 8-6-8z" fill="#e8344e" ${L}/>`),
  scale: svg(`<path d="M20 5c9 4 13 9 13 17-1 7-6 11-13 13C13 33 8 29 7 22 7 14 11 9 20 5z" fill="#3cc9a4" ${L}/><path d="M20 11c5 3 7 6 7 11-1 4-3 6-7 8-4-2-6-4-7-8 0-5 2-8 7-11z" fill="#a5f0da" opacity=".7"/>`),
  parcel: svg(`<path d="M6 14l14-6 14 6v15l-14 7-14-7z" fill="#d99a55" ${L}/><path d="M6 14l14 6 14-6M20 20v16" fill="none" ${L}/><path d="M13 11l14 6v6" fill="none" stroke="#ff5d7a" stroke-width="3"/>`),
  bell: svg(`<path d="M20 6c8 0 10 7 10 13 0 5 2 7 4 9H6c2-2 4-4 4-9 0-6 2-13 10-13z" fill="#ffc92e" ${L}/><path d="M16 29c0 5 8 5 8 0" fill="#e09a14" ${L}/><path d="M17 6c0-4 6-4 6 0" fill="none" ${L} stroke-width="2.4"/><path d="M15 13c-1 2-1 5-1 8" stroke="#fff3c0" stroke-width="2.4" fill="none" stroke-linecap="round"/>`),
  spoon: svg(`<path d="M20 17l0 18" stroke="#2b2140" stroke-width="6" stroke-linecap="round"/><path d="M20 17l0 18" stroke="#d5dbe6" stroke-width="3" stroke-linecap="round"/><ellipse cx="20" cy="11.5" rx="7" ry="8.5" fill="#d5dbe6" ${L}/><ellipse cx="18.5" cy="10" rx="3" ry="4.5" fill="#fff"/>`),
  scarf: svg(`<path d="M6 12c6-6 22-6 28 0 1 4-1 7-3 8-6 3-16 3-22 0-3-1-4-4-3-8z" fill="#e23b3b" ${L}/><path d="M22 20l9-1 3 15-10 1z" fill="#e23b3b" ${L}/><path d="M12 14c5-2 11-2 16 0M25 27l8-1" fill="none" stroke="#ffc0c0" stroke-width="2.4" stroke-linecap="round"/><path d="M25 35v3M29 34.500v3M33 34v3" ${L}/>`),
  boat: svg(`<path d="M19 4v22" ${L} stroke-width="2.4"/><path d="M21 5c8 4 11 11 11 18H21z" fill="#fff" ${L}/><path d="M17 9c-6 4-9 9-9 14h9z" fill="#ff8aa0" ${L}/><path d="M4 26h32c-2 7-5 9-9 9H13c-4 0-7-2-9-9z" fill="#3fb8b0" ${L}/>`),
  music: svg(`<path d="M6 18h28v16H6z" fill="#b06a3a" ${L}/><path d="M6 18l4-5h20l4 5z" fill="#d99a55" ${L}/><circle cx="20" cy="26" r="4" fill="#ffc92e" ${L}/><path d="M15 11V4l9-2v7" fill="none" ${L} stroke-width="1.8"/><circle cx="13.5" cy="11" r="2.3" fill="#2b2140"/><circle cx="22.5" cy="9" r="2.3" fill="#2b2140"/>`),
  kite: svg(`<path d="M22 3l11 12-14 13L9 12z" fill="#ff8f3a" ${L}/><path d="M22 3l-3 25M9 12l24 3" fill="none" ${L} stroke-width="1.2"/><path d="M22 3l11 12-12.5-1.500z" fill="#6fd3ff" ${L} stroke-width="1"/><path d="M19 28c-2 4 4 4 1 9M16 31l6 2M18 35l5 1" fill="none" ${L}/>`),
  book: svg(`<path d="M7 7h22c3 0 4 2 4 4v22H11c-3 0-4-2-4-4z" fill="#3a7bea" ${L}/><path d="M8 29c0-2 1-3 4-3h21v7H11c-2 0-3-2-3-4z" fill="#fffaf0" ${L}/><path d="M14 13h12" stroke="#ffe07a" stroke-width="3" stroke-linecap="round"/>`)
};
export function itemPic(i) {
  const n = i.name.toLowerCase(), k = [['crown', 'crown'], ['necklace', 'necklace'], ['locket', 'necklace'], ['cup', 'cup'], ['scale', 'scale'], ['ruby', 'ruby'], ['sapphire', 'sapphire'], ['bell', 'bell'], ['spoon', 'spoon'], ['scarf', 'scarf'], ['boat', 'boat'], ['music', 'music'], ['kite', 'kite'], ['storybook', 'book']].find(([w]) => new RegExp(`\\b${w}\\b`).test(n));
  return PICS[k ? k[1] : i.quest ? 'parcel' : i.kind] || PICS.parcel;
}
// a cat or dog face in the pet's own colours, with its own collar
export function petPic(p) {
  const [main, acc, ears] = LOOKS[p.kind][p.look], eyes = `<circle cx="14.5" cy="19" r="2.1" fill="#2b2140"/><circle cx="25.5" cy="19" r="2.1" fill="#2b2140"/><circle cx="15.2" cy="18.3" r=".7" fill="#fff"/><circle cx="26.2" cy="18.3" r=".7" fill="#fff"/>`, collar = `<path d="M11 32c5 4 13 4 18 0" fill="none" stroke="${p.collar}" stroke-width="3.6" stroke-linecap="round"/><circle cx="20" cy="36" r="2" fill="#ffc92e" stroke="#2b2140" stroke-width=".8"/>`;
  if (p.kind === 'cat') return svg(`<path d="M7 19L7 4l10 6h6l10-6v15c1 10-5 15-13 15S6 29 7 19z" fill="${main}" ${L}/><path d="M10 9.500v6l4.5-3.500zM30 9.500v6l-4.5-3.500z" fill="#f5a3b5"/><ellipse cx="20" cy="26" rx="7" ry="5" fill="${acc}"/>${eyes}<path d="M18.5 23h3L20 25z" fill="#e8708a" ${L} stroke-width=".8"/><path d="M20 25c0 2-3 3-4 1.500M20 25c0 2 3 3 4 1.500M10 24l-7-1M10 26.500L4 28M30 24l7-1M30 26.500l6 1.5" fill="none" ${L} stroke-width="1"/>${collar}`);
  const ear = ears === 'up' ? `<path d="M8 17L8 4l9 6zM32 17L32 4l-9 6z" fill="${main}" ${L}/>` : '', flop = ears === 'up' ? '' : `<path d="M11 9C4 8 2 15 4 24c4 2 7-3 8-9zM29 9c7-1 9 6 7 15-4 2-7-3-8-9z" fill="${main}" ${L}/><path d="M11 9C4 8 2 15 4 24c4 2 7-3 8-9zM29 9c7-1 9 6 7 15-4 2-7-3-8-9z" fill="#000" opacity=".16"/>`;
  return svg(`${ear}<path d="M20 7c9 0 12 6 12 14s-5 13-12 13S8 29 8 21 11 7 20 7z" fill="${main}" ${L}/>${flop}<ellipse cx="20" cy="26" rx="7.5" ry="6" fill="${acc}"/>${eyes}<ellipse cx="20" cy="23.5" rx="3" ry="2.2" fill="#2b2140"/><path d="M20 25.500v2.500M16.5 28c1 2 6 2 7 0" fill="none" ${L} stroke-width="1.1"/><path d="M18.5 29.300h3c0 3.5-3 3.5-3 0z" fill="#ff7f9a"/>${collar}`);
}
export const BAG = svg(`<path d="M14 11V8c0-6 12-6 12 0v3" fill="none" ${L} stroke-width="2.4"/><path d="M8 18c0-6 4-8 12-8s12 2 12 8v14c0 2-1 4-4 4H12c-3 0-4-2-4-4z" fill="#c9773a" ${L}/><path d="M8 19c4 5 20 5 24 0" fill="none" ${L}/><path d="M13 26h14v7H13z" fill="#e9a86a" ${L}/><path d="M18 20h4v5h-4z" fill="#ffc92e" ${L}/>`);
export const EMPTY_ITEM = svg('<path d="M11 8h18l7 9-16 17L4 17z" fill="#2b2140"/>');
const paw = c => svg(`<g fill="${c}"><ellipse cx="20" cy="26" rx="8" ry="6.5"/><ellipse cx="8.5" cy="19" rx="3.2" ry="4.2"/><ellipse cx="15.5" cy="12" rx="3.2" ry="4.5"/><ellipse cx="24.5" cy="12" rx="3.2" ry="4.5"/><ellipse cx="31.5" cy="19" rx="3.2" ry="4.2"/></g>`);
export const EMPTY_PET = paw('#2b2140'), PAW = paw('#c9773a');
