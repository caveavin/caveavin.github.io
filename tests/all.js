// Runs every test file, one after another.
import { report } from './harness.js';

for (const name of ['model', 'label', 'backlabel', 'details', 'completion', 'wines', 'aging', 'photo', 'flatten', 'sync', 'store', 'syncer', 'i18n', 'architecture']) await import(`./${name}.test.js`);
report();
