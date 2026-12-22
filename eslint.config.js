import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-shadow': 'error',
      'no-implied-eval': 'error',
      'no-eval': 'error',
    },
  },
  // The logic and services only get what exists in every environment. The browser page is reserved for the interface.
  { files: ['app/js/**'], languageOptions: { globals: { ...globals['shared-node-browser'], localStorage: 'off', sessionStorage: 'off' } } },
  { files: ['app/js/{main,context,dom,dialogs,views}.js'], languageOptions: { globals: globals.browser } },
  { files: ['app/sw.js'], languageOptions: { sourceType: 'script', globals: globals.serviceworker } },
  { files: ['tests/**'], languageOptions: { globals: globals['shared-node-browser'] } },
  { files: ['tests/harness.js'], languageOptions: { globals: { document: 'readonly', process: 'readonly' } } },
];
