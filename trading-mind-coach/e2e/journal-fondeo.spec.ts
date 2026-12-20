// Recorrido 5: cargar las operaciones del día en una cuenta de fondeo, sellar
// la ejecución y ver el mismo P&L en Estadísticas.
//
// Qué prueba cada capa (para no creer que esto cubre lo que no cubre):
// - Este E2E: lo que manda el navegador al sellar (cada operación con su P&L
//   y su cuenta) y que Estadísticas muestre esos números.
// - supabase/tests/rls/07-sellado-pnl.sql: lo que hace la base con eso en un
//   Postgres de verdad (aplicar el P&L a la cuenta una sola vez). El Supabase
//   falso de aquí solo guarda las operaciones; no recalcula saldos, para no
//   copiar la lógica de la base en el test.
import { expect, test, type Page } from '@playwright/test';
import { ANA, baseConPlan, entrar, escriturasDe } from './ayudas';
import type { Fila, SupabaseFalso } from './supabaseFalso';

const CUENTA = '44444444-4444-4444-8444-444444444444';
const JOURNAL = '55555555-5555-4555-8555-555555555555';

// PNG de 1×1: la captura de cada operación es obligatoria para sellar.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Hoy con la Fase 1 sellada y una cuenta de 50K activa. */
function diaConAnalisisSellado(): SupabaseFalso {
  const db = baseConPlan();
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  db.tabla('funding_accounts').push({
    id: CUENTA,
    user_id: ANA.id,
    account_name: 'APEX 50K',
    account_type: 'EVAL',
    account_number: null,
    status: 'active',
    drawdown_type: 'EOD',
    starting_balance: 50000,
    current_balance: 50000,
    profit_target: 53000,
    drawdown_limit: 48000,
    daily_loss_limit: null,
    created_at: '2026-12-01T00:00:00Z',
  });
  db.tabla('journal_entries').push({
    id: JOURNAL,
    user_id: ANA.id,
    entry_date: hoy,
    emotional_state: 'Calma',
    directriz: 'NQ y ES en NY AM, máximo 2 trades',
    top_down: { htf: {}, ltf: {} },
    screenshots: [],
    custom_fields: { phase1_sealed_at: `${hoy}T13:00:00Z` },
  });
  // Lo mínimo de save_journal_operations para que las otras pantallas vean las
  // operaciones guardadas: las guarda con la fecha del journal y sella la Fase 2.
  db.rpcs.save_journal_operations = (args, base) => {
    const journal = base.tabla('journal_entries').find((fila) => fila.id === args.p_journal_entry_id) as Fila;
    base.tablas.operations = (args.p_operations as Fila[]).map((op) => ({
      id: crypto.randomUUID(),
      journal_entry_id: journal.id,
      user_id: ANA.id,
      entry_date: journal.entry_date,
      ...op,
    }));
    const selladoEn = new Date().toISOString();
    if (args.p_seal_phase2) {
      journal.custom_fields = { ...(journal.custom_fields as Fila), phase2_sealed_at: selladoEn };
    }
    return args.p_seal_phase2 ? selladoEn : null;
  };
  return db;
}

async function cargarOperacion(
  page: Page,
  numero: number,
  op: { simbolo: string; lado: 'LONG' | 'SHORT'; resultado: 'TP' | 'SL'; pnl: string },
) {
  await page.getByRole('button', { name: '+ Agregar operación' }).click();
  const tarjeta = page.locator('.repeatable-card').filter({ hasText: `Operación ${numero}` });
  await tarjeta.getByPlaceholder('NQ, ES, EURUSD…').fill(op.simbolo);
  await tarjeta.getByRole('button', { name: op.lado, exact: true }).click();
  await tarjeta.getByRole('button', { name: 'A+', exact: true }).click();
  await tarjeta.getByRole('button', { name: 'NY AM Session' }).click();
  await tarjeta.getByRole('button', { name: op.resultado, exact: true }).click();
  await tarjeta.locator('label', { hasText: 'P&L' }).locator('input').fill(op.pnl);
  await tarjeta.getByRole('checkbox', { name: 'APEX 50K' }).check();
  await tarjeta.locator('input[type=file]').setInputFiles({ name: 'trade.png', mimeType: 'image/png', buffer: PNG });
  await expect(tarjeta.getByText('1/10 · Obligatorio para sellar')).toBeVisible();
}

test('un long que gana y un short que pierde en la cuenta de 50K: el P&L llega igual a todos lados', async ({
  page,
}) => {
  const db = diaConAnalisisSellado();
  await entrar(page, db);
  await page.goto('/journal/nuevo');
  await expect(page.getByText(/Fase 1 sellada/)).toBeVisible();

  await test.step('cargar las dos operaciones en la cuenta APEX 50K', async () => {
    await page.getByRole('button', { name: 'Sí', exact: true }).click();
    await page
      .getByRole('checkbox', { name: /APEX 50K/ })
      .first()
      .check();
    // Long NQ: compró y el precio subió hasta el TP → +250.
    await cargarOperacion(page, 1, { simbolo: 'NQ', lado: 'LONG', resultado: 'TP', pnl: '250' });
    // Short ES: vendió y el precio subió hasta el SL → −100.
    await cargarOperacion(page, 2, { simbolo: 'ES', lado: 'SHORT', resultado: 'SL', pnl: '-100' });
  });

  await test.step('sellar la ejecución manda cada P&L con su cuenta', async () => {
    await page.getByRole('button', { name: 'Sellar Ejecución' }).click();
    await expect(page.getByText(/Fase 2 sellada/)).toBeVisible();
    const sellado = escriturasDe(db, 'save_journal_operations').at(-1)?.cuerpo as {
      p_operations: Record<string, unknown>[];
      p_funding_account_ids: string[];
      p_seal_phase2: boolean;
    };
    expect(sellado.p_seal_phase2).toBe(true);
    expect(sellado.p_funding_account_ids).toEqual([CUENTA]);
    expect(sellado.p_operations).toEqual([
      expect.objectContaining({
        symbol: 'NQ',
        direction: 'long',
        outcome: 'TP',
        pnl: 250,
        funding_account_ids: [CUENTA],
      }),
      expect.objectContaining({
        symbol: 'ES',
        direction: 'short',
        outcome: 'SL',
        pnl: -100,
        funding_account_ids: [CUENTA],
      }),
    ]);
  });

  await test.step('Estadísticas muestra el mismo día: +150, profit factor 2.50 y 50 % de aciertos', async () => {
    await page.goto('/estadisticas');
    const metrica = (nombre: string) => page.locator('article.metric').filter({ hasText: nombre }).locator('strong');
    await expect(metrica('P&L Hoy')).toHaveText('+$150.00');
    await expect(metrica('P&L Semanal')).toHaveText('+$150.00');
    await expect(metrica('Profit Factor')).toHaveText('2.50');
    await expect(metrica('Winrate')).toHaveText('50%');
    await expect(metrica('Total de Trades')).toHaveText('2');
  });
});
