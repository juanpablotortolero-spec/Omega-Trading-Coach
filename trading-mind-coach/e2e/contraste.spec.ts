// Contraste de los colores de texto de la paleta (accesibilidad, PR 2 de 3).
// Por qué: axe no mide el contraste en la app (con degradados lo deja como
// «incompleto»), y el rojo de pérdidas daba 2,3:1 sobre las tarjetas. Este
// test lee del navegador los valores reales de las variables de `:root` y
// exige WCAG AA (4,5:1) contra los dos fondos de la app.
// Los colores de acento (--trade-bearish, --accent-sapphire…) siguen para
// fondos, bordes y gráficos; para texto se usan sus variantes `-text`.
import { expect, test } from '@playwright/test';
import { contrastRatio, MIN_TEXT_CONTRAST_AA } from '../src/lib/contrast';

const FONDOS = ['--bg-app', '--bg-surface'];

const COLORES_DE_TEXTO = [
  '--text-primary',
  '--text-muted',
  '--accent-gold',
  '--trade-bullish-text',
  '--trade-bearish-text',
  '--accent-sapphire-text',
  '--accent-bronze-text',
  '--accent-terracota-text',
];

test('los colores de texto de la paleta cumplen WCAG AA sobre los fondos', async ({ page }) => {
  await page.goto('/');
  const variables = await page.evaluate((nombres) => {
    const estilos = getComputedStyle(document.documentElement);
    return Object.fromEntries(nombres.map((nombre) => [nombre, estilos.getPropertyValue(nombre).trim()]));
  }, [...FONDOS, ...COLORES_DE_TEXTO]);

  const insuficientes: string[] = [];
  for (const texto of COLORES_DE_TEXTO) {
    for (const fondo of FONDOS) {
      if (!variables[texto]) {
        insuficientes.push(`${texto} no está definida`);
        break;
      }
      const ratio = contrastRatio(variables[texto], variables[fondo]);
      if (ratio < MIN_TEXT_CONTRAST_AA) insuficientes.push(`${texto} sobre ${fondo}: ${ratio.toFixed(2)}:1`);
    }
  }
  expect(insuficientes).toEqual([]);
});
