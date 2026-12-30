// Perfil: nombre visible, presencia (última conexión) y búsqueda de perfiles.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { supabase } from '../supabaseClient';

/** Actualiza el "heartbeat" de presencia del usuario actual. Se llama periódicamente mientras la app está abierta. */
export async function touchPresence(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', userId);

  if (error) throw error;
}

/** Nombre visible y pico histórico de Virtus guardado (para subirlo si hace falta: raiseVirtusPeak). */
export async function getMyProfile(userId: string): Promise<{ displayName: string | null; virtusPeak: number }> {
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, peak_virtus_total')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return { displayName: data?.display_name ?? null, virtusPeak: data?.peak_virtus_total ?? 0 };
}

export async function updateDisplayName(userId: string, displayName: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: displayName.trim() || null })
    .eq('id', userId);

  if (error) throw error;
}

export type ProfileMatch = { id: string; email: string; label: string };

/**
 * Busca un perfil por correo EXACTO con la RPC `find_profile_by_email`
 * (supabase/sql/2026-12-08-seguridad-esquema.sql). Antes se leía `profiles`
 * con `ilike`, lo que obligaba a que cualquiera pudiera leer los correos de
 * todos los usuarios y además aceptaba comodines como `%@gmail.com`.
 */
export async function searchProfileByEmail(email: string): Promise<ProfileMatch | null> {
  const { data, error } = await supabase.rpc('find_profile_by_email', { p_email: email.trim() });

  if (error) throw error;
  const rows = (data ?? []) as { id: string; email: string; display_name: string | null }[];
  const match = rows[0];
  if (!match) return null;
  return { id: match.id, email: match.email, label: match.display_name || match.email };
}

export async function getProfileLabel(userId: string): Promise<string> {
  const { data, error } = await supabase.from('profiles').select('email, display_name').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data?.display_name || data?.email || 'Alguien';
}
