// Tests E2E con Playwright (paso 9 de docs/PIRAMIDE_TESTING.md).
// La app se construye apuntando a un Supabase falso (e2e/supabaseFalso.ts):
// los tests nunca tocan la base de producción.
import { defineConfig, devices } from '@playwright/test';

const PUERTO = 4174;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PUERTO}`,
    locale: 'es-ES',
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
    // En el contenedor de Claude el navegador viene preinstalado en otra ruta.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PUERTO} --strictPort`,
    url: `http://localhost:${PUERTO}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: 'http://supabase.test',
      VITE_SUPABASE_ANON_KEY: 'anon-falsa-e2e',
    },
  },
});
