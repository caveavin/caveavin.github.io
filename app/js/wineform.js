// The form for a wine, in the cellar or in the wishlist.

import { createCompletion } from './completion.js';
import { icon } from './components.js';
import { formatVolume, label, origin } from './context.js';
import { $, button, closeDialog, el, paint } from './dom.js';
import { isNamed } from './filters.js';
import { grapePicker, searchList } from './grapepicker.js';
import { t } from './i18n.js';
import { mend } from './label.js';
import { backPhoto, photoButtons, photoChoice, readFront, unsaved } from './labelphotos.js';
import { readPhoto } from './photo.js';
import * as records from './records.js';
import { actions, heading, showSheet } from './sheets.js';
import { fold } from './text.js';
import { readWines, suggest } from './wines.js';

/** @type {(keyof WineDetails)[]} */
export const COMPLETED = ['drinkFrom', 'drinkTo', 'town', 'pairings', 'alcohol']; // from a label, besides the grape varieties
/** @type {(keyof WineDetails)[]} */
const WINE_FIELDS = ['name', 'color', 'vintage', 'producer', 'appellation', ...COMPLETED];
const YEAR = { min: 1800, max: 2200, inputMode: 'numeric' };
const ALCOHOL = { min: 0, max: 100, step: 'any', inputMode: 'decimal' };
const SIZE = { min: 1, max: 3000, step: 'any', inputMode: 'decimal' };
export const PRICE = { min: 0, step: '0.01', inputMode: 'decimal' };

// The form for a wine, in the cellar or in the wishlist.
/**
 * @param {object} options
 * @param {string} options.title
 * @param {Record<string, any>} options.current values shown at first
 * @param {(Node | null)[]} [options.before] fields placed before the name
 * @param {Wine[]} [options.known] wines that can be chosen to fill in the form
 * @param {boolean} [options.scan] whether a photo of the label can fill in the form
 * @param {boolean} [options.keep] whether this photo can be kept with the wine. It is then in "fields.photo", and that of the back label, if any, in "fields.backPhoto". "better" and "backBetter" replace them once ready
 * @param {boolean} [options.quantity] whether to ask for a number of bottles
 * @param {string} [options.quantityText]
 * @param {string} [options.notesText]
 * @param {(input: ReturnType<typeof inputs>) => Node[]} [options.main] other fields always visible
 * @param {(input: ReturnType<typeof inputs>, grapes: Node) => Node[]} options.more fields under "more details", after the usual ones
 * @param {string[]} options.details names of the fields under "more details", opened if one is filled in
 * @param {Node | null} [options.after] shown just before the buttons
 * @param {{ text: string, open: (fields: Fields) => void } | null} [options.another] a second button, which saves and then opens another form
 * @param {(fields: Fields) => boolean} options.save returns true to close the form
 */
