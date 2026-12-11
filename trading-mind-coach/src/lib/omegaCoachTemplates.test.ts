// Tests de las plantillas del Omega Coach: auditoría del día, Briefing
// pre-sesión y veredictos semanal y mensual. Todo sale de tablas fijas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicAudit,
  buildDeterministicBriefing,
  buildMonthlyVerdict,
  buildWeeklyVerdict,
  CHECK_COPY,
  GAME_STATE_FEEDBACK,
  STRENGTH_SUSTAIN_FIX,
} from './omegaCoachTemplates.ts';
import type { DailyDisciplineScore, DisciplineScoreResult } from './disciplineScore.ts';
import type { PreSessionResponse, TradingPlan } from './api.ts';

const dayWithLeaks: DisciplineScoreResult = {
  score: 40,
  positives: ['Completaste tu journal pre-sesión'],
  positiveIds: ['pre_session_journal'],
  negatives: [
    'Marcaste operaciones que incumplieron tu plan',
    'No respetaste tu manejo de riesgo',
    'Ejecutaste fuera de tu ventana de sesión',
  ],
  negativeIds: ['no_plan_break', 'risk_respected', 'session_window'],
};

test('buildDeterministicAudit: banda por puntaje y debilidades con su texto fijo', () => {
  const audit = buildDeterministicAudit(dayWithLeaks);
  assert.equal(audit.game_state, 'B'); // 40 está entre 36 y 74
  assert.equal(audit.daily_feedback, GAME_STATE_FEEDBACK.B);
  assert.equal(audit.weaknesses.length, 3);
  assert.deepEqual(audit.weaknesses[0], {
    behavior: 'Marcaste operaciones que incumplieron tu plan',
    hypothesis: CHECK_COPY.no_plan_break.weaknessHypothesis,
    fix: CHECK_COPY.no_plan_break.weaknessFix,
  });
  assert.deepEqual(audit.strengths, [
    { behavior: 'Completaste tu journal pre-sesión', hypothesis: '', fix: STRENGTH_SUSTAIN_FIX },
  ]);
});

test('buildDeterministicAudit: solo 2 misiones, de las 2 primeras reglas rotas', () => {
  const audit = buildDeterministicAudit(dayWithLeaks);
  assert.deepEqual(audit.daily_missions, [
    { id: 1, task: CHECK_COPY.no_plan_break.missionTask, xpReward: CHECK_COPY.no_plan_break.missionXp },
    { id: 2, task: CHECK_COPY.risk_respected.missionTask, xpReward: CHECK_COPY.risk_respected.missionXp },
  ]);
  assert.deepEqual(audit.manual_audit, {
    issue_detected: 'Marcaste operaciones que incumplieron tu plan',
    suggested_rule: CHECK_COPY.no_plan_break.weaknessFix,
  });
});

test('buildDeterministicAudit: día limpio sin misiones y sin puntaje cae en B', () => {
  const clean = buildDeterministicAudit({ score: 100, positives: [], positiveIds: [], negatives: [], negativeIds: [] });
  assert.equal(clean.game_state, 'A');
  assert.deepEqual(clean.daily_missions, []);
  assert.equal(clean.manual_audit.issue_detected, '');
  const noScore = buildDeterministicAudit({
    score: null,
    positives: [],
    positiveIds: [],
    negatives: [],
    negativeIds: [],
  });
  assert.equal(noScore.game_state, 'B');
  assert.equal(buildDeterministicAudit({ ...dayWithLeaks, score: 20 }).game_state, 'C');
});

const yesterdayWithLeak: DailyDisciplineScore = {
  date: '2026-12-10',
  score: 50,
  positives: [],
  positiveIds: [],
  negatives: ['No respetaste tu manejo de riesgo'],
  negativeIds: ['risk_respected'],
};
const checkIn = { feeling: 'Tranquilo', mindset: 'Paciente' } as PreSessionResponse;

