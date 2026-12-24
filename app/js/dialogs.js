// Bottom sheets: records, forms, choices and confirmations.
import { cap, givenTag, group, icon, iconButton, row, rowText, starRating } from './components.js';
import { album, attempt, cellarNamed, cellarNames, compareNames, errorText, FIRST, formatDate, formatGrapes, formatAlcohol, formatPrice, formatSize, formatVolume, formatRating, label, place, store, syncer, tried, ui } from './context.js';
import { $, button, closeDialog, compact, el, showDialog, toast } from './dom.js';
import { t } from './i18n.js';
import { estimate } from './aging.js';
import { GRAPES } from './grapes.js';
import { readDetails, withFigures } from './details.js';
import { mend, readLabel } from './label.js';
import { FILTERS, filterChoices, isNamed, matches } from './filters.js';
import * as cave from './model.js';
import * as records from './records.js';
import { compare, fold } from './text.js';
import { flatten, picture, readPhoto, reduce } from './photo.js';
import { readWines, suggest } from './wines.js';
import { isRepo } from './sync.js';

const heading = (/** @type {string} */ title, /** @type {string} */ detail = '') => el('hgroup', {}, el('h2', { textContent: title }), detail && el('p', { textContent: detail }));
const actions = (/** @type {string} */ confirm) => el('div', { className: 'actions' }, button(t('common.cancel'), closeDialog, 'quiet'), el('button', { textContent: confirm, className: 'primary' }));

// Asks before doing something. "action" runs only if the person confirms.
/**
 * @param {string} question
 * @param {string} confirm
 * @param {() => void} action
 * @param {string} className
 */
export function ask(question, confirm, action, className = 'primary') {
  showDialog(
    el('p', { className: 'message', textContent: question }),
    el('div', { className: 'actions' },
      button(t('common.cancel'), closeDialog, 'quiet'),
      button(confirm, () => { closeDialog(); action(); }, className)),
  );
}

/** @param {string} text */
export function openMessage(text) {
  showDialog(el('p', { className: 'message', textContent: text }), el('div', { className: 'actions' }, button(t('common.close'), closeDialog, 'primary')));
}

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

export function openCellars() {
  showDialog(
    heading(t('cellar.choose')),
    group(
      ...cellarNames().map(({ id, text }) => row('plan', text, null, () => {
        closeDialog();
        if (id === store.current) return;
        store.select(id);
        syncer.schedule();
      }, { className: 'cellar', end: id === store.current ? 'check' : null })),
      row('add', t('cellar.new'), null, () => openCellarName('', (name) => {
        store.create(name);
        ui.go('plan');
        syncer.schedule();
      }), { end: null }),
    ),
  );
}

/**
 * @param {string} current
 * @param {(name: string) => void} save
 */
export function openCellarName(current, save) {
  const name = el('input', { name: 'cellar', value: current, required: true, maxLength: 40, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (tried(() => save(name.value))) closeDialog();
    },
  },
  heading(current ? t('cellar.rename') : t('cellar.new')),
  el('label', { className: 'field', textContent: t('cellar.namePrompt') }, name),
  actions(t('common.save'))));
}

/** @param {[string, unknown][]} rows those without a value are left out */
const terms = (rows) => el('dl', {}, ...rows.filter(([, value]) => value)
  .map(([term, value]) => el('div', {}, el('dt', { textContent: term }), el('dd', { textContent: value }))));

/** @param {{ name: string, producer: string, appellation: string }} wine */
const origin = (wine) => [wine.producer !== wine.name && wine.producer, wine.appellation].filter(Boolean).join(' · ');
/** @param {{ drinkFrom: number | null, drinkTo: number | null }} wine */
const recordedWindow = (wine) => (wine.drinkFrom || wine.drinkTo) && `${wine.drinkFrom ?? '…'} – ${wine.drinkTo ?? '…'}`;
// The estimate is only displayed: it is never saved, and does not count as a wine to drink soon.
/** @param {Wine | BottleView} wine */
const drinkingWindow = (wine) => {
  const years = recordedWindow(wine) ? null : estimate(wine);
  return years ? t('bottle.estimate', ...years) : recordedWindow(wine);
};

// A wine, with its bottles in the cellar and those that left it.
/** @param {string} id */
export function openWine(id) {
  const view = records.wines(store.state).find(({ wine }) => wine.id === id);
  if (!view) return; // removed on another device
  const { wine, stock, drunk, given } = view;
  const gone = [...drunk, ...given].sort((a, b) => compare(b.consumedAt ?? '', a.consumedAt ?? ''));
  const average = records.averageRating(drunk);
  const placed = stock.filter((b) => b.position).length;
  showDialog(...compact([
    heading(label(wine), origin(wine)),
    labelPhotos(wine.id, () => openWine(id), true),
    terms([
      [t('bottle.color'), t(`color.${wine.color}`)],
      [t('bottle.window'), drinkingWindow(wine)],
      [t('bottle.grapes'), formatGrapes(wine)],
      [t('bottle.pairings'), wine.pairings],
      [t('bottle.town'), wine.town],
      [t('bottle.alcohol'), wine.alcohol != null && formatAlcohol(wine.alcohol)],
      [t('wine.average'), average && t('wine.averageValue', formatRating(average.value), average.count)],
      [t('wine.notes'), wine.notes],
    ]),
    placed > 0 && button(t('plan.show'), () => { ui.highlight = wine.id; closeDialog(); ui.go('plan'); }, 'tonal wide'),
    button(stock.length ? t('wish.add') : t('wine.wishAgain'), () => openWishForm(null, wine), stock.length ? 'tonal wide' : 'primary wide'),
    stock.length > 0 && el('h3', { textContent: t('header.count', stock.length) }),
    stock.length > 0 && group(...stock.map((b) => el('button', { type: 'button', className: 'row bottle', onclick: () => openBottle(b) },
      cap(b), rowText(place(b.position), [b.size != null && formatSize(b.size), b.price != null && formatPrice(b.price), b.notes].filter(Boolean).join(' · '))))),
    gone.length > 0 && el('h3', { textContent: t('history.gone') }),
    gone.length > 0 && group(...gone.map((b) => el('button', { type: 'button', className: 'row drunk', onclick: () => openGone(b) },
      cap(b), rowText(formatDate(b.consumedAt ?? '', true), [b.givenTo, b.occasion, b.comment].filter(Boolean).join(' · ')), b.given ? givenTag() : starRating(b)))),
    el('div', { className: 'tools' }, iconButton('edit', t('common.edit'), () => openWineEdit(wine))),
  ]));
}

