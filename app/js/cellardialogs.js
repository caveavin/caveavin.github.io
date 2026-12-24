// The dialogs about the cellars and their sharing.

import { group, row } from './components.js';
import { cellarNames, store, syncer, tried, ui } from './context.js';
import { closeDialog, el, showDialog, toast } from './dom.js';
import { t } from './i18n.js';
import { actions, heading } from './sheets.js';
import { isRepo } from './sync.js';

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