export function openWineForm({ title, current, before = [], known = [], scan = false, keep = false, quantity = true, quantityText = t('bottle.quantity'), notesText = t('bottle.notes'), main = () => [], more, details, after = null, another = null, save }) {
  const input = inputs(current);
  const grapes = grapePicker(current);
  /** @type {(name: string) => any} */
  const field = (name) => form.elements.namedItem(name);
  const chosenColor = () => ({ color: field('color').value });
  const follow = () => { if (form.isConnected) paint($('dialog'), chosenColor().color); };
  const hidden = el('details', { open: ['producer', 'appellation', 'notes', ...details].some((name) => current[name]) },
    el('summary', {}, el('span', { textContent: t('form.more') }), icon('down')),
    input('producer', t('bottle.producer')),
    input('appellation', t('bottle.appellation')),
    ...more(input, grapes.node),
    el('label', { className: 'field', textContent: notesText }, el('textarea', { name: 'notes', rows: 3, value: current.notes ?? '' })));
  const choice = photoChoice();
  const kept = el('input', { type: 'checkbox', onchange: () => { choice.node.hidden = !kept.checked; } });
  const keeping = el('label', { className: 'check', hidden: true }, kept, el('span', { textContent: t('photo.keep') }));
  /** @param {Record<string, any>} values */
  const fill = (values) => {
    for (const [name, value] of Object.entries(values)) field(name).value = value;
    follow();
    if (values.producer || values.appellation || values.size || COMPLETED.some((name) => values[name])) hidden.open = true;
  };
  const labels = createCompletion({
    value: (name) => field(name).value,
    fill,
    grapes: grapes.read,
    showGrapes: (varieties) => { grapes.show({ grapes: varieties }); if (varieties.length) hidden.open = true; },
  });
  const back = backPhoto((lines) => {
    const { filled, undated } = labels.back(lines);
    return undated ? t('label.undated') : filled ? t('label.completed') : t('label.nothingNew');
  });
  const again = searchList(t('filter.search'), (typed) => {
    const wanted = fold(typed);
    return known.filter((wine) => isNamed(wine, typed))
      .sort((a, b) => Number(fold(b.name).startsWith(wanted)) - Number(fold(a.name).startsWith(wanted)))
      .map((wine) => ({ text: [label(wine), origin(wine)].filter(Boolean).join(' · '), choose: () => {
        labels.known(Object.fromEntries(WINE_FIELDS.map((name) => [name, wine[name] ?? ''])), wine);
        again.close(label(wine));
        top.focus({ preventScroll: true }); // the keyboard of the phone goes away
      } }));
  });
  const suggestions = el('fieldset', { className: 'suggestions', hidden: true });
  const top = heading(title);
  if (known.length) {
    // The keyboard of the phone must not cover the wines to choose from. Without another element to focus, the browser
    // takes the list, which an iPhone then opens.
    top.tabIndex = -1;
    top.autofocus = true;
  }
  let goesOn = false;
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      /** @type {Fields} */
      const fields = Object.fromEntries(new FormData(form));
      if (!keeping.hidden && kept.checked) Object.assign(fields, { photo: choice.read(), better: choice.later() });
      const other = back.read();
      if (other) Object.assign(fields, { backPhoto: other, backBetter: back.later() });
      fields.read = labels.untouched();
      if (!save(grapes.node.isConnected && !grapes.node.disabled ? { ...fields, grapes: grapes.read() } : fields)) return;
      closeDialog();
      if (goesOn) another?.open(fields);
    },
  },
  top,
  ...before,
  known.length > 0 && el('label', { className: 'field', textContent: t('form.known') }, again.search),
  known.length > 0 && again.choices,
  scan && photoButtons(async (file, say) => {
    say(t('label.reading'));
    keeping.hidden = true;
    let upright = null;
    if (keep) {
      const flat = await unsaved(choice.node, () => choice.offer(file));
      kept.checked = true;
      choice.node.hidden = keeping.hidden = back.node.hidden = false;
      upright = await flat?.turn?.();
      if (!form.isConnected) return; // saved meanwhile
    }
    const lines = mend(upright?.lines ?? await (keep ? readFront(file, choice) : readPhoto(file)));
    if (!form.isConnected) return;
    const filled = labels.front(lines, keep);
    propose(lines);
    say(filled ? t('label.filled') : t('label.nothing'));
  }),
  scan && keep && keeping,
  scan && keep && choice.node,
  scan && keep && back.node,
  input('name', t('bottle.name'), 'text', { required: true, autofocus: !known.length }),
  suggestions,
  el('fieldset', { className: 'choices' },
    el('legend', { textContent: t('bottle.color') }),
    ...records.COLORS.map((color) => el('label', { className: 'chip' },
      el('input', { type: 'radio', name: 'color', value: color, checked: color === (current.color ?? 'rouge') }),
      el('span', { className: `dot ${color}` }), t(`color.${color}`)))),
  el('div', { className: 'pair' },
    input('vintage', t('bottle.vintage'), 'number', YEAR),
    quantity && input('quantity', quantityText, 'number', { min: 1, max: 100, value: current.quantity ?? 1, required: true, inputMode: 'numeric' })),
  ...main(input),
  hidden,
  after,
  // Not a submit button: the first one of a form is what the Enter key uses. The form is sent, or refused, before "requestSubmit" returns.
  another && button(another.text, () => { goesOn = true; form.requestSubmit(); goesOn = false; }, 'tonal wide'),
  actions(t('common.save')));
  // Wines of the reference list, close to what was read or typed. Only a tap fills in the form.
  let latest = 0;
  const propose = async (/** @type {LabelLine[]} */ lines) => {
    const turn = ++latest;
    const list = await knownWines();
    if (turn !== latest || !form.isConnected) return; // something else was typed meanwhile
    const wines = list ? suggest(list, lines, field('color').value) : [];
    suggestions.hidden = !wines.length;
    suggestions.replaceChildren(el('legend', { textContent: t('suggest.title') }), ...wines.map((wine) => el('button', {
      type: 'button', className: 'row', onclick: () => {
        labels.suggested({ name: wine.name, producer: wine.producer, appellation: wine.appellation, ...(wine.color && { color: wine.color }) });
        suggestions.hidden = true;
      },
    }, el('span', { className: `dot ${wine.color || 'autre'}` }), el('span', { className: 'text' }, el('span', { className: 'name', textContent: wine.name }),
      el('small', { textContent: [wine.producer !== wine.name && wine.producer, wine.appellation, wine.color && t(`color.${wine.color}`)].filter(Boolean).join(' · ') })))));
  };
  if (scan) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    form.addEventListener('input', ({ target }) => {
      if (!['name', 'producer', 'appellation'].includes(/** @type {HTMLInputElement} */ (target).name)) return;
      clearTimeout(timer);
      latest++;
      timer = setTimeout(() => {
        const typed = ['name', 'producer', 'appellation'].map((name) => field(name).value.trim());
        if (typed[0].length + typed[1].length >= 4) propose(typed.filter(Boolean).map((text) => ({ text, size: 1 })));
        else suggestions.hidden = true;
      }, 400);
    });
  }
  form.addEventListener('change', ({ target }) => { if (['vintage', 'color'].includes(/** @type {HTMLInputElement} */ (target).name)) labels.again(); });
  form.addEventListener('change', follow);
  // An invalid field must be visible for the browser to explain the problem.
  form.addEventListener('invalid', (e) => { if (hidden.contains(/** @type {Node} */ (e.target))) hidden.open = true; }, true);
  showSheet(chosenColor(), form);
}

