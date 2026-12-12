// Configuración de ESLint (formato "flat" de ESLint 10).
// Por qué: atrapar errores comunes de React y TypeScript antes del build.
// Meta del proyecto: 0 errores. Los avisos ("warn") del código viejo se
// corrigen solo cuando una tarea toca ese archivo (ver REVIEW.md).
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // Carpetas que no son código de la app del navegador.
  // supabase/functions corre en Deno y tiene otras reglas de imports.
  {
    ignores: [
      'dist',
      'dist-e2e',
      'playwright-report',
      'test-results',
      'node_modules',
      'supabase/functions',
      'vite.config.js',
      'vite.config.d.ts',
    ],
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      // Solo las dos reglas clásicas de hooks; las nuevas del React Compiler
      // del plugin v7 se dejan para más adelante.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // CLAUDE.md permite `any` solo con justificación: se avisa, no se bloquea.
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Los tests corren en Node, no en el navegador.
    files: ['**/*.test.ts'],
    languageOptions: { globals: globals.node },
  },
);
