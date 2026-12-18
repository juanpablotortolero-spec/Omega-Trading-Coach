// Uso con teclado (accesibilidad, PR 3 de 3).
// Por qué: quien no usa mouse (lesión, lector de pantalla, o simplemente
// atajos) navega con Tab. Si el foco no se ve, no sabe dónde está; si un modal
// no recibe el foco ni lo devuelve, queda perdido detrás del modal.
import { expect, test, type Page } from '@playwright/test';
import { baseConPlan, entrar } from './ayudas';

const TABS_A_RECORRER = 60;

/** Describe el elemento con foco y si tiene un indicador de foco visible. */
async function focoActual(page: Page) {
  return page.evaluate(async () => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    // Las transiciones (0.3s) animan el estilo de foco: medir cuando terminan.
    await Promise.all(el.getAnimations().map((animacion) => animacion.finished));
    const estilo = getComputedStyle(el);
    const conContorno = estilo.outlineStyle !== 'none' && parseFloat(estilo.outlineWidth) > 0;
    // Una sombra toda transparente (rgba(…, 0)) no se ve.
    const sombras = estilo.boxShadow === 'none' ? [] : estilo.boxShadow.split(/,(?![^(]*\))/);
    const conSombra = sombras.some((sombra) => !/rgba\([^)]*,\s*0\)/.test(sombra));
    const nombre = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40);
    return {
      descripcion: `${el.tagName.toLowerCase()}.${el.className} «${nombre}»`,
      visible: conContorno || conSombra,
    };
  });
}

// Pantallas con formularios: ahí estaban las reglas `outline: none`.
const PANTALLAS_CON_TAB = ['/dashboard', '/manual-operativo', '/estadisticas', '/conexiones'];

for (const ruta of PANTALLAS_CON_TAB) {
  test(`el foco se ve en cada elemento al recorrer ${ruta} con Tab`, async ({ page }) => {
    await entrar(page, baseConPlan());
    await page.goto(ruta);
    await expect(page.locator('main')).toBeVisible();

    const sinFocoVisible: string[] = [];
    for (let i = 0; i < TABS_A_RECORRER; i++) {
      await page.keyboard.press('Tab');
      const foco = await focoActual(page);
      if (foco && !foco.visible) sinFocoVisible.push(foco.descripcion);
    }
    expect(sinFocoVisible).toEqual([]);
  });
}

test('un modal recibe el foco, lo mantiene adentro y lo devuelve al cerrar con Escape', async ({ page }) => {
  await entrar(page, baseConPlan());
  await page.goto('/social');
  const abrir = page.getByRole('button', { name: 'Cómo funciona Fraternidad' });
  await abrir.focus();
  await page.keyboard.press('Enter');

  const modal = page.getByRole('dialog', { name: 'Cómo funciona Fraternidad' });
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('aria-modal', 'true');

  // El foco entra al modal y Tab no lo deja salir (el modal tiene un solo
  // botón: Tab y Shift+Tab vuelven a él).
  const cerrar = modal.getByRole('button', { name: 'Cerrar' });
  await expect(cerrar).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cerrar).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(cerrar).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(abrir).toBeFocused();
});
