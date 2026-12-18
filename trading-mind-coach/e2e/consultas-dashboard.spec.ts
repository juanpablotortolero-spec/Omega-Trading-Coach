// Cuántas veces pide la app cada dato al abrir el Dashboard. Una consulta
// repetida al mismo tiempo es carga gratis para Supabase (la prueba de carga
// de carga/apertura.js las cuenta todas). Ver docs/TESTING.md, «Prueba de carga».
import { expect, test } from '@playwright/test';
import { baseConPlan, entrar } from './ayudas';

test('al abrir el Dashboard no se repiten consultas simultáneas del Manual Operativo ni del briefing', async ({
  page,
}) => {
  const db = baseConPlan();
  await entrar(page, db);
  // Salir de la app antes de empezar a contar: si no, entran en la cuenta los
  // pedidos que la página anterior (la del login) todavía tiene en curso.
  await page.goto('about:blank');
  const pedidos: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname === 'supabase.test' && url.pathname.startsWith('/rest/v1/')) {
      pedidos.push(url.pathname.slice('/rest/v1/'.length));
    }
  });
  await page.goto('/dashboard');
  await expect(page.locator('main')).toBeVisible();
  // Esperar a que terminen las cargas en paralelo del Dashboard.
  await page.waitForLoadState('networkidle');
  const veces = (tabla: string) => pedidos.filter((p) => p === tabla).length;
  // Dos, y no una, a propósito: la puerta de AppAutenticada necesita saber si
  // hay plan antes de montar el resto, y el Dashboard lo vuelve a pedir después.
  // Las medallas y el Dashboard lo piden a la vez: esos dos se juntan en uno.
  expect(veces('trading_plan')).toBe(2);
  expect(veces('omega_briefings')).toBe(1);
});