// The two sides of the label. With "all", those without a photo are shown too, to add one.
/**
 * @param {string} wineId
 * @param {() => void} back
 */
function labelPhotos(wineId, back, all = false) {
  const sides = records.SIDES.filter((side) => all || records.photoOf(store.state, wineId, side));
  return sides.length > 0 && el('div', { className: 'photos' }, ...sides.map((side) => {
    const file = records.photoOf(store.state, wineId, side);
    return el('button', { type: 'button', onclick: () => openPhoto(wineId, side, back) },
      file ? showPhoto(file) : el('span', { className: 'photo' }, icon('add')), el('small', { textContent: t(`photo.${side}`) }));
  }));
}

// Filled in once the photo is read on this device, or received from another one.
/** @param {string} file */
function showPhoto(file) {
  const node = el('span', { className: 'photo' });
  const draw = async () => {
    const canvas = await album.get(file).then((bytes) => bytes && picture(bytes)).catch(() => null);
    node.replaceChildren(canvas || el('small', { textContent: t('photo.missing') }));
  };
  const forget = album.subscribe((id) => {
    if (!node.isConnected) forget();
    else if (id === file) draw();
  });
  draw();
  return node;
}

/**
 * @param {string} wineId
 * @param {string} side
 * @param {() => void} back
 */
function openPhoto(wineId, side, back) {
  const wine = store.state.wines.find((w) => w.id === wineId);
  if (!wine) return; // removed on another device
  const file = records.photoOf(store.state, wineId, side);
  const cellar = store.current;
  const choice = photoChoice();
  const save = async () => {
    try {
      await savePhoto(cellar, wineId, side, choice.read());
      if (buttons.isConnected && $('dialog').open) back();
    } catch (error) { toast(errorText(error)); }
  };
  const confirm = button(t('common.save'), save, 'primary wide');
  confirm.hidden = true;
  const buttons = photoButtons(async (chosen, say) => {
    confirm.hidden = true;
    const flat = await choice.offer(chosen, () => say(t('label.reading')));
    read.hidden = status.hidden = true; // they are about the previous photo
    say('');
    if (!flat) return void await save(); // nothing to choose, and the wine shows it
    current?.remove();
    choice.node.hidden = confirm.hidden = false;
  });
  const current = file ? el('div', { className: 'photos whole' }, showPhoto(file)) : null;
  const status = el('p', { className: 'help' });
  status.setAttribute('role', 'status');
  const read = button(t('label.complete'), async () => {
    read.disabled = true;
    status.textContent = t('label.reading');
    try {
      const bytes = await album.get(file ?? '');
      const found = bytes && readDetails(await readBack(bytes), wine);
      // A closed sheet keeps its content, and the cellar may have changed.
      if (!read.isConnected || read.hidden || !$('dialog').open || store.current !== cellar) return;
      const values = found && missing(wine, found);
      if (values && Object.keys(values).length) openWineEdit(wine, values);
      else status.textContent = !found ? t('photo.missing') : found.undated ? t('label.undated') : t('label.nothingNew');
    } catch (error) {
      status.textContent = errorText(error);
    } finally {
      read.disabled = false;
    }
  }, 'tonal wide');
  showDialog(...compact([
    heading(t(`photo.${side}`), label(wine)),
    current,
    choice.node,
    confirm,
    file && read,
    file && status,
    buttons,
    el('div', { className: 'actions' },
      file && button(t('common.delete'), () => ask(t('photo.confirmDelete'), t('common.delete'), () => {
        if (attempt((state) => cave.setPhoto(state, wineId, side, null))) back();
      }, 'danger'), 'quiet'),
      button(t('common.back'), back, 'primary')),
  ]));
}

// The photo just taken, before it is saved: the label alone if it was found, and the whole photo. The one to be kept is marked.
function photoChoice() {
  /** @type {ArrayBuffer} */
  let chosen;
  const node = el('div', { className: 'photos choice', hidden: true });
  /**
   * @param {ArrayBuffer} bytes
   * @param {string} text
   */
  const option = async (bytes, text) => {
    const choose = () => {
      chosen = bytes;
      for (const other of node.children) other.setAttribute('aria-pressed', String(other === tile));
    };
    const tile = el('button', { type: 'button', onclick: choose }, el('span', { className: 'photo' }, await picture(bytes)), el('small', { textContent: text }));
    return tile;
  };
  return {
    node,
    read: () => chosen,
    // Returns the label if it was found: then, there is a choice. The node is left for the caller to show.
    offer: async (/** @type {File} */ file, reading = () => {}) => {
      node.hidden = true;
      const whole = await reduce(file);
      const found = await flatten(file, reading).catch(() => null);
      node.replaceChildren(...await Promise.all(found ? [option(found.photo, t('photo.flat')), option(whole, t('photo.whole'))] : [option(whole, t('photo.onlyWhole'))]));
      /** @type {HTMLElement} */ (node.firstElementChild).click();
      return found;
    },
  };
}

