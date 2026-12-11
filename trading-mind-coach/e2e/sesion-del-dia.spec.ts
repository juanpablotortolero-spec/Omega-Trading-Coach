// Recorrido 2: la sesión del día, del check-in pre-sesión a sellar la ejecución.
import { expect, test } from '@playwright/test';
import { baseConPlan, entrar, escriturasDe } from './ayudas';

// PNG de 1×1: la captura de la operación es obligatoria para sellar.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('check-in, briefing, análisis y una operación sellada', async ({ page }) => {
  const db = baseConPlan();
  await entrar(page, db);

  await test.step('sin check-in, el journal de hoy está bloqueado', async () => {
    await page.goto('/journal/nuevo');
    await expect(page.getByText('Antes de operar, tu check-in de hoy')).toBeVisible();
    await page.goto('/dashboard');
  });

  await test.step('check-in pre-sesión en 4 pasos', async () => {
    await page.getByText('NUEVA SESIÓN').click();
    for (let paso = 0; paso < 3; paso++) {
      await page.locator('.check-in-option-card').first().click();
      await page.getByRole('button', { name: 'Siguiente →' }).click();
    }
    await page.getByRole('button', { name: 'Continuar al Briefing →' }).click();
    expect(escriturasDe(db, 'pre_session_responses')).toHaveLength(1);
  });

  await test.step('aceptar el briefing', async () => {
    await expect(page.getByText('BRIEFING PRE-SESIÓN — OMEGA')).toBeVisible();
    await page.getByRole('button', { name: /He leído el briefing/ }).click();
    await expect(page.locator('.pre-session-panel')).toHaveCount(0);
    expect(db.tabla('omega_briefings')[0].acknowledged_at).toBeTruthy();
  });

  await test.step('Fase 1: estado emocional, directriz y sellar el análisis', async () => {
    await page.goto('/journal/nuevo');
    await page.getByRole('button', { name: 'Confianza' }).click();
    await page.getByPlaceholder('¿Cuál era el plan antes de operar?').fill('Solo NY AM, un trade A+');
    await page.getByRole('button', { name: 'Sellar Análisis' }).click();
    await expect(page.getByText(/Fase 1 sellada/)).toBeVisible();
  });

  await test.step('Fase 2: una operación long en NQ con su captura', async () => {
    await page.getByRole('button', { name: 'Sí', exact: true }).click();
    await page.getByRole('button', { name: '+ Agregar operación' }).click();
    await page.getByPlaceholder('NQ, ES, EURUSD…').fill('NQ');
    await page.getByRole('button', { name: 'LONG', exact: true }).click();
    await page.getByRole('button', { name: 'A+', exact: true }).click();
    await page.getByRole('button', { name: 'NY AM Session' }).click();
    await page.getByRole('button', { name: 'TP', exact: true }).click();
    await page.locator('label', { hasText: 'P&L' }).locator('input').fill('250');
    await page
      .locator('input[type=file]')
      .last()
      .setInputFiles({ name: 'trade.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByText('1/10 · Obligatorio para sellar')).toBeVisible();
    await page.getByRole('button', { name: 'Sellar Ejecución' }).click();
    await expect(page.getByText(/Fase 2 sellada/)).toBeVisible();
  });

  await test.step('lo guardado: el journal del día y la operación', async () => {
    const journal = db.tabla('journal_entries');
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ emotional_state: 'Confianza', directriz: 'Solo NY AM, un trade A+' });
    const guardado = escriturasDe(db, 'save_journal_operations').at(-1)?.cuerpo as {
      p_operations: Record<string, unknown>[];
    };
    expect(guardado.p_operations).toHaveLength(1);
    expect(guardado.p_operations[0]).toMatchObject({
      symbol: 'NQ',
      direction: 'long',
      pnl: 250,
      quality: 'A+',
      session: 'ny_am',
      outcome: 'TP',
    });
  });
});
