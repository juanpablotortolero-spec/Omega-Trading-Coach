import type { QuizState } from './api';

/**
 * Datos de cada día para el puntaje de disciplina (Ataraxia), sacados de columnas sueltas.
 *
 * Por qué: el puntaje usa cuatro respuestas del quiz, pero antes se bajaba
 * `custom_fields` entero de TODOS los journals (notas, noticias, reflexiones).
 * Con 18 meses de historial eran 853 kB cada vez que se abría el Dashboard.
 * Ahora Postgres extrae solo esas respuestas del jsonb.
 */
export const DISCIPLINE_INPUT_COLUMNS =
  'entry_date, directriz, ' +
  'bias_correct:custom_fields->quiz->bias_correct->>answer, ' +
  'narrative_respected:custom_fields->quiz->narrative_respected->>answer, ' +
  'setup_params:custom_fields->quiz->setup_params->>answer, ' +
  'risk_respected:custom_fields->quiz->risk_respected->>answer, ' +
  'psychology_emotions:custom_fields->psychology_emotions';

// Las preguntas que lee computeDisciplineScore. Si el puntaje usa otra, hay que
// agregarla aquí y en DISCIPLINE_INPUT_COLUMNS.
const SCORED_QUESTIONS = ['bias_correct', 'narrative_respected', 'setup_params', 'risk_respected'] as const;

export type DisciplineInputRow = {
  entry_date: string;
  directriz: string | null;
  psychology_emotions: unknown;
} & Record<(typeof SCORED_QUESTIONS)[number], string | null>;

export type DisciplineDailyInput = {
  directriz: string | null;
  /** Solo las preguntas que puntúan, y sin nota: no sirve para mostrar el quiz completo. */
  quiz: QuizState;
  psychologyEmotions: string[];
};

export function disciplineInputsByDate(rows: readonly DisciplineInputRow[]): Record<string, DisciplineDailyInput> {
  return Object.fromEntries(
    rows.map((row) => [
      row.entry_date,
      {
        directriz: row.directriz,
        quiz: Object.fromEntries(SCORED_QUESTIONS.map((key) => [key, { answer: row[key] ?? null, note: '' }])),
        psychologyEmotions: Array.isArray(row.psychology_emotions) ? (row.psychology_emotions as string[]) : [],
      },
    ]),
  );
}