// In the add form, the photo of the back label: only a button until it is asked for.
// The text of a back label is small: once the label is alone in the picture, it is read better.
/**
 * @param {BlobPart} photo
 * @param {File | null} [whole] read too if nothing is found: on a dark label, only a small sticker may have been cut out
 */
const readBack = async (photo, whole = null) => {
  const lines = mend(await readPhoto(new Blob([photo])));
  // Such a sticker may well give the alcohol content and the size, and nothing else.
  const useful = Object.entries(readDetails(lines)).some(([name, value]) => !['alcohol', 'size'].includes(name) && (Array.isArray(value) ? value.length : value));
  return useful || !whole ? lines : withFigures(mend(await readPhoto(whole)), lines);
};

// Saving a form while one of its photos is being prepared would leave this photo out. Both can be prepared at the same time.
/**
 * @template T
 * @param {Element} part of the form
 * @param {() => Promise<T>} work
 */
async function unsaved(part, work) {
  const save = /** @type {HTMLButtonElement | null | undefined} */ (part.closest('form')?.querySelector('.actions .primary'));
  const wait = (/** @type {number} */ change) => {
    if (!save) return;
    save.dataset.waiting = String(Number(save.dataset.waiting ?? 0) + change);
    save.disabled = save.dataset.waiting !== '0';
  };
  wait(1);
  try {
    return await work();
  } finally {
    wait(-1);
  }
}

/** @param {(lines: LabelLine[]) => string} use what to do with its text, or with none. Returns what to say about it */
function backPhoto(use) {
  const choice = photoChoice();
  let turn = 0; // to forget a photo that was removed while it was being read
  const open = (/** @type {boolean} */ opened) => {
    turn++;
    add.hidden = opened;
    part.hidden = !opened;
    choice.node.hidden = true;
    /** @type {HTMLElement} */ (buttons.querySelector('[role=status]')).textContent = ''; // it was about a photo that is no longer there
    use([]);
  };
  const add = button(t('photo.addBack'), () => open(true), 'tonal wide');
  const buttons = photoButtons(async (file, say) => {
    const mine = turn;
    use([]); // what the previous photo said
    say(t('label.reading'));
    const flat = await unsaved(buttons, () => choice.offer(file));
    choice.node.hidden = turn !== mine;
    // The photo is ready, and kept even if it cannot be read.
    const lines = await readBack(flat?.photo ?? file, flat && file);
    if (part.isConnected) say(turn === mine ? use(lines) : '');
  });
  const part = el('fieldset', { hidden: true }, el('legend', { textContent: t('photo.back') }), buttons, choice.node,
    button(t('photo.withoutBack'), () => open(false), 'quiet wide'));
  return {
    node: el('div', { className: 'back', hidden: true }, add, part),
    read: () => (choice.node.hidden ? null : choice.read()),
  };
}

// The photo is kept first: the cellar never names a photo that could not be kept.
/**
 * @param {string} cellar
 * @param {string} wineId
 * @param {string} side
 * @param {ArrayBuffer} bytes
 */
async function savePhoto(cellar, wineId, side, bytes) {
  const file = await album.add(bytes);
  store.changeIn(cellar, (state) => cave.setPhoto(state, wineId, side, file));
}

// What a label adds to a wine: nothing that is already known is replaced.
/**
 * @param {{ grapes?: unknown, drinkFrom: number | null, drinkTo: number | null, town?: string | null, pairings?: string | null, alcohol?: number | null }} wine
 * @param {ReturnType<typeof readDetails>} found
 */
const missing = (wine, { grapes, drinkFrom, drinkTo, town, pairings, alcohol }) => ({
  ...(grapes.length && !records.grapesOf(wine).length && { grapes }),
  ...((drinkFrom || drinkTo) && !wine.drinkFrom && !wine.drinkTo && { drinkFrom, drinkTo }),
  ...(town && !wine.town && { town }),
  ...(pairings && !wine.pairings && { pairings }),
  ...(alcohol && !wine.alcohol && { alcohol }),
});

/**
 * @param {Wine} wine
 * @param {ReturnType<typeof missing>} found read on one of its labels, to be checked
 */
function openWineEdit(wine, found = {}) {
  openWineForm({
    title: t('wine.edit'),
    current: { ...wine, ...found },
    before: [Object.keys(found).length ? el('p', { className: 'help', textContent: t('label.completed') }) : null],
    quantity: false,
    notesText: t('wine.notes'),
    more: wineFields,
    details: ['grapes', ...COMPLETED],
    save: (fields) => attempt((state) => cave.updateWine(state, wine.id, fields)),
  });
}

/** @param {BottleView} bottle */
const wineButton = (bottle) => button(t('wine.show'), () => openWine(bottle.wineId), 'tonal wide');

