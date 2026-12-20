// Omega Coach: eventos de misiones para el recap y briefings guardados
// (omega_briefings).
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { localIsoDate } from '../calendar';
import { supabase } from '../supabaseClient';
import { shareInFlight } from '../shareInFlight';

// ---------------------------------------------------------------------------
// Recap Semanal — Omega Coach
// ---------------------------------------------------------------------------

export type MissionCompletionEvent = { points: number; detail: string | null };

/** Misiones deterministas completadas en el rango (ver reconcileDeterministicMissions) — de ahí sale "misiones completadas + XP ganada" del recap semanal/mensual. */
export async function getMissionCompletionEventsInRange(
  userId: string,
  start: string,
  end: string,
): Promise<MissionCompletionEvent[]> {
  const dayAfterEnd = localIsoDate(new Date(new Date(`${end}T00:00:00`).getTime() + 24 * 60 * 60 * 1000));
  const { data, error } = await supabase
    .from('virtus_events')
    .select('points, detail')
    .eq('user_id', userId)
    .eq('label', 'MISSION_COMPLETED')
    .gte('created_at', `${start}T00:00:00`)
    .lt('created_at', `${dayAfterEnd}T00:00:00`);

  if (error) throw error;
  return (data ?? []) as MissionCompletionEvent[];
}

// --- Omega Coach: briefings persistidos (omega_briefings) ---

async function fetchTodayBriefingAckStatus(
  userId: string,
  date: string,
): Promise<{ exists: boolean; acknowledged: boolean }> {
  const { data, error } = await supabase
    .from('omega_briefings')
    .select('acknowledged_at')
    .eq('user_id', userId)
    .eq('briefing_date', date)
    .maybeSingle();

  if (error) throw error;
  if (!data) return { exists: false, acknowledged: false };
  return { exists: true, acknowledged: data.acknowledged_at !== null };
}

// El layout, el Dashboard y las notificaciones lo piden a la vez: una sola consulta en vuelo (ver shareInFlight).
export const getTodayBriefingAckStatus = shareInFlight(fetchTodayBriefingAckStatus);

/** "Contrato de lectura" — el propio trader marca que leyó el briefing de hoy. Sin XP asociado, RLS lo permite. */
export async function acknowledgeBriefing(userId: string, date: string): Promise<void> {
  const { error } = await supabase
    .from('omega_briefings')
    .update({ acknowledged_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('briefing_date', date);

  if (error) throw error;
  // Un pedido del estado hecho después de esto no debe recibir una lectura de antes (ver shareInFlight).
  getTodayBriefingAckStatus.forget();
}

/** Fechas (YYYY-MM-DD) con briefing guardado dentro del rango — para pintar el punto dorado del calendario histórico. */
export async function getBriefingDatesInRange(userId: string, start: string, end: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('omega_briefings')
    .select('briefing_date')
    .eq('user_id', userId)
    .gte('briefing_date', start)
    .lte('briefing_date', end);

  if (error) throw error;
  return (data ?? []).map((row) => row.briefing_date as string);
}

export async function getBriefingByDate(userId: string, date: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('omega_briefings')
    .select('content')
    .eq('user_id', userId)
    .eq('briefing_date', date)
    .maybeSingle();

  if (error) throw error;
  return data?.content ?? null;
}

/** Guarda el briefing determinista del día — reemplaza al upsert que antes hacía la Edge Function omega-coach. */
export async function saveBriefing(userId: string, date: string, content: string): Promise<void> {
  const { error } = await supabase
    .from('omega_briefings')
    .upsert({ user_id: userId, briefing_date: date, content }, { onConflict: 'user_id,briefing_date' });
  if (error) throw error;
  // Cambia `exists` del estado del briefing: que nadie reciba una lectura de antes (ver shareInFlight).
  getTodayBriefingAckStatus.forget();
}
