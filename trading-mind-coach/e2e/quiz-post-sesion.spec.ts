// Recorrido 3: quiz post-sesión y sellar el registro del día.
import { expect, test } from '@playwright/test';
import { ANA, baseConPlan, entrar, escriturasDe } from './ayudas';

const PREGUNTAS_QUIZ = [
  'bias_correct',
  'dol_liquidated',
  'price_reading',
  'narrative_respected',
  'setup_params',
  'risk_respected',
  'psychology',
];

/** Un día con las fases 1 y 2 ya selladas y una operación ganadora. */
function diaConEjecucionSellada() {
  const db = baseConPlan();
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const journalId = '22222222-2222-4222-8222-222222222222';
  db.tabla('journal_entries').push({
    id: journalId,
    user_id: ANA.id,
    entry_date: hoy,
    emotional_state: 'Confianza',
    directriz: 'Solo NY AM, un trade A+',
    top_down: { htf: {}, ltf: {} },
    screenshots: [],
    custom_fields: {
      took_trade: true,
      quiz: Object.fromEntries(PREGUNTAS_QUIZ.map((clave) => [clave, { answer: null, note: '' }])),
      psychology_emotions: [],
      quiz_extra_notes: '',
      post_session_extra: {},
      phase1_sealed_at: `${hoy}T14:00:00Z`,
      phase2_sealed_at: `${hoy}T16:00:00Z`,
      sealed_at: null,
    },
  });
  db.tabla('operations').push({
    id: '33333333-3333-4333-8333-333333333333',
    journal_entry_id: journalId,
    user_id: ANA.id,
    entry_date: hoy,
    symbol: 'NQ',
    direction: 'long',
    quality: 'A+',
    session: 'ny_am',
    outcome: 'TP',
    pnl: 250,
    broke_plan: false,
    screenshots: [`${ANA.id}/${hoy}/ops/x/trade.png`],
  });
  // El sello final es una sola RPC (seal_journal_final): en la base real
  // escribe Virtus, misiones, la post-sesión y sealed_at en una transacción.
  // Aquí solo marca el día como sellado, como haría la base.
  db.rpcs.seal_journal_final = (args, base) => {
    const { p_journal_entry_id } = args as { p_journal_entry_id: string };
    const journal = base.tabla('journal_entries').find((fila) => fila.id === p_journal_entry_id) as {
      custom_fields: Record<string, unknown>;
    };
    const selladoEn = new Date().toISOString();
    journal.custom_fields = { ...journal.custom_fields, sealed_at: selladoEn };
    return selladoEn;
  };
  return db;
}

test('completar el quiz, escribir el análisis y sellar el día', async ({ page }) => {
  const db = diaConEjecucionSellada();
  await entrar(page, db);
  await page.goto('/journal/nuevo');
  await expect(page.getByText('Obligatorio completarlo para poder sellar el registro.')).toBeVisible();

  await test.step('responder las 16 pantallas del quiz', async () => {
    const quiz = page.locator('.post-session-quiz-backdrop');
    await page.getByRole('button', { name: /Quiz Post-Sesión/ }).click();
    const siguiente = quiz.getByRole('button', { name: 'Siguiente' });
    // Cada pregunta obligatoria deja «Siguiente» desactivado hasta elegir una
    // opción; se elige la primera (en el quiz técnico es «Sí»).
    while (await siguiente.isVisible()) {
      if (await siguiente.isDisabled()) await quiz.locator('.pill-btn').first().click();
      await siguiente.click();
    }
    await expect(quiz.getByText('Listo — así queda tu auditoría de hoy.')).toBeVisible();
    await quiz.getByRole('button', { name: 'Cerrar Quiz' }).click();
    await expect(page.getByText('Obligatorio completarlo para poder sellar el registro.')).toHaveCount(0);
  });

  await test.step('escribir el análisis y sellar el registro', async () => {
    await page
      .getByPlaceholder('Describe lo que hizo el mercado después de que terminaste de operar…')
      .fill('El precio llegó al DOL y revirtió en la tarde.');
    await page.getByRole('button', { name: 'SELLAR REGISTRO' }).click();
    await expect(page.getByRole('button', { name: /Ver Quiz Post-Sesión/ })).toBeVisible();
  });

  await test.step('lo guardado: día sellado, respuestas del quiz y puntos Virtus', async () => {
    const journal = db.tabla('journal_entries')[0] as {
      custom_fields: Record<string, unknown>;
      post_market_analysis: string;
    };
    expect(journal.custom_fields.sealed_at).toBeTruthy();
    expect(journal.post_market_analysis).toBe('El precio llegó al DOL y revirtió en la tarde.');
    const respuestas = journal.custom_fields.quiz as Record<string, { answer: unknown }>;
    expect(PREGUNTAS_QUIZ.every((clave) => respuestas[clave].answer !== null)).toBe(true);
    // Una sola llamada de sellado, que lleva la post-sesión y los puntos Virtus.
    const sellos = escriturasDe(db, 'seal_journal_final');
    expect(sellos).toHaveLength(1);
    const sello = sellos[0].cuerpo as {
      p_post_session: Record<string, unknown>;
      p_virtus_events: { label: string }[];
    };
    expect(sello.p_post_session).toMatchObject({ bias_correct: true });
    expect(sello.p_virtus_events.map((evento) => evento.label)).toContain('MISSION_QUIZ_COMPLETED');
  });
});