/** @param {BottleView} bottle */
export function openGone(bottle) {
  const stars = records.stars(bottle);
  showDialog(...compact([
    heading(label(bottle), origin(bottle)),
    labelPhotos(bottle.wineId, () => openGone(bottle)),
    terms([
      [bottle.given ? t('gift.date') : t('drink.date'), formatDate(bottle.consumedAt ?? '', true)],
      [t('drink.rating'), stars && t('drink.stars', stars)],
      [t('gift.to'), bottle.givenTo],
      [t('gone.occasion'), bottle.occasion],
      [t('drink.comment'), bottle.comment],
      [t('bottle.size'), bottle.size != null && formatSize(bottle.size)],
      [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
      [t('bottle.notes'), bottle.notes],
    ]),
    button(t('wish.add'), () => openWishForm(null, bottle), 'primary wide'),
    wineButton(bottle),
    bottle.given ? button(t('gift.change'), () => openGift(bottle), 'tonal wide') : button(t('drink.change'), () => openDrinkEdit(bottle), 'tonal wide'),
    button(t('gone.putBack'), () => ask(bottle.given ? t('gift.confirmPutBack') : t('drink.confirmPutBack'), t('gone.putBack'), () => {
      if (attempt((state) => cave.putBack(state, bottle.id))) toast(t('gone.isBack'));
    }), 'tonal wide'),
  ]));
}

/** @param {BottleView} bottle */
export function openBottle(bottle) {
  const { position } = bottle;
  const move = () => { ui.moving = bottle.id; ui.highlight = null; closeDialog(); ui.go('plan'); };
  const details = terms([
    [t('bottle.location'), place(bottle.position)],
    [t('bottle.color'), t(`color.${bottle.color}`)],
    [t('bottle.window'), drinkingWindow(bottle)],
    [t('bottle.grapes'), formatGrapes(bottle)],
    [t('bottle.pairings'), bottle.pairings],
    [t('bottle.town'), bottle.town],
    [t('bottle.alcohol'), bottle.alcohol != null && formatAlcohol(bottle.alcohol)],
    [t('bottle.size'), bottle.size != null && formatSize(bottle.size)],
    [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
    [t('bottle.notes'), bottle.notes],
    [t('wine.notes'), bottle.wineNotes],
  ]);
  showDialog(...compact([
    heading(label(bottle), origin(bottle)),
    labelPhotos(bottle.wineId, () => openBottle(bottle)),
    details,
    !position && button(t('bottle.place'), move, 'tonal wide'),
    button(t('bottle.drink'), () => openDrink(bottle), 'primary wide'),
    button(t('bottle.give'), () => openGift(bottle), 'tonal wide'),
    position && ui.view !== 'plan' && button(t('plan.show'), () => { ui.highlight = bottle.id; closeDialog(); ui.go('plan'); }, 'tonal wide'),
    wineButton(bottle),
    button(t('wish.add'), () => openWishForm(null, bottle), 'tonal wide'),
    el('div', { className: 'tools' },
      position && iconButton('move', t('bottle.move'), move),
      position && iconButton('unplace', t('bottle.unplace'), () => { closeDialog(); attempt((state) => cave.moveBottle(state, bottle.id, null)); }),
      iconButton('edit', t('common.edit'), () => openForm(bottle)),
      iconButton('remove', t('common.delete'), () => ask(t('bottle.confirmDelete'), t('common.delete'),
        () => attempt((state) => cave.deleteBottle(state, bottle.id)), 'danger'), 'danger')),
  ]));
}

/** @param {BottleView} bottle */
function openDrink(bottle) {
  const comment = el('textarea', { rows: 3 });
  const occasion = occasionInput();
  const day = dayInput(records.localDay());
  /** @param {number} n */
  const star = (n) => el('label', { className: 'star' },
    el('input', { type: 'radio', name: 'rating', value: n, ariaLabel: t('drink.stars', n) }), el('span', { textContent: '★' }));
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const rating = Number(new FormData(form).get('rating'));
      if (attempt((state) => cave.drinkBottle(state, bottle.id, rating, comment.value, day.value, occasion.value))) closeDialog();
    },
  },
  heading(label(bottle)),
  el('fieldset', { className: 'rating' },
    el('legend', { textContent: t('drink.rating') }),
    el('label', { className: 'chip' }, el('input', { type: 'radio', name: 'rating', value: '', checked: true }), t('drink.noRating')),
    ...[1, 2, 3, 4, 5].map(star)),
  el('label', { className: 'field', textContent: t('drink.comment') }, comment),
  el('label', { className: 'field', textContent: t('gone.occasion') }, occasion),
  el('label', { className: 'field', textContent: t('drink.date') }, day),
  actions(t('drink.confirm')));
  showDialog(form);
}

// To give a bottle, or to correct a gift.
/** @param {BottleView} bottle */
function openGift(bottle) {
  const to = el('input', { name: 'to', value: bottle.givenTo ?? '', autocomplete: 'off' });
  const occasion = occasionInput(bottle.occasion);
  const day = dayInput(records.localDay(bottle.consumedAt ? new Date(bottle.consumedAt) : undefined));
  const save = (/** @type {Cellar} */ state) => (bottle.given ? cave.changeGift : cave.giveBottle)(state, bottle.id, to.value, occasion.value, day.value);
  showDialog(el('form', { onsubmit: (e) => { e.preventDefault(); if (attempt(save)) closeDialog(); } },
    heading(label(bottle)),
    el('label', { className: 'field', textContent: t('gift.date') }, day),
    el('label', { className: 'field', textContent: t('gift.to') }, to),
    el('label', { className: 'field', textContent: t('gone.occasion') }, occasion),
    actions(bottle.given ? t('common.save') : t('drink.confirm'))));
}

const occasionInput = (value = '') => el('input', { name: 'occasion', value, autocomplete: 'off' });
/** @param {string} value */
const dayInput = (value) => el('input', { type: 'date', name: 'day', value, max: records.localDay(), required: true });

/** @param {BottleView} bottle */
function openDrinkEdit(bottle) {
  const occasion = occasionInput(bottle.occasion);
  const day = dayInput(records.localDay(new Date(bottle.consumedAt ?? '')));
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      if (attempt((state) => cave.changeDrinkDate(state, bottle.id, day.value, occasion.value))) closeDialog();
    },
  },
  heading(label(bottle)),
  el('label', { className: 'field', textContent: t('drink.date') }, day),
  el('label', { className: 'field', textContent: t('gone.occasion') }, occasion),
  actions(t('common.save'))));
}

