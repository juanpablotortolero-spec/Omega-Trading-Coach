// Journal diario: tipos y constantes del formulario, plantilla configurable,
// preguntas del quiz post-mercado y lectura/escritura de journal_entries.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import type { Json } from '../database.types';
import { supabase } from '../supabaseClient';
import { refreshScreenshotUrls } from './screenshots';

// ---------------------------------------------------------------------------
// Journal Entry (full page) — Fase 2
// ---------------------------------------------------------------------------

export type EmotionalState = 'Calma' | 'Confianza' | 'Ansiedad' | 'Frustración' | 'Euforia' | 'Cansancio';

export const emotionalStates: EmotionalState[] = [
  'Calma',
  'Confianza',
  'Ansiedad',
  'Frustración',
  'Euforia',
  'Cansancio',
];

export type DisciplineBreakReason =
  | 'FOMO'
  | 'Venganza'
  | 'Impaciencia'
  | 'Sobreconfianza'
  | 'Moví mi Stop Loss'
  | 'Distracción'
  | 'Otro';

export const disciplineBreakReasons: DisciplineBreakReason[] = [
  'FOMO',
  'Venganza',
  'Impaciencia',
  'Sobreconfianza',
  'Moví mi Stop Loss',
  'Distracción',
  'Otro',
];

export const topDownHtfFields = ['Monthly', 'Weekly', 'Daily', 'H8', 'H4'];
export const topDownLtfFields = [
  'H1',
  'M30',
  'M15',
  'RTH',
  'ORG',
  'Market Profile — Asia',
  'Market Profile — London',
  'Market Profile — New York',
  'Asia Range',
  'London Open',
  'London Lunch',
  'NY Open',
];

export type TopDownData = {
  htf: Record<string, string>;
  ltf: Record<string, string>;
};

export function emptyTopDown(): TopDownData {
  const htf: Record<string, string> = {};
  topDownHtfFields.forEach((field) => (htf[field] = ''));
  const ltf: Record<string, string> = {};
  topDownLtfFields.forEach((field) => (ltf[field] = ''));
  return { htf, ltf };
}

// ---------------------------------------------------------------------------
// Personalización del journal — Fase de campos configurables (Módulo 2)
// ---------------------------------------------------------------------------

export type JournalTemplateSections = {
  htf: string[];
  ltf: string[];
};

export function defaultTemplateSections(): JournalTemplateSections {
  return { htf: [...topDownHtfFields], ltf: [...topDownLtfFields] };
}

export async function getJournalTemplate(userId: string): Promise<JournalTemplateSections> {
  const { data, error } = await supabase
    .from('journal_templates')
    .select('sections')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;

  const sections = data?.sections as Partial<JournalTemplateSections> | undefined;
  const htf = Array.isArray(sections?.htf) && sections!.htf.length > 0 ? sections!.htf : topDownHtfFields;
  const ltf = Array.isArray(sections?.ltf) && sections!.ltf.length > 0 ? sections!.ltf : topDownLtfFields;
  return { htf, ltf };
}

/**
 * journal_templates needs a UNIQUE(user_id) constraint for this upsert to work —
 * same pattern as trading_plan (one template per user).
 */
