import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'demo/starfall-env.d.ts', '**/*.sf.css', '**/*.sf'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.js', 'demo/**/*.js', 'demo/**/*.ts', 'examples/**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.es2024,
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: 'ScionJS prohibits innerHTML sinks. Use <template> cloning and data-sc-bind.',
        },
        {
          property: 'outerHTML',
          message: 'ScionJS prohibits outerHTML sinks. Use <template> cloning and data-sc-bind.',
        },
        {
          property: 'insertAdjacentHTML',
          message: 'ScionJS prohibits insertAdjacentHTML sinks. HTML owns structure.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='style']",
          message: 'ScionJS prohibits inline style manipulation. CSS owns presentation.',
        },
      ],
    },
  },
  {
    files: ['cli/**/*.js', 'tests/**/*.ts', 'tests/**/*.js', 'vite.config.ts'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.es2024,
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  prettierConfig,
];
