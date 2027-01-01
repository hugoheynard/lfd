// @ts-check
import eslint from '@eslint/js';
import tslint from 'typescript-eslint';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';

/** Lint de la porte de Folie Event : la même forme que les autres fronts du dépôt. */
export default tslint.config(
  { ignores: ['node_modules', 'dist', '.angular', '.wrangler', 'eslint.config.mjs'] },
  eslint.configs.recommended,
  ...tslint.configs.recommended,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.serviceworker },
      sourceType: 'module',
    },
    rules: {
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
      '@typescript-eslint/no-explicit-any': 'error',
      // `interface FoldCustomIcons extends Record<…>` : la seule façon d'ajouter nos icônes à fold.
      '@typescript-eslint/no-empty-object-type': [
        'error',
        { allowInterfaces: 'with-single-extends' },
      ],
    },
  },
  { files: ['trial/*.mjs', 'tools/*.mjs'], languageOptions: { globals: { ...globals.node } } },
);
