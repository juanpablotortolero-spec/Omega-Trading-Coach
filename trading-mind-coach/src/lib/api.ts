import { getWeekBounds, localIsoDate, statsRangeStart, summarizeOperationsByDate, type StatsRange } from './calendar';
import { getMedalProgress, MEDAL_TIER_XP, type MedalTierName } from './medals';
import { CHECK_COPY } from './missionCatalog';
import type { CheckId } from './disciplineScore';
import { buildOperationPayloads } from './operationRules';
import { fetchAllPages } from './pagination';
import { medalUnlockKey, pendingMedalCandidates, unknownIds } from './socialRules';
import {
  SIGNED_URL_TTL_SECONDS,
  checkAgoraFile,
  checkScreenshotFile,
  screenshotContentType,
  storageObjectName,
} from './storageRules';
import { computeDangerPct } from './risk';
import {
  countTradingDaysByAccount,
  recentDeltaPct,
  summarizeFundingStatuses,
  type FundingAccountsSummary,
} from './fundingRules';
import { eitherColumnEquals, pairInEitherDirection } from './postgrestFilters';
import type { Database, Json } from './database.types';
import { supabase } from './supabaseClient';
import { currentStage, parseVirtusTotal, rankPenaltyMultiplier } from './virtus';import { getTradingPlan } from './api/tradingPlan';
import { OPERATOR_PSYCH_MISSION_KEYS, SETUP_MISSION_KEY_PREFIX, coreDailyMissionDefinitions, getCoreMissionCompletionCounts, getWeeklyMissionCompletionCounts, weeklyMissionDefinitions } from './api/missions';


export type NewMedalUnlock = {
  missionKey: string;
  label: string;
  tierName: MedalTierName;
  tierIndex: number;
  points: number;
};

/** Medallas ya otorgadas del usuario, como claves `medalUnlockKey`. */
async function getUnlockedMedalKeys(userId: string): Promise<Set<string>> {
  const rows = await fetchAllPages<{ mission_key: string; tier_index: number }>((from, to) =>
    supabase
      .from('medal_unlocks')
      .select('mission_key, tier_index')
      .eq('user_id', userId)
      .order('id')
      .range(from, to),
  );
  return new Set(rows.map((row) => medalUnlockKey(row.mission_key, row.tier_index)));
}

/**
 * Intenta otorgar la medalla — el unique (user_id, mission_key, tier_index) +
 * ignoreDuplicates la hace idempotente: si ya se había otorgado antes, el
 * insert no vuelve a aplicarse y `data` vuelve vacío. Devuelve true SOLO
 * cuando la fila se insertó recién en esta llamada (o sea, cuando de verdad
 * es una medalla nueva, no una que ya tenía).
 */
