// Lo escrito en el journal no se pierde ni se cruza entre usuarios, y si algo
// falla se ve. Viene de la auditoría del 21/12/2026: un fallo de carga borraba
// el borrador, los errores de las fases 1 y 2 no se dibujaban y el borrador se
// guardaba sin usuario.
import { expect, test, type Page } from '@playwright/test';
import { ANA, baseConPlan, entrar } from './ayudas';
import { SupabaseFalso } from './supabaseFalso';

const BETO = { id: '22222222-2222-4222-8222-222222222222', email: 'beto@test.local' };
const HOY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** Usuario con el briefing de hoy aceptado: el journal de hoy abre directo. */
function listoParaEscribir(db: SupabaseFalso): SupabaseFalso {
  db.tabla('omega_briefings').push({
    user_id: db.usuario.id,
    briefing_date: HOY,
    acknowledged_at: `${HOY}T12:00:00Z`,
    content: {},
  });
  return db;
}

function baseDeBeto(): SupabaseFalso {
  const db = new SupabaseFalso(BETO);
  db.tabla('trading_plan').push({ user_id: BETO.id, trader_type: 'day', setups: [], scenarios: [] });
  db.tabla('profiles').push({ id: BETO.id, email: BETO.email, display_name: 'Beto' });
  return listoParaEscribir(db);
}

/** Hace fallar una ruta de Supabase hasta que se llame a la función que devuelve. */
async function hacerFallar(page: Page, ruta: string) {
  await page.route(ruta, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fallback()
      : route.fulfill({
          status: 500,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ message: 'fallo de prueba' }),
        }),
  );
  return () => page.unroute(ruta);
}

const directriz = (page: Page) => page.getByPlaceholder('¿Cuál era el plan antes de operar?');

test('si falla la carga, se avisa y el borrador sigue ahí al reintentar', async ({ page }) => {
  await entrar(page, listoParaEscribir(baseConPlan()));
  await page.goto('/journal/nuevo');
  await directriz(page).fill('Long en NQ sobre 25.000; short si pierde 24.950');

  const arreglar = await hacerFallar(page, '**/rest/v1/funding_accounts**');
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el journal');
  // Sin formulario vacío: escribir ahí pisaría lo que ya había.
  await expect(directriz(page)).toHaveCount(0);

  await arreglar();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(directriz(page)).toHaveValue('Long en NQ sobre 25.000; short si pierde 24.950');
});

test('si falla el sello de la Fase 1, el error se ve y no se pierde lo escrito', async ({ page }) => {
  await entrar(page, listoParaEscribir(baseConPlan()));
  await page.goto('/journal/nuevo');
  await page.getByRole('button', { name: 'Confianza' }).click();
  await directriz(page).fill('Solo NY AM');

  const arreglar = await hacerFallar(page, '**/rest/v1/journal_entries?on_conflict**');
  await page.getByRole('button', { name: 'Sellar Análisis' }).click();
  await expect(page.getByRole('alert')).toHaveText(/No se pudo sellar la Fase 1/);
  await expect(directriz(page)).toHaveValue('Solo NY AM');

  await arreglar();
  await page.getByRole('button', { name: 'Sellar Análisis' }).click();
  await expect(page.getByText(/Fase 1 sellada/)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('si falla el sello de la Fase 2, el error se ve', async ({ page }) => {
  const db = baseConPlan();
  db.tabla('journal_entries').push({
    id: '55555555-5555-4555-8555-555555555555',
    user_id: ANA.id,
    entry_date: HOY,
    emotional_state: 'Calma',
    directriz: 'Solo NY AM',
    top_down: { htf: {}, ltf: {} },
    screenshots: [],
    custom_fields: { phase1_sealed_at: `${HOY}T13:00:00Z` },
  });
  await entrar(page, db);
  await page.goto('/journal/nuevo');
  await page.getByRole('button', { name: 'No', exact: true }).first().click();

  await hacerFallar(page, '**/rest/v1/rpc/save_journal_operations');
  await page.getByRole('button', { name: 'Sellar Ejecución' }).click();
  await expect(page.getByRole('alert')).toHaveText(/No se pudo sellar la Fase 2/);
});

test('en un navegador compartido, cada usuario ve solo su borrador', async ({ page }) => {
  const ana = listoParaEscribir(baseConPlan());
  await entrar(page, ana);
  await page.goto('/journal/nuevo');
  await directriz(page).fill('Plan privado de Ana');
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click();
  await expect(page.getByPlaceholder('nombre@dominio.com')).toBeVisible();

  await page.unrouteAll();
  await entrar(page, baseDeBeto());
  await page.goto('/journal/nuevo');
  await expect(directriz(page)).toHaveValue('');
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click();
  await expect(page.getByPlaceholder('nombre@dominio.com')).toBeVisible();

  // Ana no pierde lo suyo por haber cerrado sesión.
  await page.unrouteAll();
  await entrar(page, ana);
  await page.goto('/journal/nuevo');
  await expect(directriz(page)).toHaveValue('Plan privado de Ana');
});

test('pasar de un día a otro no copia el borrador del primero en el segundo', async ({ page }) => {
  await entrar(page, listoParaEscribir(baseConPlan()));
  await page.goto('/journal/nuevo?date=2026-07-01');
  await directriz(page).fill('Texto del 1 de julio');
  // Navegación dentro de la app (sin recargar), como al abrir otro día.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/journal/nuevo?date=2026-07-02');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.locator('.date-picker-trigger')).toContainText('2 de julio');
  await expect(directriz(page)).toHaveValue('');
});