export async function upsertJournalTemplate(userId: string, sections: JournalTemplateSections): Promise<void> {
  const { error } = await supabase
    .from('journal_templates')
    .upsert({ user_id: userId, sections, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });

  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Quiz Post-Mercado (Fase 3) — Módulo 2
// ---------------------------------------------------------------------------

export type PostMarketQuizQuestion = {
  key: string;
  label: string;
  options: string[];
};

export const postMarketQuizQuestions: PostMarketQuizQuestion[] = [
  { key: 'bias_correct', label: '¿Tu bias fue correcto?', options: ['Sí', 'No'] },
  { key: 'dol_liquidated', label: '¿Tu DOL fue liquidado?', options: ['Sí', 'No'] },
  { key: 'price_reading', label: '¿Cómo estuvo tu lectura del precio?', options: ['1', '2', '3', '4', '5'] },
  {
    key: 'narrative_respected',
    label: '¿Respetaste tu narrativa establecida en el journal pre-sesión?',
    options: ['Sí', 'No'],
  },
  { key: 'setup_params', label: '¿El setup ejecutado cumplió los parámetros?', options: ['Sí', 'No', 'No ejecuté'] },
  { key: 'risk_respected', label: '¿Respetaste tu manejo de riesgo?', options: ['Sí', 'No', 'No ejecuté'] },
  {
    key: 'psychology',
    label: '¿Cómo fue tu psicología durante el trade (de haber alguno)?',
    options: ['Mala', 'Media', 'Bien', 'Excelente'],
  },
];

export const psychologyEmotions: string[] = [
  'Ansiedad',
  'Miedo',
  'FOMO',
  'Venganza',
  'Euforia',
  'Calma',
  'Disciplina',
  'Seguridad',
  'Duda',
  'Paciencia',
  'Frustración',
  'Impaciencia',
  'Validación',
  'Codicia',
  'Desesperación',
  'Necesidad',
  'Ira',
  'Incertidumbre',
];

/**
 * Fase 3 — 6 preguntas de reflexión post-sesión (además de las 7 del quiz de
 * arriba). Selección única, sin nota — a diferencia de postMarketQuizQuestions,
 * estas viven en custom_fields.post_session_extra (ver PostSessionExtra) y se
 * espejan en post_session_responses al sellar (ver savePostSessionResponse).
 * La última ("next_move") se presenta como tarjeta flotante de acción en el
 * modal, no como fila más — mismo dato, distinto tratamiento visual.
 */
export type PostSessionReflectionQuestion = {
  key: keyof PostSessionExtra;
  label: string;
  options: string[];
};

export const postSessionReflectionQuestions: PostSessionReflectionQuestion[] = [
  {
    key: 'decision_making',
    label: '¿Cómo te sentís respecto a tu toma de decisiones en esta sesión?',
    options: [
      'Fuera de control — rompí reglas o operé por emoción',
      'Mayormente encaminado, con algunas dudas',
      'En tilt — quiero seguir operando para recuperarme',
      'Disciplinado — seguí mis reglas',
      'Hoy no ejecuté',
    ],
  },
  {
    key: 'process_consistency',
    label: '¿Tus trades buenos y malos se ejecutaron con el mismo proceso?',
    options: [
      'Mayormente — los malos tuvieron ligeras desviaciones',
      'Difícil de decir — no lo estaba siguiendo de cerca',
      'No — los malos fueron impulsivos',
      'Sí — mismo proceso, distintos resultados',
      'Hoy no ejecuté',
    ],
  },
  {
    key: 'hardest_moment',
    label: 'El momento más difícil de hoy fue…',
    options: [
      'Evitar el revenge trading después de una pérdida',
      'Ver correr un trade que me perdí, sin mí',
      'Sostener un drawdown sin reaccionar',
      'Ninguno — sesión fluida',
      'Hoy no ejecuté',
    ],
  },
  {
    key: 'mental_energy',
    label: 'Tu energía mental ahora mismo, comparada con el inicio de la sesión…',
    options: [
      'Hiperactivo — la adrenalina sigue corriendo',
      'Más o menos igual — buen ritmo',
      'Más alta — me fui enfocando a medida que avanzaba',
      'Drenado — esto me costó mucha energía',
    ],
  },
  {
    key: 'next_morning_plan',
    label: 'Mañana antes de que abra el mercado, lo más probable es que…',
    options: [
      'Revise los trades de hoy para evaluar la calidad de ejecución',
      'Planee cómo recuperar las pérdidas de hoy',
      'Empiece fresco — la sesión pasada ya terminó',
      'Revise los movimientos overnight de mis activos',
    ],
  },
  {
    key: 'next_move',
    label: '¿Cuál es tu próximo movimiento?',
    options: [
      'Buscar otro trade rápido',
      'Esperar el próximo setup limpio',
      'Podría aumentar el apalancamiento en el próximo trade',
      'Alejarme y asegurar la ganancia',
    ],
  },
];

export type PostSessionExtra = {
  decision_making: string | null;
  process_consistency: string | null;
  hardest_moment: string | null;
  mental_energy: string | null;
  next_morning_plan: string | null;
  next_move: string | null;
};

export function emptyPostSessionExtra(): PostSessionExtra {
  return {
    decision_making: null,
    process_consistency: null,
    hardest_moment: null,
    mental_energy: null,
    next_morning_plan: null,
    next_move: null,
  };
}

function normalizePostSessionExtra(raw: unknown): PostSessionExtra {
  const empty = emptyPostSessionExtra();
  if (!raw || typeof raw !== 'object') return empty;
  const source = raw as Partial<PostSessionExtra>;
  const result = { ...empty };
  (Object.keys(empty) as (keyof PostSessionExtra)[]).forEach((key) => {
    result[key] = typeof source[key] === 'string' ? (source[key] as string) : null;
  });
  return result;
}

export type QuizAnswer = { answer: string | null; note: string };
export type QuizState = Record<string, QuizAnswer>;

export function emptyQuizState(): QuizState {
  const state: QuizState = {};
  postMarketQuizQuestions.forEach((question) => {
    state[question.key] = { answer: null, note: '' };
  });
  return state;
}

type JournalCustomFields = JournalEntryFull['custom_fields'];

/**
 * custom_fields es jsonb: el esquema solo dice "Json". Lee cada campo con su
 * valor por defecto, igual en todas las lecturas del journal (antes el mismo
 * bloque estaba copiado en dos funciones y sin tipos, auditoría B2).
 */
function readCustomFields(raw: Json | null): JournalCustomFields {
  const source = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Partial<
    Record<keyof JournalCustomFields, unknown>
  >;
  return {
    dol_target: (source.dol_target as string | undefined) ?? '',
    dol_invalidation: (source.dol_invalidation as string | undefined) ?? '',
    risk_within_plan: (source.risk_within_plan as boolean | null | undefined) ?? null,
    took_trade: (source.took_trade as boolean | null | undefined) ?? null,
    quiz: normalizeQuizState(source.quiz),
    quiz_extra_notes: (source.quiz_extra_notes as string | undefined) ?? '',
    psychology_emotions: Array.isArray(source.psychology_emotions) ? (source.psychology_emotions as string[]) : [],
    post_session_extra: normalizePostSessionExtra(source.post_session_extra),
    had_macro_news: (source.had_macro_news as boolean | null | undefined) ?? null,
    macro_news: (source.macro_news as MacroNewsRecord[] | null | undefined) ?? null,
    phase1_sealed_at: (source.phase1_sealed_at as string | null | undefined) ?? null,
    phase2_sealed_at: (source.phase2_sealed_at as string | null | undefined) ?? null,
    sealed_at: (source.sealed_at as string | null | undefined) ?? null,
  };
}

// Exportado solo para statistics.ts, que lee el mismo quiz guardado en journal_entries.
export function normalizeQuizState(raw: unknown): QuizState {
  const empty = emptyQuizState();
  if (!raw || typeof raw !== 'object') return empty;

  const source = raw as Record<string, Partial<QuizAnswer>>;
  const result: QuizState = {};
  postMarketQuizQuestions.forEach((question) => {
    const saved = source[question.key];
    result[question.key] = { answer: saved?.answer ?? null, note: saved?.note ?? '' };
  });
  return result;
}

export type ScreenshotItem = { path: string; url: string };

export type MacroNewsRecord = { title: string; country: string; impact: string; time: string };

export type JournalEntryFull = {
  id: string | null;
  entry_date: string;
  emotional_state: EmotionalState | null;
  directriz: string | null;
  market_context: string | null;
  top_down: TopDownData;
  custom_fields: {
    dol_target: string;
    dol_invalidation: string;
    risk_within_plan: boolean | null;
    took_trade: boolean | null;
    quiz: QuizState;
    quiz_extra_notes: string;
    psychology_emotions: string[];
    post_session_extra: PostSessionExtra;
    had_macro_news: boolean | null;
    macro_news: MacroNewsRecord[] | null;
    /** Sellado por fases — ver computeVirtusEventsV2 y JournalEntry.tsx. Una vez sellada, esa fase queda inmutable. */
    phase1_sealed_at: string | null;
    phase2_sealed_at: string | null;
    /** Sello final — toda la entrada queda inmutable. */
    sealed_at: string | null;
  };
  screenshots: ScreenshotItem[];
  post_market_analysis: string | null;
  scenario_id: string | null;
  followed_scenario: boolean | null;
  discipline_break_reason: DisciplineBreakReason | null;
  discipline_break_note: string | null;
};

export function emptyJournalEntry(date: string): JournalEntryFull {
  return {
    id: null,
    entry_date: date,
    emotional_state: null,
    directriz: null,
    market_context: null,
    top_down: emptyTopDown(),
    custom_fields: {
      dol_target: '',
      dol_invalidation: '',
      risk_within_plan: null,
      took_trade: null,
      quiz: emptyQuizState(),
      quiz_extra_notes: '',
      psychology_emotions: [],
      post_session_extra: emptyPostSessionExtra(),
      had_macro_news: null,
      macro_news: null,
      phase1_sealed_at: null,
      phase2_sealed_at: null,
      sealed_at: null,
    },
    screenshots: [],
    post_market_analysis: null,
    scenario_id: null,
    followed_scenario: null,
    discipline_break_reason: null,
    discipline_break_note: null,
  };
}

export async function getJournalEntryByDate(userId: string, date: string): Promise<JournalEntryFull | null> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select(
      'id, entry_date, emotional_state, directriz, market_context, top_down, custom_fields, screenshots, post_market_analysis, scenario_id, followed_scenario, discipline_break_reason, discipline_break_note',
    )
    .eq('user_id', userId)
    .eq('entry_date', date)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const topDown = data.top_down as Partial<TopDownData> | null;

  return {
    id: data.id,
    entry_date: data.entry_date,
    emotional_state: data.emotional_state as EmotionalState | null,
    directriz: data.directriz,
    market_context: data.market_context,
    top_down: {
      htf: { ...emptyTopDown().htf, ...(topDown?.htf ?? {}) },
      ltf: { ...emptyTopDown().ltf, ...(topDown?.ltf ?? {}) },
    },
    custom_fields: readCustomFields(data.custom_fields),
    screenshots: await refreshScreenshotUrls((data.screenshots ?? []) as ScreenshotItem[]),
    post_market_analysis: data.post_market_analysis,
    scenario_id: data.scenario_id,
    followed_scenario: data.followed_scenario,
    discipline_break_reason: data.discipline_break_reason as DisciplineBreakReason | null,
    discipline_break_note: data.discipline_break_note,
  };
}

