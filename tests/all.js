// Runs every test file, one after another, or those named on the command line.
import { report } from './harness.js';

const chosen = globalThis.process?.argv.slice(2) ?? [];
const all = ['model', 'label', 'backlabel', 'details', 'completion', 'wines', 'sorting', 'aging', 'photo', 'flatten', 'darklabel', 'sync', 'store', 'album', 'syncer', 'i18n', 'colors', 'architecture'];
for (const name of chosen.length ? chosen : all) await import(`./${name}.test.js`);
report();
