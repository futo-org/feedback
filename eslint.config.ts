import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import eslintPluginUnicorn from 'eslint-plugin-unicorn';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  ...svelte.configs['flat/prettier'],
  eslintPluginUnicorn.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
        project: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    files: ['**/src/**/*.ts', '**/src/**/*.svelte'],
    rules: {
      'svelte/no-navigation-without-resolve': 'off',
      '@typescript-eslint/require-array-sort-compare': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    rules: {
      curly: 2,
      eqeqeq: 'error',
      'no-shadow': 'off',
      'unicorn/require-module-specifiers': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/prevent-abbreviations': 'off',
      'unicorn/filename-case': 'off',
      'unicorn/no-null': 'off',
      'unicorn/prefer-top-level-await': 'off',
      'unicorn/prefer-event-target': 'off',
      'unicorn/no-thenable': 'off',
      'unicorn/no-nested-ternary': 'off',
      'unicorn/import-style': 'off',
      'unicorn/prefer-structured-clone': 'off',
      'unicorn/no-for-loop': 'off',
      'unicorn/no-process-exit': 'off',
      'unicorn/no-array-reverse': 'off',
      'unicorn/no-useless-undefined': 'off',
      'unicorn/prefer-spread': 'off',
      'unicorn/name-replacements': 'off',
      'unicorn/consistent-boolean-name': 'off',
      'unicorn/consistent-class-member-order': 'off',
      'unicorn/no-unreadable-for-of-expression': 'off',
      'unicorn/no-top-level-assignment-in-function': 'off',
      'unicorn/no-break-in-nested-loop': 'off',
      'unicorn/prefer-simple-condition-first': 'off',
      'unicorn/prefer-ternary': 'off',
      'unicorn/prefer-combined-guards': 'off',
      'unicorn/require-array-sort-compare': 'off',
      'unicorn/class-reference-in-static-methods': ['error', { preferThis: false, preferSuper: false }],
      'unicorn/prefer-minimal-ternary': 'off',
      'unicorn/no-declarations-before-early-exit': 'off',
      'unicorn/prefer-default-parameters': 'off',
      'object-shorthand': ['error', 'always'],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`^(src|test)(/.*)?(?<!\.js|\.json)$`,
              message: 'Project-internal imports need an explicit .js extension.',
            },
          ],
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['load/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly' } },
  },
  {
    ignores: [
      '**/dist',
      '**/.wrangler',
      '**/worker-configuration.d.ts',
      '**/.svelte-kit',
      '**/build',
      '**/playwright-report',
      '**/test-results',
      'deployment/**',
    ],
  },
  {
    files: ['server/scripts/load/worker.ts'],
    rules: {
      'unicorn/no-top-level-side-effects': 'off',
      'unicorn/no-global-object-property-assignment': 'off',
    },
  },
]);