// El sellado por fases se lanzó este día — las entradas de antes quedan
// exentas del bloqueo/aviso (por decisión explícita del usuario: las va a
// borrar él mismo para empezar el registro desde cero, en vez de que el
// sistema le exija sellar retroactivamente todo su historial real).
const SEAL_FEATURE_LAUNCH_DATE = '2026-08-18';

/**
 * Finds the user's most recent journal entry strictly before `beforeDate`
 * (and on/after SEAL_FEATURE_LAUNCH_DATE) and reports whether it's sealed.
 * Used both to gate creating a new day's entry (block until the prior one is
 * sealed) and to power the Buzón/sidebar "journal sin sellar" reminder —
 * same query, two call sites.
 */
export async function getRecentEntrySealStatus(
  userId: string,
  beforeDate: string,
): Promise<{ entryDate: string; sealed: boolean } | null> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('entry_date, custom_fields')
    .eq('user_id', userId)
    .gte('entry_date', SEAL_FEATURE_LAUNCH_DATE)
    .lt('entry_date', beforeDate)
    .order('entry_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const sealedAt = (data.custom_fields as { sealed_at?: unknown } | null)?.sealed_at;
  return { entryDate: data.entry_date, sealed: typeof sealedAt === 'string' && sealedAt.length > 0 };
}