// The reference list, about 0.5 MB to download, is only loaded when it is needed. Without it, the form works as usual.
/** @type {Promise<ReturnType<typeof readWines> | null> | null} */
let wineList = null;

function knownWines() {
  wineList ??= fetch('wines.txt').then((response) => (response.ok ? response.text().then(readWines) : null)).catch(() => null)
    .then((list) => { if (!list) wineList = null; return list; }); // tried again next time
  return wineList;
}

/** @param {Record<string, any>} current */
function inputs(current) {
  /**
   * @param {string} name
   * @param {string} text
   * @param {string} type
   * @param {Record<string, any>} extra
   */
  return (name, text, type = 'text', extra = {}) => el('label', { className: 'field', textContent: text },
    el('input', { name, type, value: current[name] ?? '', autocomplete: 'off', ...extra }));
}

/** @param {ReturnType<typeof inputs>} input */
const windowFields = (input) => el('div', { className: 'pair' }, input('drinkFrom', t('bottle.drinkFrom'), 'number', YEAR), input('drinkTo', t('bottle.drinkTo'), 'number', YEAR));

/**
 * @param {ReturnType<typeof inputs>} input
 * @param {Node} grapes
 */
export const wineFields = (input, grapes) => [grapes, windowFields(input), input('pairings', t('bottle.pairings')), input('town', t('bottle.town')), input('alcohol', t('bottle.alcoholInput'), 'number', ALCOHOL)];

// The usual sizes are one tap away, any other one can be typed.
/**
 * @param {ReturnType<typeof inputs>} input
 * @param {boolean} glass whether the wine can have been served by the glass
 */
function sizeField(input, glass) {
  const field = input('size', t('bottle.sizeInput'), 'number', SIZE);
  const typed = /** @type {HTMLInputElement} */ (field.querySelector('input'));
  return el('div', { className: 'size' }, field, el('div', { className: 'choices' },
    glass && button(t('size.glass'), () => { typed.value = String(records.GLASS); }, 'chip'),
    ...records.SIZES.map((size) => button(formatVolume(size), () => { typed.value = String(size); }, 'chip'))));
}

/**
 * @param {ReturnType<typeof inputs>} input
 * @param {Node} grapes
 * @param {boolean} glass whether the wine can have been served by the glass
 */
export const bottleDetails = (input, grapes, glass = false) => [
  ...wineFields(input, grapes),
  sizeField(input, glass),
  input('price', t('bottle.priceInput'), 'number', PRICE),
];
