// Flujo de sesión: check-in pre-sesión y quiz post-sesión.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { supabase } from '../supabaseClient';
import type { PostSessionExtra, QuizState } from './journal';

// ---------------------------------------------------------------------------
// Check-in pre-sesión ("Nueva Sesión") — Fase 2
// ---------------------------------------------------------------------------

export type PreSessionResponseInput = {
  feeling: string;
  mindset: string;
  why_trading: string;
  sleep_hours: number | null;
  caffeine_mg: number | null;
  exercised: boolean | null;
  intentions: string[];
  life_stressors: string | null;
};

export type PreSessionResponse = PreSessionResponseInput & { created_at: string };

/** pre_session_responses no tiene columna de fecha propia — "hoy" se filtra por rango de created_at en hora local. */
export async function getTodayPreSessionResponse(userId: string, todayIso: string): Promise<PreSessionResponse | null> {
  const startOfDay = new Date(`${todayIso}T00:00:00`);
  const endOfDay = new Date(`${todayIso}T23:59:59.999`);

  const { data, error } = await supabase
    .from('pre_session_responses')
    .select('feeling, mindset, why_trading, sleep_hours, caffeine_mg, exercised, intentions, life_stressors, created_at')
    .eq('user_id', userId)
    .gte('created_at', startOfDay.toISOString())
    .lte('created_at', endOfDay.toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data as PreSessionResponse | null;
}

export async function savePreSessionResponse(userId: string, input: PreSessionResponseInput): Promise<void> {
  const { error } = await supabase.from('pre_session_responses').insert({ user_id: userId, ...input });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Quiz post-sesión ("Quiz Post-Sesión") — Fase 3
// ---------------------------------------------------------------------------

function quizAnswerToBoolean(answer: string | null | undefined): boolean | null {
  if (answer === 'Sí') return true;
  if (answer === 'No') return false;
  return null;
}

/**
 * custom_fields.quiz/psychology_emotions/quiz_extra_notes/post_session_extra
 * siguen siendo la fuente de verdad real (de ahí sale Ataraxia vía
 * computeDisciplineScore, sin cambios) — esto solo espeja esas mismas
 * respuestas, ya convertidas a los tipos reales de la tabla, en
 * post_session_responses al sellar. Una fila por journal: upsert por
 * (`user_id`, `journal_entry_id`) (índice único de 2026-12-09-sellado-atomico.sql), así un
 * reintento del sello final ya no crea otra fila ni vuelve a disparar la barra
 * de Ataraxia (que escucha solo INSERT).
 */
export async function savePostSessionResponse(
  userId: string,
  journalEntryId: string,
  quiz: QuizState,
  emotions: string[],
  extraNotes: string,
  reflection: PostSessionExtra,
  ataraxiaScore: number | null,
): Promise<void> {
  const { error } = await supabase.from('post_session_responses').upsert(
    {
      user_id: userId,
      journal_entry_id: journalEntryId,
      bias_correct: quizAnswerToBoolean(quiz.bias_correct?.answer),
      notes_bias: quiz.bias_correct?.note || null,
      dol_swept: quizAnswerToBoolean(quiz.dol_liquidated?.answer),
      notes_dol: quiz.dol_liquidated?.note || null,
      price_reading: quiz.price_reading?.answer ? Number(quiz.price_reading.answer) : null,
      notes_price: quiz.price_reading?.note || null,
      narrative_followed: quizAnswerToBoolean(quiz.narrative_respected?.answer),
      notes_narrative: quiz.narrative_respected?.note || null,
      setup_compliant: quiz.setup_params?.answer ?? null,
      notes_setup: quiz.setup_params?.note || null,
      risk_respected: quiz.risk_respected?.answer ?? null,
      notes_risk: quiz.risk_respected?.note || null,
      psychology_rating: quiz.psychology?.answer ?? null,
      notes_psychology: quiz.psychology?.note || null,
      predominant_emotions: emotions,
      additional_comments: extraNotes || null,
      ataraxia_score: ataraxiaScore,
      decision_making: reflection.decision_making,
      process_consistency: reflection.process_consistency,
      hardest_moment: reflection.hardest_moment,
      mental_energy: reflection.mental_energy,
      next_morning_plan: reflection.next_morning_plan,
      next_move: reflection.next_move,
    },
    { onConflict: 'user_id,journal_entry_id' },
  );
  if (error) throw error;
}
