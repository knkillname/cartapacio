import js from '@eslint/js';
import type { Linter } from 'eslint';
import pluginVue from 'eslint-plugin-vue';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Flat ESLint configuration for the strict TypeScript repository.
 * Keeps core isomorphic, renderer sandboxed from Node/Electron, and scripts typed.
 */
const config: Linter.Config[] = [
  {
    ignores: [
      'node_modules/**',
      'out/**',
      'dist/**',
      'tmp/**',
      'docs/**',
      'po/**',
      'openspec/**',
      'assets/**',
      'packaging/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        sourceType: 'module'
      }
    }
  },
  {
    files: ['src/**/*.{ts,vue}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/attributes-order': 'off'
    }
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'Core must stay isomorphic: no node built-ins.' },
            {
              group: ['electron', 'electron/*'],
              message: 'Core must stay isomorphic: no Electron imports.'
            },
            {
              group: ['vue', 'pinia', 'vue/*', '@vue/*'],
              message: 'Core must stay isomorphic: no Vue imports.'
            }
          ]
        }
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'process', 'Buffer']
    }
  },
  {
    files: ['src/renderer/**/*.{ts,vue}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*'],
              message: 'Renderer must not import Node built-ins; use preload IPC.'
            },
            {
              group: ['electron', 'electron/*'],
              message: 'Renderer must not import Electron; use preload IPC.'
            }
          ]
        }
      ]
    }
  },
  {
    files: ['tests/**/*.ts', 'scripts/**/*.ts', 'config/*.config.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } }
  },
  {
    files: ['tests/**/*.ts', 'config/*.config.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' }
  }
];

export default config;
