// What the screens share: the cellar, synchronization, the state of the interface and common texts.
import { createAlbum } from './album.js';
import { AppError } from './errors.js';
import { language, locale, t } from './i18n.js';
import { address, grapesOf } from './records.js';
import { createStore, deviceStorage } from './store.js';
import { branches, download, publish, synchronize, synchronizePhotos } from './sync.js';
import { createSyncer } from './syncer.js';
import { toast } from './dom.js';

export const storage = deviceStorage(localStorage);
export const store = createStore(storage);
export const album = createAlbum(() => indexedDB);
export const syncer = createSyncer({
  store, storage, synchronize, remote: { publish, branches, download },
  photos: (state, config, branch, stop) => synchronizePhotos(state, album, config, branch, stop),
});

/** @type {Interface} */
export const ui = {
  view: 'plan',
  moving: null, // id of the bottle being moved
  highlight: null, // id of the bottle or wine to point out on the map
  filters: { query: '', due: false, values: {} },
  // All are set by main.js.
  go: () => {},
  refresh: () => {},
  changeLanguage: () => {},
};

/** @param {unknown} error */
export const errorText = (error) => (error instanceof AppError
  ? t(`error.${error.code}`, ...error.details)
  : t('error.unexpected', error instanceof Error ? error.message : String(error)));

// Changes the cellar, or explains why it is not possible. Returns true on success.
/** @param {(state: Cellar) => void} action */
export function attempt(action) {
  return tried(() => store.change(action));
}

/** @param {() => void} work */
export function tried(work) {
  try {
    work();
    return true;
  } catch (error) {
    toast(errorText(error));
    return false;
  }
}

// The wishlist is saved with the first cellar, whatever the one displayed.
export const FIRST = 'main';

/** @param {CellarName | undefined} cellar */
const cellarLabel = (cellar) => cellar?.name ?? (cellar?.unreadable ? t('cellar.unreadable') : t('cellar.main'));
export const cellarNames = () => store.cellars().map((cellar) => ({ id: cellar.id, text: cellarLabel(cellar) }));
/** @param {string} id */
export const cellarNamed = (id) => cellarLabel(store.cellars().find((cellar) => cellar.id === id));

/** @param {BottleView | Wine | Wish} bottle */
export const label = (bottle) => [bottle.name, bottle.vintage].filter(Boolean).join(' ');
// What tells two wines with the same name apart.
/** @param {{ name: string, producer: string, appellation: string }} wine */
export const origin = (wine) => [wine.producer !== wine.name && wine.producer, wine.appellation].filter(Boolean).join(' · ');
/** @param {Position | null} position */
export const place = (position) => address(store.state, position) ?? t('plan.unplacedOne');
// The main variety first, one per line.
/** @param {{ grapes?: unknown }} wine */
export const formatGrapes = (wine) => grapesOf(wine).map(({ name, percent }) => (percent === null ? name : `${name} ${percent.toLocaleString(locale())} %`)).join('\n');
/** @param {number} price */
export const formatPrice = (price) => price.toLocaleString(locale(), { style: 'currency', currency: 'EUR' });
/** @param {number} alcohol */
export const formatAlcohol = (alcohol) => t('bottle.alcoholValue', alcohol.toLocaleString(locale()));
/** @param {number} size in cl */
export const formatVolume = (size) => `${size.toLocaleString(locale())} cl`;
/** @param {number} size in cl */
export const formatSize = (size) => {
  const volume = formatVolume(size);
  return size === 37.5 ? `${t('size.half')} (${volume})` : size === 150 ? `${t('size.magnum')} (${volume})` : volume;
};
/** @param {number} rating */
export const formatRating = (rating) => rating.toLocaleString(locale(), { maximumFractionDigits: 1 });
/** @param {string} date */
export const formatDate = (date, year = false) => new Date(date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: year ? 'numeric' : undefined });
/** @param {string} date */
export const formatMonth = (date) => new Date(date).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
/** @param {Date} date */
export const formatTime = (date) => date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/**
 * @param {BottleView | Wine | Wish} a
 * @param {BottleView | Wine | Wish} b
 */
export const compareNames = (a, b) => a.name.localeCompare(b.name, language()) || (a.vintage ?? 0) - (b.vintage ?? 0);
