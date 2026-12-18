// Recorrido de accesibilidad: axe revisa el login y cada pantalla principal.
// Por qué: los fallos que axe detecta (campos sin etiqueta, botones sin
// nombre, ARIA mal usado) impiden usar la app con lector de pantalla, y sin un
// test vuelven a aparecer en silencio. Falla con impacto «serious» o
// «critical» de WCAG 2.1 A/AA.
//
// Lo que axe no cubre se revisa aparte (docs/TESTING.md, «Accesibilidad»):
// - el contraste de color: con los degradados de la app axe lo deja como
//   «incompleto», no como fallo;
// - el uso con teclado (llegar a todo con Tab, foco visible).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { baseConPlan, entrar } from './ayudas';

const NORMAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const IMPACTOS_QUE_FALLAN = new Set(['serious', 'critical']);

const PANTALLAS = [
  '/dashboard',
  '/omega-coach',
  '/manual-operativo',
  '/journal/nuevo',
  '/historial',
  '/estadisticas',
  '/social',
  '/agoras',
  '/perfil',
  '/buzon',
  '/conexiones',
  '/logros',
];

/** Fallos graves de axe en la página actual, en texto legible para el reporte. */
async function fallosGraves(page: Page): Promise<string[]> {
  const resultado = await new AxeBuilder({ page }).withTags(NORMAS_WCAG).analyze();
  return resultado.violations
    .filter((fallo) => IMPACTOS_QUE_FALLAN.has(fallo.impact ?? ''))
    .flatMap((fallo) => fallo.nodes.map((nodo) => `${fallo.id}: ${nodo.target.join(' ')} (${fallo.help})`));
}

test('el login no tiene fallos graves de accesibilidad', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByPlaceholder('nombre@dominio.com')).toBeVisible();
  expect(await fallosGraves(page)).toEqual([]);
});

for (const ruta of PANTALLAS) {
  test(`${ruta} no tiene fallos graves de accesibilidad`, async ({ page }) => {
    await entrar(page, baseConPlan());
    await page.goto(ruta);
    // Esperar a que la pantalla termine de cargar: con skeletons visibles axe
    // revisaría el esqueleto y no la pantalla real.
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('[class*="skeleton"]')).toHaveCount(0);
    expect(await fallosGraves(page)).toEqual([]);
  });
}