// The form for a wine, in the cellar or in the wishlist.
/**
 * @param {object} options
 * @param {string} options.title
 * @param {Record<string, any>} options.current values shown at first
 * @param {(Node | null)[]} [options.before] fields placed before the name
 * @param {Wine[]} [options.known] wines that can be chosen to fill in the form
 * @param {boolean} [options.scan] whether a photo of the label can fill in the form
 * @param {boolean} [options.keep] whether this photo can be kept with the wine. It is then in "fields.photo", and that of the back label, if any, in "fields.backPhoto"
 * @param {boolean} [options.quantity] whether to ask for a number of bottles
 * @param {string} [options.quantityText]
 * @param {string} [options.notesText]
 * @param {(input: ReturnType<typeof inputs>) => Node[]} [options.main] other fields always visible
 * @param {(input: ReturnType<typeof inputs>, grapes: Node) => Node[]} options.more fields under "more details", after the usual ones
 * @param {string[]} options.details names of the fields under "more details", opened if one is filled in
 * @param {Node | null} [options.after] shown just before the buttons
 * @param {(fields: Fields) => boolean} options.save returns true to close the form
 */
function openWineForm({ title, current, before = [], known = [], scan = false, keep = false, quantity = true, quantityText = t('bottle.quantity'), notesText = t('bottle.notes'), main = () => [], more, details, after = null, save }) {
  const input = inputs(current);
  const grapes = grapePicker(current);
  /** @type {Map<string, { previous: string, value: string }>} */
  const filled = new Map();
  /** @type {(name: string) => any} */
  const field = (name) => form.elements.namedItem(name);
  const hidden = el('details', { open: ['producer', 'appellation', 'notes', ...details].some((name) => current[name]) },
    el('summary', {}, el('span', { textContent: t('form.more') }), icon('down')),
    input('producer', t('bottle.producer')),
    input('appellation', t('bottle.appellation')),
    ...more(input, grapes.node),
    el('label', { className: 'field', textContent: notesText }, el('textarea', { name: 'notes', rows: 3, value: current.notes ?? '' })));
  const choice = photoChoice();
  const kept = el('input', { type: 'checkbox', onchange: () => { choice.node.hidden = !kept.checked; } });
  const keeping = el('label', { className: 'check', hidden: true }, kept, el('span', { textContent: t('photo.keep') }));
  // What the labels say fills in what is empty. Another photo, or another vintage, takes it back first.
  const read = { front: /** @type {LabelLine[]} */ ([]), back: /** @type {LabelLine[]} */ ([]) };
  /** @type {Record<string, string>} what was filled in, to know whether it was changed by hand since */
  let completed = {};
  /** @type {Set<string>} what was corrected or erased by hand: only another photo fills it in again */
  const corrected = new Set();
  const same = (/** @type {string} */ name) => (name === 'grapes' ? JSON.stringify(grapes.read()) : field(name).value) === completed[name];
  const untouched = () => Object.keys(completed).filter((name) => (name.startsWith('drink') ? same('drinkFrom') && same('drinkTo') : same(name)));
  const complete = (/** @type {Partial<typeof read>} */ lines = {}) => {
    Object.assign(read, lines);
    if (lines.front?.length || lines.back?.length) corrected.clear();
    else for (const name of Object.keys(completed)) if (!untouched().includes(name)) corrected.add(name);
    for (const name of untouched()) if (name === 'grapes') grapes.show({}); else field(name).value = '';
    completed = {};
    let undated = false;
    // The back label first: it says more. The front one fills in what is left.
    for (const side of [read.back, read.front]) {
      const [drinkFrom, drinkTo] = ['drinkFrom', 'drinkTo'].map((name) => Number(field(name).value) || null);
      const found = readDetails(side, { vintage: Number(field('vintage').value) || null, color: field('color').value });
      const { grapes: varieties, ...values } = Object.fromEntries(Object.entries({
        ...missing({ grapes: grapes.read(), drinkFrom, drinkTo, town: field('town').value, pairings: field('pairings').value, alcohol: Number(field('alcohol').value) }, found),
        ...(found.size && !field('size').value && { size: found.size }),
      }).filter(([name]) => !corrected.has(name)));
      undated ||= found.undated;
      if (varieties) {
        grapes.show({ grapes: varieties });
        completed.grapes = JSON.stringify(grapes.read());
        hidden.open = true;
      }
      set(Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value ?? ''])));
      for (const name of Object.keys(values)) completed[name] = field(name).value;
    }
    return { filled: Object.keys(completed).length > 0, undated };
  };
  const back = backPhoto((lines) => {
    const result = complete({ back: lines });
    return result.undated ? t('label.undated') : result.filled ? t('label.completed') : t('label.nothingNew');
  });
  const again = searchList(t('filter.search'), (typed) => {
    const wanted = fold(typed);
    return known.filter((wine) => isNamed(wine, typed))
      .sort((a, b) => Number(fold(b.name).startsWith(wanted)) - Number(fold(a.name).startsWith(wanted)))
      .map((wine) => ({ text: [label(wine), origin(wine)].filter(Boolean).join(' · '), choose: () => {
        fill(wine);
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
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      /** @type {Fields} */
      const fields = Object.fromEntries(new FormData(form));
      if (!keeping.hidden && kept.checked) fields.photo = choice.read();
      const other = back.read();
      if (other) fields.backPhoto = other;
      fields.read = untouched();
      if (save(grapes.node.isConnected && !grapes.node.disabled ? { ...fields, grapes: grapes.read() } : fields)) closeDialog();
    },
  },
  top,
  ...before,
  known.length > 0 && el('label', { className: 'field', textContent: t('form.known') }, again.search),
  known.length > 0 && again.choices,
  scan && photoButtons(async (file, say) => {
    say(t('label.reading'));
    keeping.hidden = true;
    let flat = null;
    if (keep) {
      flat = await unsaved(choice.node, () => choice.offer(file));
      kept.checked = true;
      choice.node.hidden = keeping.hidden = back.node.hidden = false;
    }
    const lines = mend(flat?.lines ?? await readPhoto(file));
    if (!form.isConnected) return;
    const found = readLabel(lines);
    // Another photo takes back what the previous one filled in, unless it was corrected by hand.
    for (const [name, { previous, value }] of filled) if (field(name).value === value) field(name).value = previous;
    filled.clear();
    for (const [name, value] of Object.entries(found)) filled.set(name, { previous: field(name).value, value: String(value) });
    set(found);
    const completion = keep && complete({ front: lines });
    propose(lines);
    say(filled.size || (completion && completion.filled) ? t('label.filled') : t('label.nothing'));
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
  actions(t('common.save')));
  /** @param {Wine | undefined} wine */
  const fill = (wine) => {
    if (!wine) return;
    set(Object.fromEntries(WINE_FIELDS.map((name) => [name, wine[name] ?? ''])));
    grapes.show(wine);
    if (records.grapesOf(wine).length) hidden.open = true;
    // What the labels say completes what is known of this wine.
    completed = completed.size && same('size') ? { size: completed.size } : {}; // this one is not about the wine
    corrected.clear();
    if (read.front.length || read.back.length) complete();
  };
  /** @param {Partial<Record<keyof BottleDetails, any>>} values */
  const set = (values) => {
    for (const [name, value] of Object.entries(values)) field(name).value = value;
    if (values.producer || values.appellation || values.size || COMPLETED.some((name) => values[name])) hidden.open = true;
  };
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
        const values = { name: wine.name, producer: wine.producer, appellation: wine.appellation, ...(wine.color && { color: wine.color }) };
        // Another photo takes them back too.
        for (const [name, value] of Object.entries(values)) filled.set(name, { previous: filled.get(name)?.previous ?? field(name).value, value });
        set(values);
        if (read.front.length || read.back.length) complete();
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
  // A duration is counted from the vintage, and "Grenache" is black or white.
  form.addEventListener('change', ({ target }) => { if (/** @type {HTMLInputElement} */ (target).name.match(/^(vintage|color)$/) && (read.front.length || read.back.length)) complete(); });
  // An invalid field must be visible for the browser to explain the problem.
  form.addEventListener('invalid', (e) => { if (hidden.contains(/** @type {Node} */ (e.target))) hidden.open = true; }, true);
  showDialog(form);
}

// The reference list, about 0.5 MB to download, is only loaded when it is needed. Without it, the form works as usual.
/** @type {Promise<ReturnType<typeof readWines> | null> | null} */
let wineList = null;
function knownWines() {
  wineList ??= fetch('wines.txt').then((response) => (response.ok ? response.text().then(readWines) : null)).catch(() => null)
    .then((list) => { if (!list) wineList = null; return list; }); // tried again next time
  return wineList;
}

// Two buttons, because a phone that offers to choose a photo does not always offer to take one.
/** @param {(file: File, say: (text: string) => void) => Promise<void>} work what to do with the photo. "say" shows how it goes */
function photoButtons(work) {
  const status = el('p', { className: 'help' });
  status.setAttribute('role', 'status');
  /** @param {any} event */
  const read = async ({ target }) => {
    const [file] = target.files;
    target.value = ''; // so that the same photo can be chosen again
    if (!file) return;
    const say = (/** @type {string} */ text) => { status.textContent = text; };
    buttons.forEach((b) => { b.disabled = true; });
    say('');
    try {
      await work(file, say);
    } catch (error) {
      say(errorText(error));
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  };
  const picker = () => el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: read });
  const [camera, library] = [picker(), picker()];
  camera.setAttribute('capture', 'environment'); // opens the camera at the back of a phone. A computer asks for a file
  const buttons = [button(t('label.take'), () => camera.click(), 'tonal'), button(t('label.choose'), () => library.click(), 'tonal')];
  return el('div', {}, el('div', { className: 'pair' }, ...buttons), status, camera, library);
}

/** @type {(keyof WineDetails)[]} */
const COMPLETED = ['drinkFrom', 'drinkTo', 'town', 'pairings', 'alcohol']; // from a label, besides the grape varieties
/** @type {(keyof WineDetails)[]} */
const WINE_FIELDS = ['name', 'color', 'vintage', 'producer', 'appellation', ...COMPLETED];
const YEAR = { min: 1800, max: 2200, inputMode: 'numeric' };
const ALCOHOL = { min: 0, max: 100, step: 'any', inputMode: 'decimal' };
const SIZE = { min: 1, max: 3000, step: 'any', inputMode: 'decimal' };
const PRICE = { min: 0, step: '0.01', inputMode: 'decimal' };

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
// A field above a list, which only shows what matches the text.
/**
 * @param {string} placeholder
 * @param {(typed: string) => { text: string, choose: () => void }[]} find what to offer, the best first. All of it for an empty text
 */
function searchList(placeholder, find) {
  let shown = ''; // the last choice, if it stays in the field: it is not a search
  const search = el('input', { type: 'text', autocomplete: 'off', placeholder });
  const choices = el('div', { className: 'options', hidden: true });
  const offer = () => {
    choices.replaceChildren(...find(search.value === shown ? '' : search.value.trim().replace(/\s+/g, ' ')).map((option) => button(option.text, option.choose)));
    choices.hidden = !choices.children.length;
    choices.scrollTop = 0;
  };
  search.onfocus = () => { search.select(); offer(); };
  search.oninput = offer;
  // "Enter" chooses the first one instead of saving the wine.
  search.onkeydown = (/** @type {KeyboardEvent} */ e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (search.value.trim() && search.value !== shown) /** @type {HTMLElement | null} */ (choices.firstElementChild)?.click();
  };
  // A tap on a choice must not take the focus first: the list would close before the tap counts.
  choices.onmousedown = (/** @type {MouseEvent} */ e) => e.preventDefault();
  search.onblur = () => { choices.hidden = true; };
  const close = (value = '') => {
    search.value = shown = value;
    choices.hidden = true;
  };
  return { search, choices, close };
}

// The varieties of a wine, chosen one by one from a list, each with its percentage if it is known.
/** @param {{ grapes?: unknown }} wine */
function grapePicker(wine) {
  const rows = el('div', { className: 'grapes' });
  let drawing = false;
  /** @returns {Grape[]} */
  const read = () => [...rows.children].map((line) => {
    const percent = /** @type {HTMLInputElement} */ (line.querySelector('input')).valueAsNumber;
    return { name: /** @type {HTMLElement} */ (line).dataset.name ?? '', percent: Number.isNaN(percent) ? null : percent };
  });
  /** @param {{ grapes?: unknown }} value */
  const show = (value) => {
    const grapes = records.grapesOf(value);
    drawing = true; // removing a field that has the focus takes it away, which must not draw the previous rows again
    rows.replaceChildren(...grapes.map(({ name, percent }) => {
      const line = el('div', {}, el('span', { textContent: name }),
        el('input', { type: 'number', min: 0, max: 100, step: 'any', inputMode: 'decimal', value: percent ?? '', ariaLabel: t('grapes.percent', name) }), '%',
        el('button', { type: 'button', ariaLabel: t('grapes.remove', name), onclick: () => show({ grapes: read().filter((grape) => grape.name !== name) }) }, icon('cross')));
      line.dataset.name = name;
      return line;
    }));
    drawing = false;
  };
  /** @param {string} name */
  const add = (name) => {
    show({ grapes: [...read(), { name, percent: null }] });
    list.close();
    // Next, its percentage.
    /** @type {HTMLElement | null | undefined} */ ([...rows.children].find((line) => /** @type {HTMLElement} */ (line).dataset.name === name)?.querySelector('input'))?.focus();
  };
  // What matches the text: first the names that start with it. An unknown name can be added as it is.
  const list = searchList(t('grapes.add'), (typed) => {
    const chosen = new Set(read().map(({ name }) => fold(name)));
    // Those of the cellar that are not in the usual list are offered too.
    const names = new Map([...filterChoices(store.state).grape.map(({ name }) => name), ...GRAPES].map((name) => [fold(name), name]));
    const wanted = fold(typed);
    const found = [...names].filter(([key]) => key.includes(wanted) && !chosen.has(key))
      .sort(([x], [y]) => Number(y.startsWith(wanted)) - Number(x.startsWith(wanted)) || compare(x, y)).map(([, name]) => name);
    const unknown = /\p{L}/u.test(typed) && !names.has(wanted) && !chosen.has(wanted);
    return [...found.map((name) => ({ text: name, choose: () => add(name) })), ...(unknown ? [{ text: t('grapes.other', typed), choose: () => add(typed) }] : [])];
  });
  // Sorted again once every percentage is typed: a row must not move under the finger.
  rows.addEventListener('focusout', ({ relatedTarget }) => { if (!drawing && !rows.contains(/** @type {Node | null} */ (relatedTarget)) && rows.isConnected) show({ grapes: read() }); });
  const node = el('fieldset', { name: 'grapes' }, el('legend', { textContent: t('bottle.grapes') }), rows, el('div', { className: 'field' }, list.search), list.choices);
  list.search.ariaLabel = t('grapes.add');
  show(wine);
  return { node, read, show };
}
/**
 * @param {ReturnType<typeof inputs>} input
 * @param {Node} grapes
 */
const wineFields = (input, grapes) => [grapes, windowFields(input), input('pairings', t('bottle.pairings')), input('town', t('bottle.town')), input('alcohol', t('bottle.alcoholInput'), 'number', ALCOHOL)];
// The usual sizes are one tap away, any other one can be typed.
/** @param {ReturnType<typeof inputs>} input */
function sizeField(input) {
  const field = input('size', t('bottle.sizeInput'), 'number', SIZE);
  const typed = /** @type {HTMLInputElement} */ (field.querySelector('input'));
  return el('div', { className: 'size' }, field, el('div', { className: 'choices' },
    ...records.SIZES.map((size) => button(formatVolume(size), () => { typed.value = String(size); }, 'chip'))));
}
/**
 * @param {ReturnType<typeof inputs>} input
 * @param {Node} grapes
 */
const bottleDetails = (input, grapes) => [
  ...wineFields(input, grapes),
  sizeField(input),
  input('price', t('bottle.priceInput'), 'number', PRICE),
];

/**
 * @param {BottleView | null} bottle
 * @param {Position | null} position
 */
export function openForm(bottle, position = null) {
  const loose = !bottle && position ? records.unplaced(store.state) : [];
  const others = bottle ? cave.identical(store.state, bottle.id) : [];
  openWineForm({
    title: bottle ? t('common.edit') : position ? t('form.addAt', place(position)) : t('form.addUnplaced'),
    current: bottle ?? {},
    before: [loose.length ? el('label', { className: 'field', textContent: t('form.existing') }, el('select', {
      onchange: (e) => { if (attempt((state) => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
    }, el('option', { value: '', textContent: t('form.choose') }), ...loose.map((b) => el('option', { value: b.id, textContent: label(b) })))) : null],
    known: bottle ? [] : records.wines(store.state).map(({ wine }) => wine).sort(compareNames),
    scan: !bottle,
    keep: !bottle,
    quantity: !bottle,
    more: bottleDetails,
    details: ['grapes', 'price', 'size', ...COMPLETED],
    after: others.length ? el('label', { className: 'check' },
      el('input', { type: 'checkbox', name: 'all', checked: true, onchange: onlyThisBottle }),
      el('span', { textContent: t('form.identical', others.length, others.filter((b) => b.consumedAt).length) })) : null,
    save: (fields) => {
      let wineId = '';
      const saved = attempt((state) => {
        if (bottle) cave.updateBottle(state, bottle.id, fields, Boolean(fields.all));
        else [{ wineId }] = cave.addBottles(state, fields, Number(fields.quantity), position, /** @type {string[]} */ (fields.read));
      });
      if (saved) keepPhotos(wineId, { front: fields.photo, back: fields.backPhoto });
      return saved;
    },
  });
}

// The photos taken in the form become those of the wine, unless it already has them.
/**
 * @param {string} wineId
 * @param {Record<string, unknown>} photos by side
 */
async function keepPhotos(wineId, photos) {
  const cellar = store.current;
  await null; // the form closes first: a message shown in it would go away with it
  const already = [];
  for (const side of records.SIDES) {
    const bytes = photos[side];
    if (!(bytes instanceof ArrayBuffer)) continue;
    if (records.photoOf(store.stateOf(cellar), wineId, side)) already.push(t(`photo.${side}`).toLowerCase());
    else await savePhoto(cellar, wineId, side, bytes).catch((error) => toast(errorText(error)));
  }
  if (already.length) toast(t('photo.already', already.join(', ')));
}

// These details belong to the wine: they cannot be changed for one bottle.
/** @param {any} event */
function onlyThisBottle({ target }) {
  for (const name of ['grapes', ...COMPLETED]) target.form.elements[name].disabled = !target.checked;
}

/** @param {Wish} wish */
export function openWish(wish) {
  showDialog(
    heading(label(wish), origin(wish)),
    terms([
      [t('bottle.color'), t(`color.${wish.color}`)],
      [t('wish.quantity'), wish.quantity],
      [t('wish.maxPrice'), wish.price != null && formatPrice(wish.price)],
      [t('wish.where'), wish.where],
      [t('bottle.notes'), wish.notes],
    ]),
    button(t('wish.buy'), () => openPurchase(wish), 'primary wide'),
    el('div', { className: 'tools' },
      iconButton('edit', t('common.edit'), () => openWishForm(wish)),
      iconButton('remove', t('common.delete'), () => ask(t('wish.confirmDelete'), t('common.delete'),
        () => tried(() => store.changeIn(FIRST, (state) => cave.deleteWish(state, wish.id))), 'danger'), 'danger')),
  );
}

// Without a wish, a new one is created. "from" is a bottle or a wine to copy.
/**
 * @param {Wish | null} wish
 * @param {BottleView | Wine | null} from
 */
export function openWishForm(wish, from = null) {
  const { name, color, vintage, producer, appellation } = from ?? {};
  openWineForm({
    title: wish ? t('common.edit') : t('wish.new'),
    current: wish ?? { name, color, vintage, producer, appellation },
    scan: !wish && !from,
    quantityText: t('wish.quantity'),
    main: (input) => [input('price', t('wish.maxPriceInput'), 'number', PRICE), input('where', t('wish.where'))],
    more: () => [],
    details: [],
    save: (fields) => {
      const saved = tried(() => store.changeIn(FIRST, (state) => { if (wish) cave.updateWish(state, wish.id, fields); else cave.addWish(state, fields); }));
      if (saved && from) { closeDialog(); toast(t('wish.added')); }
      return saved;
    },
  });
}

// The wine joins the chosen cellar, then leaves the wishlist. The maximum price is not the price paid: it is not copied.
/** @param {Wish} wish */
function openPurchase(wish) {
  const cellars = cellarNames();
  const choice = el('select', { name: 'cellar' }, ...cellars.map(({ id, text }) => el('option', { value: id, textContent: text })));
  choice.value = store.current;
  openWineForm({
    title: t('wish.buy'),
    current: { ...wish, price: null },
    before: [cellars.length > 1 ? el('label', { className: 'field', textContent: t('wish.cellar') }, choice) : null],
    more: bottleDetails,
    details: [],
    save: (fields) => {
      const target = cellars.length > 1 ? choice.value : store.current;
      const bought = tried(() => {
        cave.findWish(store.stateOf(FIRST), wish.id); // it may have been bought from another device
        store.changeIn(target, (state) => cave.addBottles(state, fields, Number(fields.quantity)));
      });
      if (!bought) return false;
      // The bottles are in the cellar: the form closes even if the wish stays, so that they are not added twice.
      closeDialog();
      if (tried(() => store.changeIn(FIRST, (state) => cave.deleteWish(state, wish.id)))) toast(t('wish.bought', cellarNamed(target)));
      return true;
    },
  });
}

export function openSyncForm() {
  const repo = el('input', { value: syncer.config?.repo ?? '', placeholder: t('sync.repoPlaceholder'), required: true, autocapitalize: 'none', autocomplete: 'off', spellcheck: false });
  const token = el('input', { type: 'password', required: true, autocomplete: 'off' });
  showDialog(el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const config = { repo: repo.value.trim(), token: token.value.trim() };
      if (!isRepo(config.repo)) { toast(t('error.repoFormat')); return; }
      if (!tried(() => { syncer.configure(config); })) return;
      closeDialog();
      ui.refresh();
    },
  },
  heading(t('sync.title'), t('sync.intro')),
  el('label', { className: 'field', textContent: t('sync.repoInput') }, repo),
  el('label', { className: 'field', textContent: t('sync.tokenInput') }, token),
  el('p', { className: 'help', textContent: t('sync.tokenHelp') }),
  actions(t('common.save'))));
}
