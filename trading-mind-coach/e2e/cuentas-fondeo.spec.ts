// Recorrido 4: crear una cuenta de fondeo, mover su saldo y ver el riesgo.
// Es dinero del usuario: si el % de drawdown se calcula o se guarda mal, el
// trader cree que tiene colchón cuando la prop ya está por quemarle la cuenta.
import { expect, test } from '@playwright/test';
import { ANA, baseConPlan, entrar, escriturasDe } from './ayudas';

test('crear una cuenta EVAL de 50K, perder hasta el 80 % del colchón y que se guarde', async ({ page }) => {
  const db = baseConPlan();
  await entrar(page, db);
  await page.goto('/conexiones');
  await expect(page.getByText('Aún no registras cuentas de fondeo')).toBeVisible();

  await test.step('un MLL por encima del saldo inicial no se guarda', async () => {
    await page.getByRole('button', { name: '+ Añadir Nueva Cuenta' }).click();
    await page.getByLabel('Nombre de la cuenta').fill('LUCID 50K');
    await page.getByRole('button', { name: 'EVAL', exact: true }).click();
    await page.getByRole('button', { name: 'TRAILING', exact: true }).click();
    await page.getByLabel('Balance inicial').fill('50000');
    await page.getByLabel('Meta a alcanzar (Profit Target)').fill('53000');
    await page.getByLabel('Límite de pérdida (MLL)').fill('51000');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(
      page.getByText('El límite de pérdida (MLL) tiene que ser menor que el balance inicial.'),
    ).toBeVisible();
    expect(escriturasDe(db, 'funding_accounts')).toHaveLength(0);
  });

  await test.step('con el MLL en 48.000 se crea, con el saldo en 50.000 y 0 % de drawdown', async () => {
    await page.getByLabel('Límite de pérdida (MLL)').fill('48000');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByRole('heading', { name: 'LUCID 50K' })).toBeVisible();
    await expect(page.getByText('Drawdown 0%')).toBeVisible();
    await expect(page.getByText('$50.000', { exact: true })).toBeVisible();
    expect(escriturasDe(db, 'funding_accounts')).toHaveLength(1);
    expect(db.tabla('funding_accounts')[0]).toMatchObject({
      user_id: ANA.id,
      account_name: 'LUCID 50K',
      account_type: 'EVAL',
      drawdown_type: 'TRAILING',
      starting_balance: 50000,
      current_balance: 50000,
      profit_target: 53000,
      drawdown_limit: 48000,
    });
  });

  await test.step('un día perdedor deja el saldo en 48.400: 80 % del colchón, en riesgo', async () => {
    // Colchón = 50.000 − 48.000 = 2.000. Perder 1.600 (por ejemplo un long de
    // 4 NQ que cae 20 pts, o un short de 4 NQ que sube 20 pts) consume el 80 %.
    await page.getByRole('button', { name: 'Actualizar Balance' }).click();
    await page.getByLabel('Nuevo balance').fill('48400');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Drawdown 80%')).toBeVisible();
    await expect(page.getByText('Drawdown 80%')).toHaveClass(/danger/);
    expect(db.tabla('funding_accounts')[0].current_balance).toBe(48400);
  });

  await test.step('al volver a entrar, el saldo y el riesgo siguen ahí (se leen de la base)', async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'LUCID 50K' })).toBeVisible();
    await expect(page.getByText('$48.400', { exact: true })).toBeVisible();
    await expect(page.getByText('Drawdown 80%')).toHaveClass(/danger/);
  });
});
