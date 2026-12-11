// Recorrido 1: entrar a la app.
import { expect, test } from '@playwright/test';
import { ANA, baseConPlan, entrar } from './ayudas';
import { SupabaseFalso } from './supabaseFalso';

test('con Manual Operativo, el login lleva al Inicio', async ({ page }) => {
  await entrar(page, baseConPlan());
  await expect(page.getByText('Hola, Ana')).toBeVisible();
  await expect(page.getByText('NUEVA SESIÓN')).toBeVisible();
});

test('sin Manual Operativo, el login lleva a la Bienvenida', async ({ page }) => {
  await entrar(page, new SupabaseFalso(ANA));
  await expect(page.getByText('Bienvenido a Omega')).toBeVisible();
  await expect(page.getByText('NUEVA SESIÓN')).toHaveCount(0);
});

test('con la contraseña equivocada se queda en el login y muestra el error', async ({ page }) => {
  await entrar(page, baseConPlan(), 'equivocada');
  await expect(page.getByText('Invalid login credentials')).toBeVisible();
  await expect(page.getByPlaceholder('nombre@dominio.com')).toBeVisible();
});

test('cerrar sesión vuelve al login', async ({ page }) => {
  await entrar(page, baseConPlan());
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByPlaceholder('nombre@dominio.com')).toBeVisible();
});