async function awardMedalUnlockIfNew(
  userId: string,
  missionKey: string,
  tierIndex: number,
  tierName: MedalTierName,
  points: number,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('medal_unlocks')
    .upsert(
      { user_id: userId, mission_key: missionKey, tier_index: tierIndex, tier_name: tierName, points },
      { onConflict: 'user_id,mission_key,tier_index', ignoreDuplicates: true },
    )
    .select('id');

  // La tabla ya existe en producción: si faltara, mejor un error visible que
  // mostrar 0 medallas sin aviso (auditoría B5).
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Recorre TODAS las medallas del Museo (misiones diarias, semanales, de
 * setup y psicológicas) y le otorga a cada una la medalla más alta ya
 * alcanzada según su conteo real — gracias a awardMedalUnlockIfNew, llamar
 * esto de nuevo con medallas ya otorgadas no las vuelve a disparar.
 * Devuelve solo las que se otorgaron RECIÉN en esta llamada, para poder
 * mostrar la notificación de desbloqueo.
 */
export async function checkForNewMedalUnlocks(userId: string): Promise<NewMedalUnlock[]> {
  const [dailyCounts, weeklyCounts, plan] = await Promise.all([
    getCoreMissionCompletionCounts(userId),
    getWeeklyMissionCompletionCounts(userId),
    getTradingPlan(userId),
  ]);

  const candidates: { key: string; label: string; count: number }[] = [
    ...coreDailyMissionDefinitions.map((mission) => ({
      key: mission.key,
      label: mission.label,
      count: dailyCounts[mission.key] ?? 0,
    })),
    ...weeklyMissionDefinitions.map((mission) => ({
      key: mission.key,
      label: mission.label,
      count: weeklyCounts[mission.key] ?? 0,
    })),
    ...(plan?.setups ?? [])
      .filter((setup) => setup.name.trim())
      .map((setup) => ({
        key: `${SETUP_MISSION_KEY_PREFIX}${setup.id}`,
        label: setup.name,
        count: dailyCounts[`${SETUP_MISSION_KEY_PREFIX}${setup.id}`] ?? 0,
      })),
    {
      key: OPERATOR_PSYCH_MISSION_KEYS.ANALYSIS_CORRECT,
      label: 'Análisis cumplidos',
      count: dailyCounts[OPERATOR_PSYCH_MISSION_KEYS.ANALYSIS_CORRECT] ?? 0,
    },
    {
      key: OPERATOR_PSYCH_MISSION_KEYS.RISK_MANAGEMENT_MISSION,
      label: 'Manejo de riesgo',
      count: dailyCounts[OPERATOR_PSYCH_MISSION_KEYS.RISK_MANAGEMENT_MISSION] ?? 0,
    },
    {
      key: OPERATOR_PSYCH_MISSION_KEYS.RESPECT_ANALYSIS,
      label: 'Respeto a mi análisis',
      count: dailyCounts[OPERATOR_PSYCH_MISSION_KEYS.RESPECT_ANALYSIS] ?? 0,
    },
    {
      key: OPERATOR_PSYCH_MISSION_KEYS.NO_NEGATIVE_EMOTIONS,
      label: 'No tuve emociones negativas',
      count: dailyCounts[OPERATOR_PSYCH_MISSION_KEYS.NO_NEGATIVE_EMOTIONS] ?? 0,
    },
    {
      key: OPERATOR_PSYCH_MISSION_KEYS.DISCIPLINE_85,
      label: 'Disciplina (Ataraxia 85-100%)',
      count: dailyCounts[OPERATOR_PSYCH_MISSION_KEYS.DISCIPLINE_85] ?? 0,
    },
  ];

  // Solo se escriben las medallas que todavía no están otorgadas: antes había
  // un upsert por cada medalla posible en cada sello (auditoría R4). Cada
  // escritura sigue siendo individual para que el control de la base
  // (guard_medal_unlocks) rechace solo la medalla con problema, no todas.
  const reached = candidates
    .map((candidate) => ({ ...candidate, progress: getMedalProgress(candidate.count) }))
    .filter((candidate) => candidate.progress.tierIndex >= 0 && candidate.progress.tierName)
    .map((candidate) => ({ ...candidate, tierIndex: candidate.progress.tierIndex }));
  if (reached.length === 0) return [];
  const pending = pendingMedalCandidates(reached, await getUnlockedMedalKeys(userId));

  const results = await Promise.all(
    pending.map(async (candidate): Promise<NewMedalUnlock | null> => {
      const progress = candidate.progress;
      if (progress.tierIndex < 0 || !progress.tierName) return null;
      const points = MEDAL_TIER_XP[progress.tierName];
      const wasNew = await awardMedalUnlockIfNew(userId, candidate.key, progress.tierIndex, progress.tierName, points);
      if (!wasNew) return null;
      return { missionKey: candidate.key, label: candidate.label, tierName: progress.tierName, tierIndex: progress.tierIndex, points };
    }),
  );

  return results.filter((result): result is NewMedalUnlock => result !== null);
}

export * from './api/screenshots';
export * from './api/journal';
export * from './api/operations';
export * from './api/tradingPlan';
export * from './api/profile';
export * from './api/social';
export * from './api/agoras';
export * from './api/funding';
export * from './api/session';
export * from './api/omegaCoach';
export * from './api/statistics';
export * from './api/virtus';
export * from './api/dashboard';
export * from './api/missions';
