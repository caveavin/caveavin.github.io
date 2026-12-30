// The dialogs about a bottle, a wine or a wish: what is shown, and what is done with a tap.

import { estimate } from './aging.js';
import { cap, goneDetails, goneMark, group, iconButton, rowText } from './components.js';
import { album, attempt, cellarNamed, cellarNames, compareNames, errorText, FIRST, formatAlcohol, formatDate, formatDay, formatGrapes, formatPrice, formatRating, formatSize, label, mealDetails, origin, outingName, place, store, tried, ui } from './context.js';
import { missing, readDetails } from './details.js';
import { $, button, closeDialog, compact, el, toast } from './dom.js';
import { t } from './i18n.js';
import { photoButtons, photoChoice, readBack, savePhoto, sidePhoto } from './labelphotos.js';
import { readPhoto } from './photo.js';
import * as cave from './model.js';
import * as records from './records.js';
import { actions, ask, heading, showSheet, terms } from './sheets.js';
import { compare } from './text.js';
import { bottleDetails, COMPLETED, openWineForm, PRICE, wineFields } from './wineform.js';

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
  const { wine, stock, away, drunk, given, outside } = view;
  const gone = [...drunk, ...given, ...outside].sort((a, b) => compare(b.consumedAt ?? '', a.consumedAt ?? ''));
  const average = records.averageRating([...drunk, ...outside]);
  const placed = stock.filter((b) => b.position).length;
  showSheet(wine, ...compact([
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
    button(!stock.length && (drunk.length || given.length) ? t('wine.wishAgain') : t('wish.add'), () => openWishForm(null, wine), stock.length ? 'tonal wide' : 'primary wide'),
    stock.length > 0 && el('h3', { textContent: t('header.count', stock.length) }),
    stock.length > 0 && group(...stock.map((b) => el('button', { type: 'button', className: 'row bottle', onclick: () => openBottle(b) },
      cap(b), rowText(place(b.position), [b.size != null && formatSize(b.size), b.price != null && formatPrice(b.price), b.notes].filter(Boolean).join(' · '))))),
    away.length > 0 && el('h3', { textContent: t('away.title', away.length) }),
    away.length > 0 && group(...away.map((b) => el('button', { type: 'button', className: 'row away', onclick: () => openAway(b) },
      cap(b), rowText(mealDetails(b) || t('away.noMeal'), [b.size != null && formatSize(b.size), b.price != null && formatPrice(b.price), b.notes].filter(Boolean).join(' · '))))),
    gone.length > 0 && el('h3', { textContent: t('history.gone') }),
    gone.length > 0 && group(...gone.map((b) => el('button', { type: 'button', className: 'row drunk', onclick: () => openGone(b) },
      cap(b), rowText(formatDate(b.consumedAt ?? '', true), goneDetails(b)), goneMark(b)))),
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
  return sides.length > 0 && el('div', { className: 'photos' }, ...sides.map((side) => el('button', { type: 'button', onclick: () => openPhoto(wineId, side, back) },
    sidePhoto(wineId, side), el('small', { textContent: t(`photo.${side}`) }))));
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
  let saved = false;
  const save = async () => {
    try {
      saved = true;
      await savePhoto(cellar, wineId, side, choice.read(), choice.later());
      if (buttons.isConnected && $('dialog').open) back();
    } catch (error) {
      saved = false;
      toast(errorText(error));
    }
  };
  const confirm = button(t('common.save'), save, 'primary wide');
  confirm.hidden = true;
  const buttons = photoButtons(async (chosen, say) => {
    confirm.hidden = true;
    const flat = await choice.offer(chosen);
    read.hidden = status.hidden = true; // they are about the previous photo
    saved = false;
    current?.remove();
    choice.node.hidden = confirm.hidden = false;
    say(t('label.reading'));
    if (flat?.turn) await flat.turn();
    // A dark label is found from its text. Without the reader, for example offline, the photo stays whole.
    else if (!await choice.again(await readPhoto(chosen).catch(() => [])) && !flat && !saved) return void await save(); // nothing to choose, and the wine shows it
    say('');
    if (!flat && !saved && !buttons.isConnected) await save(); // the sheet was closed before there was a choice
  });
  const current = file ? el('div', { className: 'photos whole' }, sidePhoto(wineId, side)) : null;
  const status = el('p', { className: 'help' });
  status.setAttribute('role', 'status');
  const read = button(t('label.complete'), async () => {
    read.disabled = true;
    status.textContent = t('label.reading');
    try {
      const bytes = await album.get(records.photoOf(store.state, wineId, side) ?? '');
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
  showSheet(wine, ...compact([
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
  const outside = records.isOutside(bottle);
  const stars = records.stars(bottle);
  showSheet(bottle, ...compact([
    heading(label(bottle), origin(bottle)),
    labelPhotos(bottle.wineId, () => openGone(bottle)),
    terms([
      [bottle.given ? t('gift.date') : outside ? t('outside.date') : t('drink.date'), formatDate(bottle.consumedAt ?? '', true)],
      [t('outside.place'), !bottle.given && bottle.place],
      [t('drink.rating'), stars && t('drink.stars', stars)],
      [t('gift.to'), bottle.givenTo],
      [t('gone.occasion'), bottle.occasion],
      [t('drink.dishes'), !bottle.given && bottle.dishes],
      [t('drink.comment'), bottle.comment],
      [t('bottle.size'), bottle.size != null && formatSize(bottle.size, records.isGlass(bottle))],
      [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
      [t('bottle.notes'), bottle.notes],
    ]),
    button(t('wish.add'), () => openWishForm(null, bottle), 'primary wide'),
    wineButton(bottle),
    !outside && (bottle.given ? button(t('gift.change'), () => openGift(bottle), 'tonal wide') : button(t('drink.change'), () => openDrink(bottle), 'tonal wide')),
    !outside && button(t('gone.putBack'), () => ask(bottle.given ? t('gift.confirmPutBack') : t('drink.confirmPutBack'), t('gone.putBack'), () => {
      if (attempt((state) => cave.putBack(state, bottle.id))) toast(t('gone.isBack'));
    }), 'tonal wide'),
    records.isOnOuting(bottle) && button(t('outing.show'), () => openOuting(records.outingKey(bottle)), 'tonal wide'),
    outside && el('div', { className: 'tools' },
      iconButton('edit', t('common.edit'), () => openOutside(bottle)),
      iconButton('remove', t('common.delete'), () => ask(t('outside.confirmDelete'), t('common.delete'),
        () => attempt((state) => cave.deleteBottle(state, bottle.id)), 'danger'), 'danger')),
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
  showSheet(bottle, ...compact([
    heading(label(bottle), origin(bottle)),
    labelPhotos(bottle.wineId, () => openBottle(bottle)),
    details,
    !position && button(t('bottle.place'), move, 'tonal wide'),
    button(t('bottle.drink'), () => openDrink(bottle), 'primary wide'),
    button(t('bottle.give'), () => openGift(bottle), 'tonal wide'),
    button(t('bottle.takeAlong'), () => openMeal(bottle), 'tonal wide'),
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

// A bottle taken along to a meal: it is drunk, given or brought back.
/** @param {BottleView} bottle */
export function openAway(bottle) {
  const meal = records.awayFor(bottle);
  showSheet(bottle, ...compact([
    heading(label(bottle), origin(bottle)),
    labelPhotos(bottle.wineId, () => openAway(bottle)),
    terms([
      [t('bottle.location'), t('away.one')],
      [t('away.day'), meal.day && formatDay(meal.day, true)],
      [t('outside.place'), meal.place],
      [t('gone.occasion'), meal.occasion],
      [t('bottle.size'), bottle.size != null && formatSize(bottle.size)],
      [t('bottle.price'), bottle.price != null && formatPrice(bottle.price)],
      [t('bottle.notes'), bottle.notes],
    ]),
    button(t('bottle.drink'), () => openDrink(bottle), 'primary wide'),
    button(t('bottle.give'), () => openGift(bottle), 'tonal wide'),
    button(t('gone.putBack'), () => { if (attempt((state) => cave.putBack(state, bottle.id))) { closeDialog(); toast(t('gone.isBack')); } }, 'tonal wide'),
    button(t('away.change'), () => openMeal(bottle), 'tonal wide'),
    wineButton(bottle),
    el('div', { className: 'tools' },
      iconButton('edit', t('common.edit'), () => openForm(bottle)),
      iconButton('remove', t('common.delete'), () => ask(t('bottle.confirmDelete'), t('common.delete'),
        () => attempt((state) => cave.deleteBottle(state, bottle.id)), 'danger'), 'danger')),
  ]));
}

// To take a bottle along, or to correct the meal.
/** @param {BottleView} bottle */
function openMeal(bottle) {
  const meal = records.awayFor(bottle);
  const day = el('input', { type: 'date', name: 'day', value: meal.day });
  const where = placeInput(meal.place);
  const occasion = occasionInput(meal.occasion);
  const save = (/** @type {Cellar} */ state) => cave.takeAlong(state, bottle.id, { day: day.value, place: where.value, occasion: occasion.value });
  showSheet(bottle, el('form', { onsubmit: (e) => { e.preventDefault(); if (attempt(save)) closeDialog(); } },
    heading(label(bottle)),
    el('p', { className: 'help', textContent: t('away.help') }),
    el('label', { className: 'field', textContent: t('away.day') }, day),
    el('label', { className: 'field', textContent: t('outside.place') }, where),
    el('label', { className: 'field', textContent: t('gone.occasion') }, occasion),
    actions(records.isAway(bottle) ? t('common.save') : t('drink.confirm'))));
}

// To record a bottle as drunk, or to correct what was told of it.
/** @param {BottleView} bottle */
function openDrink(bottle) {
  const drunk = Boolean(bottle.consumedAt);
  const { day, place: where, occasion } = drunk ? { ...bottle, day: records.localDay(new Date(bottle.consumedAt ?? '')) } : { ...records.awayFor(bottle), day: records.leavingDay(bottle) };
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      /** @type {Record<string, any>} */
      const fields = Object.fromEntries(new FormData(form));
      const save = (/** @type {Cellar} */ state) => (drunk ? cave.changeDrink(state, bottle.id, fields)
        : cave.drinkBottle(state, bottle.id, Number(fields.rating), fields.comment, fields.day, fields.occasion, fields));
      if (attempt(save)) closeDialog();
    },
  },
  heading(label(bottle)),
  ratingField(drunk ? records.stars(bottle) : 0),
  el('label', { className: 'field', textContent: t('drink.comment') }, commentInput(bottle.comment)),
  dishesField(bottle.dishes),
  // At home, the place would be one more field for nothing.
  (drunk || records.isAway(bottle)) && el('label', { className: 'field', textContent: t('outside.place') }, placeInput(where)),
  el('label', { className: 'field', textContent: t('gone.occasion') }, occasionInput(occasion)),
  el('label', { className: 'field', textContent: t('drink.date') }, dayInput(day)),
  actions(drunk ? t('common.save') : t('drink.confirm')));
  showSheet(bottle, form);
}

// To give a bottle, or to correct a gift.
/** @param {BottleView} bottle */
function openGift(bottle) {
  const to = el('input', { name: 'to', value: bottle.givenTo ?? '', autocomplete: 'off' });
  const occasion = occasionInput(bottle.given ? bottle.occasion : records.awayFor(bottle).occasion);
  const day = dayInput(bottle.consumedAt ? records.localDay(new Date(bottle.consumedAt)) : records.leavingDay(bottle));
  const save = (/** @type {Cellar} */ state) => (bottle.given ? cave.changeGift : cave.giveBottle)(state, bottle.id, to.value, occasion.value, day.value);
  showSheet(bottle, el('form', { onsubmit: (e) => { e.preventDefault(); if (attempt(save)) closeDialog(); } },
    heading(label(bottle)),
    el('label', { className: 'field', textContent: t('gift.date') }, day),
    el('label', { className: 'field', textContent: t('gift.to') }, to),
    el('label', { className: 'field', textContent: t('gone.occasion') }, occasion),
    actions(bottle.given ? t('common.save') : t('drink.confirm'))));
}

const ratingField = (rating = 0) => el('fieldset', { className: 'rating' },
  el('legend', { textContent: t('drink.rating') }),
  el('label', { className: 'chip' }, el('input', { type: 'radio', name: 'rating', value: '', checked: !rating }), t('drink.noRating')),
  ...[1, 2, 3, 4, 5].map((n) => el('label', { className: 'star' },
    el('input', { type: 'radio', name: 'rating', value: n, checked: n === rating, ariaLabel: t('drink.stars', n) }), el('span', { textContent: '★' }))));

const commentInput = (value = '') => el('textarea', { name: 'comment', rows: 3, value });

const occasionInput = (value = '') => el('input', { name: 'occasion', value, autocomplete: 'off' });

const dishesField = (value = '') => el('label', { className: 'field', textContent: t('drink.dishes') }, el('input', { name: 'dishes', value, autocomplete: 'off' }));

const placeInput = (value = '') => el('input', { name: 'place', value, autocomplete: 'off' });

/** @param {string} value */
const dayInput = (value) => el('input', { type: 'date', name: 'day', value, max: records.localDay(), required: true });

/**
 * @param {BottleView | null} bottle
 * @param {Position | null} position
 */
export function openForm(bottle, position = null) {
  const loose = !bottle && position ? records.unplaced(store.state) : [];
  openWineForm({
    title: bottle ? t('common.edit') : position ? t('form.addAt', place(position)) : t('form.addUnplaced'),
    current: bottle ?? {},
    before: [loose.length ? el('label', { className: 'field', textContent: t('form.existing') }, el('select', {
      onchange: (e) => { if (attempt((state) => cave.moveBottle(state, e.target.value, position))) closeDialog(); },
    }, el('option', { value: '', textContent: t('form.choose') }), ...loose.map((b) => el('option', { value: b.id, textContent: label(b) })))) : null],
    known: bottle ? [] : knownWines(),
    scan: !bottle,
    keep: !bottle,
    quantity: !bottle,
    more: bottleDetails,
    details: ['grapes', 'price', 'size', ...COMPLETED],
    after: bottle && othersField(bottle, true),
    save: (fields) => {
      let wineId = '';
      const saved = attempt((state) => {
        if (bottle) cave.updateBottle(state, bottle.id, fields, Boolean(fields.all));
        else [{ wineId }] = cave.addBottles(state, fields, Number(fields.quantity), position, /** @type {string[]} */ (fields.read));
      });
      if (saved) keepPhotos(wineId, fields);
      return saved;
    },
  });
}

// An outing, with all its wines. A wine drunk alone is an outing too: this is where another one is added to it.
/** @param {string} key */
export function openOuting(key) {
  const outing = records.outings(store.state).get(key);
  if (!outing) return; // changed on another device
  const { day, place: where, occasion, bottles } = outing;
  showSheet({ color: '' }, ...compact([
    heading(outingName(outing)),
    terms([
      [t('outside.date'), formatDay(day, true)],
      [t('outside.place'), where],
      [t('gone.occasion'), occasion],
    ]),
    group(...bottles.map((b) => el('button', { type: 'button', className: 'row drunk', onclick: () => openGone(b) },
      cap(b), rowText(label(b), goneDetails(b, true)), goneMark(b)))),
    button(t('outing.add'), () => openOutside(null, outing), 'primary wide'),
    button(t('outing.change'), () => openOutingChange(outing), 'tonal wide'),
  ]));
}

/** @param {Outing} outing */
function openOutingChange({ key, day, place: where, occasion, bottles }) {
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      if (attempt((state) => cave.changeOuting(state, key, fields))) closeDialog();
    },
  },
  heading(t('outing.change')),
  el('p', { className: 'help', textContent: t('outing.help', bottles.length) }),
  ...outingFields({ day, place: where, occasion }),
  actions(t('common.save')));
  showSheet({ color: '' }, form);
}

/** @param {Meal} meal */
const outingFields = ({ day, place: where, occasion }) => [
  el('div', { className: 'pair' },
    el('label', { className: 'field', textContent: t('outside.date') }, dayInput(day)),
    el('label', { className: 'field', textContent: t('outside.place') }, placeInput(where))),
  el('label', { className: 'field', textContent: t('gone.occasion') }, occasionInput(occasion)),
];

// A bottle drunk outside the cellar: a new one, or one to correct.
/**
 * @param {BottleView | null} bottle
 * @param {Meal | null} outing the one a new bottle is added to
 */
export function openOutside(bottle, outing = null) {
  const meal = bottle ? { day: records.localDay(new Date(bottle.consumedAt ?? '')), place: bottle.place ?? '', occasion: bottle.occasion ?? '' } : outing ?? { day: records.localDay(), place: '', occasion: '' };
  const others = bottle && othersField(bottle, false); // correcting what was drunk elsewhere must not change the cellar by surprise
  openWineForm({
    title: bottle ? t('common.edit') : outing ? t('outing.next') : t('outside.new'),
    current: bottle ?? {},
    known: bottle ? [] : knownWines(),
    scan: !bottle,
    keep: !bottle,
    quantity: false,
    // First, as the photo of a label pushes what follows below the screen.
    before: outingFields(meal),
    main: () => [
      ratingField(bottle ? records.stars(bottle) : 0),
      el('label', { className: 'field', textContent: t('drink.comment') }, commentInput(bottle?.comment)),
      dishesField(bottle?.dishes),
    ],
    more: (input, grapes) => bottleDetails(input, grapes, true),
    details: ['grapes', 'price', 'size', ...COMPLETED],
    after: others,
    another: bottle ? null : { text: t('outing.another'), open: ({ day, place: where, occasion }) => openOutside(null, { day: String(day), place: String(where), occasion: String(occasion) }) },
    save: (fields) => {
      let wineId = '';
      const saved = attempt((state) => {
        if (bottle) cave.changeOutside(state, bottle.id, fields, Boolean(fields.all));
        else ({ wineId } = cave.addOutside(state, fields, /** @type {string[]} */ (fields.read)));
      });
      if (saved) keepPhotos(wineId, fields);
      return saved;
    },
  });
  if (others) onlyThisBottle({ target: others.querySelector('input') });
}

// The wines that can be chosen in a form instead of being typed again.
const knownWines = () => records.wines(store.state).map(({ wine }) => wine).sort(compareNames);

// Whether a correction is for the other bottles of the wine too, if it has any.
/**
 * @param {BottleView} bottle
 * @param {boolean} checked
 */
function othersField(bottle, checked) {
  const others = cave.identical(store.state, bottle.id);
  return others.length ? el('label', { className: 'check' },
    el('input', { type: 'checkbox', name: 'all', checked, onchange: onlyThisBottle }),
    el('span', { textContent: t('form.identical', others.length, others.filter((b) => b.consumedAt).length) })) : null;
}

// The photos taken in the form become those of the wine, unless it already has them. "later" is what replaces them once ready.
/**
 * @param {string} wineId
 * @param {Record<string, any>} fields
 */
async function keepPhotos(wineId, { photo, backPhoto, better, backBetter }) {
  /** @type {Record<string, unknown>} */
  const photos = { front: photo, back: backPhoto };
  /** @type {Record<string, any>} */
  const later = { front: better, back: backBetter };
  const cellar = store.current;
  await null; // the form closes first: a message shown in it would go away with it
  const already = [];
  for (const side of records.SIDES) {
    const bytes = photos[side];
    if (!(bytes instanceof ArrayBuffer)) continue;
    if (records.photoOf(store.stateOf(cellar), wineId, side)) already.push(t(`photo.${side}`).toLowerCase());
    else await savePhoto(cellar, wineId, side, bytes, later[side]).catch((error) => toast(errorText(error)));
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
  showSheet(
    wish,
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
