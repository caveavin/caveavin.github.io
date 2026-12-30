// Building blocks shared by the screens and the dialogs: icons, and rows of a list.
import { compact, el, svg } from './dom.js';
import { t } from './i18n.js';
import { isGlass, isOutside, stars } from './records.js';

/** @type {Record<string, string>} Drawn on a 24 x 24 grid. */
const PATHS = {
  plan: 'M5.5 4h13A2.500 2.500 0 0 1 21 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 17.500v-11A2.500 2.500 0 0 1 5.500 4zM3 12h18M8 8h.01M12.500 8h.01M11.500 16h.01M16 16h.01',
  list: 'M10 3h4v5c2 1.200 3 2.800 3 5v6.500a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 19.500V13c0-2.200 1-3.800 3-5zM7 14h10',
  wishes: 'M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z',
  history: 'M7 3h10l.6 5.500a5.600 5.600 0 0 1-11.200 0zM12 14v7M8.500 21h7M6.700 8h10.600',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  add: 'M12 5v14M5 12h14',
  cross: 'M6 6l12 12M18 6L6 18',
  less: 'M5 12h14',
  down: 'm7 10 5 5 5-5',
  next: 'm9 6 6 6-6 6',
  back: 'M20 12H5M11 6l-6 6 6 6',
  search: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4.500 4.500',
  filter: 'M4 7h16M7 12h10M10 17h4',
  check: 'm5 12.500 4.500 4.500L19 7.500',
  move: 'M12 3v18M3 12h18M12 3 9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500',
  edit: 'M4 20l1-4L16.500 4.500l3 3L8 19z',
  unplace: 'M12 15V4M8 8l4-4 4 4M5 15v5h14v-5',
  remove: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  download: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  about: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 11v5M12 8v.01',
  language: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17',
  synced: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 11a3.800 3.800 0 0 1-.5 7.500zM9.500 14l2 2 3.500-3.500',
  syncing: 'M19.500 9A8 8 0 0 0 5 8M4.500 4v4.500H9M4.500 15A8 8 0 0 0 19 16M19.500 20v-4.500H15',
  offline: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 11a3.800 3.800 0 0 1-.5 7.500zM4 4l16 16',
  warning: 'M12 4 2.500 20h19zM12 10v4.500M12 17.200v.01',
};

/** @param {string} name */
export const icon = (name) => svg(PATHS[name]);

// A button with an icon and a text. The text can be hidden from view, but is still read aloud.
/**
 * @param {string} name
 * @param {string} text
 * @param {() => void} onclick
 * @param {string} className
 */
export const iconButton = (name, text, onclick, className = '') => el('button', { type: 'button', onclick, className }, icon(name), el('span', { textContent: text }));

/**
 * @param {string} title
 * @param {string | null | undefined} detail
 */
export const rowText = (title, detail) => el('span', { className: 'text' }, el('span', { className: 'name', textContent: title }), detail ? el('small', { textContent: detail }) : null);

// A line of a list that opens something.
/**
 * @param {string} glyph
 * @param {string} title
 * @param {string | null | undefined} detail
 * @param {() => void} onclick
 * @param {{ className?: string, end?: string | null }} options
 */
export const row = (glyph, title, detail, onclick, { className = '', end = 'next' } = {}) => el('button', { type: 'button', onclick, className: `row ${className}` },
  icon(glyph), rowText(title, detail), end && icon(end));

/** @param {(Node | false | null | undefined | '')[]} rows */
export const group = (...rows) => el('div', { className: 'group' }, ...compact(rows));

// The bottom of a bottle, with the last two digits of its vintage.
/** @param {BottleView | Wine | Wish} bottle */
export const cap = (bottle) => el('span', { className: `cap ${bottle.color}`, textContent: shortVintage(bottle) });

/** @param {BottleView | Wine | Wish} bottle */
export const shortVintage = ({ vintage }) => (vintage ? String(vintage).slice(-2) : '');

// What became of a bottle of the journal.
/** @param {Bottle} bottle */
export function goneMark(bottle) {
  if (bottle.given) return el('span', { className: 'tag given', textContent: t('gift.tag') });
  if (!isOutside(bottle)) return starRating(bottle);
  return el('span', { className: 'amount' }, ...compact([el('span', { className: 'tag outside', textContent: t('outside.tag') }), starRating(bottle)]));
}

// Where, for whom, for what occasion, whether by the glass, with what dishes, and the impressions.
// "apart" leaves out the place and the occasion, already told of the whole outing.
/** @param {Bottle} bottle */
export const goneDetails = (bottle, apart = false) => [!apart && !bottle.given && bottle.place, bottle.givenTo, !apart && bottle.occasion, isGlass(bottle) && t('size.glass'), !bottle.given && bottle.dishes, bottle.comment].filter(Boolean).join(' · ');

/** @param {Bottle} bottle */
function starRating(bottle) {
  const count = stars(bottle);
  if (!count) return null;
  const node = el('span', { className: 'stars', textContent: '★'.repeat(count) });
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', t('drink.stars', count));
  return node;
}