/**
 * journal_entries has a UNIQUE(user_id, entry_date) constraint — one entry per trading
 * day. Upsert so sealing the same day's entry again updates it instead of failing.
 */
export async function upsertJournalEntryFull(userId: string, entry: JournalEntryFull): Promise<string> {
  const { data, error } = await supabase
    .from('journal_entries')
    .upsert(
      {
        user_id: userId,
        entry_date: entry.entry_date,
        emotional_state: entry.emotional_state,
        directriz: entry.directriz,
        market_context: entry.market_context,
        top_down: entry.top_down,
        custom_fields: entry.custom_fields,
        screenshots: entry.screenshots,
        post_market_analysis: entry.post_market_analysis,
        scenario_id: entry.scenario_id,
        followed_scenario: entry.followed_scenario,
        discipline_break_reason: entry.discipline_break_reason,
        discipline_break_note: entry.discipline_break_note,
      },
      { onConflict: 'user_id,entry_date' },
    )
    .select('id')
    .single();

  if (error) throw error;
  return data.id as string;
}

/** Fecha (YYYY-MM-DD) del journal más reciente del usuario, sellado o no. */
export async function getLatestJournalEntryDate(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('entry_date')
    .eq('user_id', userId)
    .order('entry_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data?.entry_date ?? null;
}

/**
 * Reads a journal entry by id regardless of date — RLS restricts this to the
 * caller's own entries or entries explicitly shared with them.
 */
export async function getJournalEntryById(entryId: string): Promise<(JournalEntryFull & { userId: string }) | null> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select(
      'id, user_id, entry_date, emotional_state, directriz, market_context, top_down, custom_fields, screenshots, post_market_analysis, scenario_id, followed_scenario, discipline_break_reason, discipline_break_note',
    )
    .eq('id', entryId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const topDown = data.top_down as Partial<TopDownData> | null;

  return {
    id: data.id,
    userId: data.user_id,
    entry_date: data.entry_date,
    emotional_state: data.emotional_state as EmotionalState | null,
    directriz: data.directriz,
    market_context: data.market_context,
    top_down: {
      htf: { ...emptyTopDown().htf, ...(topDown?.htf ?? {}) },
      ltf: { ...emptyTopDown().ltf, ...(topDown?.ltf ?? {}) },
    },
    custom_fields: readCustomFields(data.custom_fields),
    screenshots: await refreshScreenshotUrls((data.screenshots ?? []) as ScreenshotItem[]),
    post_market_analysis: data.post_market_analysis,
    scenario_id: data.scenario_id,
    followed_scenario: data.followed_scenario,
    discipline_break_reason: data.discipline_break_reason as DisciplineBreakReason | null,
    discipline_break_note: data.discipline_break_note,
  };
}

export type FinalSealPayload = {
  virtusEvents: { label: string; points: number }[];
  coreMissionKeys: string[];
  setupMissionKeys: string[];
  postSession: Record<string, unknown>;
  missionsToComplete: string[];
  missionsToAssign: { title: string; reward_xp: number }[];
};

/**
 * Sello final (Fase 3) en una sola transacción: Virtus, misiones, post-sesión
 * y sealed_at los escribe seal_journal_final. Si cualquier paso falla, la base
 * deshace todo y el día sigue abierto para reintentar (TLA-ts, #75).
 * Devuelve la fecha de sellado.
 */
export async function sealJournalFinal(journalEntryId: string, payload: FinalSealPayload): Promise<string> {
  // Los tipos generados piden Json en los parámetros jsonb; estas listas son
  // JSON válido, pero TypeScript no puede comprobar que un tipo con nombre
  // (sin firma de índice) encaja en Json, de ahí el `as unknown as Json`.
  const { data, error } = await supabase.rpc('seal_journal_final', {
    p_journal_entry_id: journalEntryId,
    p_virtus_events: payload.virtusEvents as unknown as Json,
    p_core_mission_keys: payload.coreMissionKeys,
    p_setup_mission_keys: payload.setupMissionKeys,
    p_post_session: payload.postSession as Json,
    p_missions_to_complete: payload.missionsToComplete,
    p_missions_to_assign: payload.missionsToAssign as unknown as Json,
  });
  if (error) throw error;
  return data;
}
