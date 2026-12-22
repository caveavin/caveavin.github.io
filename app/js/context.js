// What the screens share: the cellar, synchronization, the state of the interface and common texts.
import { AppError } from './errors.js';
import { language, locale, t } from './i18n.js';
import { address, COLORS } from './model.js';
import { createStore } from './store.js';
import { synchronize } from './sync.js';
import { createSyncer } from './syncer.js';
import { el } from './dom.js';

export const store = createStore(localStorage);
export const syncer = createSyncer({ store, storage: localStorage, synchronize });

/** @type {Interface} */
export const ui = {
  view: 'plan',
  moving: null, // id of the bottle being moved
  filters: { query: '', color: '', due: false },
  // Both are set by main.js.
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
  try {
    store.change(action);
    return true;
  } catch (error) {
    alert(errorText(error));
    return false;
  }
}

/** @param {Bottle} bottle */
export const label = (bottle) => [bottle.name, bottle.vintage].filter(Boolean).join(' ');
/** @param {Position | null} position */
export const place = (position) => address(store.state, position) ?? t('plan.unplacedOne');
export const colorOptions = () => COLORS.map((value) => el('option', { value, textContent: t(`color.${value}`) }));
/** @param {number} price */
export const formatPrice = (price) => price.toLocaleString(locale(), { style: 'currency', currency: 'EUR' });
/** @param {string} date */
export const formatDate = (date) => new Date(date).toLocaleDateString(locale());
/** @param {Date} date */
export const formatTime = (date) => date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/**
 * @param {Bottle} a
 * @param {Bottle} b
 */
export const compareNames = (a, b) => a.name.localeCompare(b.name, language()) || (a.vintage ?? 0) - (b.vintage ?? 0);
