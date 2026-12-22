// What the screens share: the cellar, synchronization, the state of the interface and common texts.
import { language, locale, t } from './i18n.js';
import { address, COLORS } from './model.js';
import { createStore } from './store.js';
import { synchronize } from './sync.js';
import { createSyncer } from './syncer.js';
import { el } from './dom.js';

export const store = createStore(localStorage);
export const syncer = createSyncer({ store, storage: localStorage, synchronize });

export const ui = {
  view: 'plan',
  moving: null, // id of the bottle being moved
  filters: { query: '', color: '', due: false },
  refresh: () => {}, // redraws the page, set by main.js
};

export const errorText = (error) => (error.code ? t(`error.${error.code}`, ...error.details) : t('error.unexpected', error.message));

// Changes the cellar, or explains why it is not possible. Returns true on success.
export function attempt(action) {
  try {
    store.change(action);
    return true;
  } catch (error) {
    alert(errorText(error));
    return false;
  }
}

export const label = (bottle) => [bottle.name, bottle.vintage].filter(Boolean).join(' ');
export const place = (position) => address(store.state, position) ?? t('plan.unplacedOne');
export const colorOptions = () => COLORS.map((value) => el('option', { value, textContent: t(`color.${value}`) }));
export const formatPrice = (price) => price.toLocaleString(locale(), { style: 'currency', currency: 'EUR' });
export const formatDate = (date) => new Date(date).toLocaleDateString(locale());
export const formatTime = (date) => date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const compareNames = (a, b) => a.name.localeCompare(b.name, language()) || (a.vintage ?? 0) - (b.vintage ?? 0);
