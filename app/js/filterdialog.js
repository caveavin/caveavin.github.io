// The dialog of the filters.

import { icon } from './components.js';
import { store, ui } from './context.js';
import { button, closeDialog, el, showDialog } from './dom.js';
import { filterChoices, FILTERS, matches } from './filters.js';
import { t } from './i18n.js';
import * as records from './records.js';
import { heading } from './sheets.js';

/** @type {Record<string, () => string>} */
const FILTER_TITLES = {
  color: () => t('bottle.color'), appellation: () => t('bottle.appellation'), producer: () => t('bottle.producer'), vintage: () => t('bottle.vintage'),
  grape: () => t('bottle.grapes'), pairing: () => t('bottle.pairings'), town: () => t('bottle.town'),
};

/**
 * @param {string} filter
 * @param {FilterChoice} choice
 */
export const choiceText = (filter, { key, name }) => (filter === 'color' ? t(`color.${key}`) : name);

export function clearFilters() {
  ui.filters.due = false;
  ui.filters.values = {};
  ui.refresh();
}

// A choice counts at once: the screen behind follows, and there is nothing to confirm.
export function openFilters() {
  const { filters } = ui;
  const show = button('', closeDialog, 'primary');
  const clear = button(t('filter.clear'), () => { clearFilters(); openFilters(); }, 'quiet');
  const update = () => {
    ui.refresh();
    show.textContent = t('filter.show', records.stock(store.state).filter((b) => matches(b, filters.query, filters)).length);
    clear.disabled = !filters.due && !Object.values(filters.values).some((keys) => keys.length);
  };
  /**
   * @param {{ name: string, value?: string, checked: boolean }} props
   * @param {(checked: boolean) => void} choose
   * @param {...(Node | string | false)} content
   */
  const chip = (props, choose, ...content) => {
    const input = el('input', { type: 'checkbox', ...props, onchange: () => { choose(input.checked); update(); } });
    return el('label', { className: 'chip' }, input, ...content);
  };
  const choices = filterChoices(store.state);
  const parts = FILTERS.filter((filter) => choices[filter].length).map((filter) => {
    const title = FILTER_TITLES[filter]();
    const chosen = () => filters.values[filter] ?? [];
    const summary = el('small');
    const summarize = () => { summary.textContent = choices[filter].filter(({ key }) => chosen().includes(key)).map((choice) => choiceText(filter, choice)).join(', '); };
    const chips = el('div', { className: 'choices' }, ...choices[filter].map((choice) => chip({ name: filter, value: choice.key, checked: chosen().includes(choice.key) }, (checked) => {
      filters.values[filter] = [...chosen().filter((key) => key !== choice.key), ...(checked ? [choice.key] : [])];
      summarize();
    }, filter === 'color' && el('span', { className: `dot ${choice.key}` }), choiceText(filter, choice))));
    if (filter === 'color') return el('fieldset', {}, el('legend', { textContent: title }), chips);
    summarize();
    chips.setAttribute('role', 'group');
    chips.ariaLabel = title;
    return el('details', { open: chosen().length > 0 }, el('summary', {}, el('span', {}, title, summary), icon('down')), chips);
  });
  update();
  showDialog(el('div', { className: 'picker' },
    heading(t('filter.title')),
    el('div', { className: 'choices' }, chip({ name: 'due', checked: filters.due }, (checked) => { filters.due = checked; }, t('filter.due'))),
    ...parts,
    el('div', { className: 'actions' }, clear, show)));
}
