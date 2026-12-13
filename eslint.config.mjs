// ESLint for the toolkit's own scripts: the recommended JavaScript, Node,
// promise, and unicorn rules, with a few relaxations for CLI entry points.

import js from '@eslint/js';
import pluginN from 'eslint-plugin-n';
import pluginPromise from 'eslint-plugin-promise';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';

export default [
  // Global ignores - must be first
  {
    ignores: ['**/node_modules/**'],
  },

  {
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.es2020,
      },
    },
  },

  pluginN.configs['flat/recommended'],
  pluginPromise.configs['flat/recommended'],
  unicorn.configs.recommended,

  {
    files: ['**/*.{mjs,js}'],
    rules: {
      'n/no-unpublished-import': 'off', // Allow devDependencies in scripts
    },
  },

  // CLI scripts are genuine entry points, so process.exit() and short names are
  // fine.
  {
    name: 'project:cli-scripts',
    files: ['scripts/**/*.{mjs,js}'],
    rules: {
      'n/no-process-exit': 'off',
      'unicorn/import-style': 'off',
      'unicorn/no-null': 'off',
      'unicorn/no-process-exit': 'off',
      'unicorn/prevent-abbreviations': 'off',
    },
  },
];
