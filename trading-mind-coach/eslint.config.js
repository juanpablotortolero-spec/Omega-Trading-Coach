// Configuración de ESLint (formato "flat" de ESLint 10).
// Por qué: atrapar errores comunes de React y TypeScript antes del build.
// Meta del proyecto: 0 errores. Los avisos ("warn") del código viejo se
// corrigen solo cuando una tarea toca ese archivo (ver REVIEW.md).
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const MENSAJE_SIN_IA =
  'Omega no usa IA (CLAUDE.md §1): el Coach funciona con reglas y plantillas. Volver a agregarla lo decide el dueño.';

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
      // Omega ya no usa IA (CLAUDE.md §1, desde septiembre de 2026): el Coach
      // funciona con reglas y plantillas. Antes era solo una regla escrita;
      // así el CI la hace cumplir. Para volver a usar IA, el dueño lo decide
      // y se quita esta regla en el mismo PR.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'ai', message: MENSAJE_SIN_IA },
            { name: 'openai', message: MENSAJE_SIN_IA },
          ],
          patterns: [
            {
              group: ['@anthropic-ai/*', '@ai-sdk/*', '@google/genai', '@google/generative-ai'],
              message: MENSAJE_SIN_IA,
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/api\\.(anthropic|openai)\\.com/]',
          message: MENSAJE_SIN_IA,
        },
        {
          selector: 'TemplateElement[value.raw=/api\\.(anthropic|openai)\\.com/]',
          message: MENSAJE_SIN_IA,
        },
      ],
    },
  },
  {
    // Los tests corren en Node, no en el navegador.
    files: ['**/*.test.ts'],
    languageOptions: { globals: globals.node },
  },
);