test('buildDeterministicBriefing: diagnóstico, arrastre de ayer y regla de oro', () => {
  const briefing = buildDeterministicBriefing({
    checkIn,
    yesterday: yesterdayWithLeak,
    todayHighImpactEvents: null,
    plan: null,
  });
  assert.deepEqual(briefing.split('\n'), [
    'DIAGNÓSTICO: llegás "Tranquilo", con mentalidad "Paciente".',
    'CORRELACIÓN: ayer (2026-12-10) fallaste en "No respetaste tu manejo de riesgo" — el patrón sigue abierto hasta que lo corrijas.',
    `REGLA DE ORO: ${CHECK_COPY.risk_respected.weaknessFix}`,
  ]);
});

test('buildDeterministicBriefing: sin check-in ni sesión anterior usa los textos por defecto', () => {
  const [diagnosis, correlation, rule] = buildDeterministicBriefing({
    checkIn: null,
    yesterday: null,
    todayHighImpactEvents: null,
    plan: null,
  }).split('\n');
  assert.equal(diagnosis, 'DIAGNÓSTICO: todavía no registraste tu check-in de hoy.');
  assert.equal(correlation, 'CORRELACIÓN: todavía no hay una sesión anterior registrada para comparar.');
  assert.match(rule, /^REGLA DE ORO: Ejecutá exactamente el setup/);
});

test('buildDeterministicBriefing: ayer sin fallas avisa del exceso de confianza', () => {
  const briefing = buildDeterministicBriefing({
    checkIn,
    yesterday: { ...yesterdayWithLeak, negatives: [], negativeIds: [] },
    todayHighImpactEvents: null,
    plan: null,
  });
  assert.match(briefing, /sostuviste tu disciplina/);
});

test('buildDeterministicBriefing: con noticia de alto impacto agrega el plan macro, solo si existe', () => {
  const cpi = [
    { title: 'CPI m/m', country: 'USD', date: '2026-12-11T08:30:00-05:00', impact: 'High', forecast: '', previous: '' },
  ];
  const plan = { macro_event_plan: '  No opero 15 min antes ni después  ' } as TradingPlan;
  const withPlan = buildDeterministicBriefing({ checkIn, yesterday: null, todayHighImpactEvents: cpi, plan });
  assert.ok(withPlan.endsWith(' Hoy hay CPI m/m — tu plan dice: "No opero 15 min antes ni después".'));
  const noPlan = buildDeterministicBriefing({ checkIn, yesterday: null, todayHighImpactEvents: cpi, plan: null });
  assert.ok(!noPlan.includes('Hoy hay'));
});

test('buildWeeklyVerdict: positiva, negativa o pareja según días verdes y rojos', () => {
  assert.match(buildWeeklyVerdict(3, 1), /^Semana neta positiva: 3 día\(s\) ganador\(es\) contra 1/);
  assert.match(buildWeeklyVerdict(1, 3), /^Semana neta negativa: 3 día\(s\) en pérdida contra 1/);
  assert.match(buildWeeklyVerdict(2, 2), /^Semana pareja/);
});

test('buildMonthlyVerdict: P&L con 2 decimales y banda de Ataraxia', () => {
  // Una pérdida se escribe «negativo de $300.00», no «negativo de $-300.00».
  assert.equal(
    buildMonthlyVerdict(10, 6, 4, 1250.5, 80),
    'Mes cerrado con 10 operación(es) registrada(s), 6 ganadora(s) y 4 perdedora(s), P&L neto positivo de $1250.50, con una Ataraxia promedio sólida (80%).',
  );
  assert.match(
    buildMonthlyVerdict(4, 1, 3, -300, 50),
    /P&L neto negativo de \$300\.00, con una Ataraxia promedio intermedia \(50%\)/,
  );
  assert.match(buildMonthlyVerdict(4, 1, 3, 0, 20), /positivo de \$0\.00.*zona de Miedo\/Indisciplina \(20%\)/);
  assert.match(buildMonthlyVerdict(0, 0, 0, 0, null), /sin datos suficientes de Ataraxia/);
  // Bordes de banda: 75 es sólida y 36 intermedia (mismos cortes que gameStateFromScore).
  assert.match(buildMonthlyVerdict(1, 1, 0, 1, 75), /sólida/);
  assert.match(buildMonthlyVerdict(1, 1, 0, 1, 36), /intermedia/);
});
