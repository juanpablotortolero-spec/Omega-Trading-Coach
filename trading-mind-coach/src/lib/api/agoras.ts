// Ágoras: grupos (miembros, roles, solicitudes de acceso), mensajes, archivos en
// Storage (bucket agora-files) y entradas compartidas al grupo.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { unknownIds } from '../socialRules';
import { checkAgoraFile, SIGNED_URL_TTL_SECONDS, storageObjectName } from '../storageRules';
import { supabase } from '../supabaseClient';

// ---------------------------------------------------------------------------
// Ágoras — grupos privados de trading (Módulo 5D)
// ---------------------------------------------------------------------------

export type Agora = { id: string; name: string; ownerId: string; memberCount: number };
export type AgoraMember = { userId: string; label: string; isOwner: boolean; isAdmin: boolean };

export async function createAgora(userId: string, name: string): Promise<string> {
  const { data, error } = await supabase
    .from('agoras')
    .insert({ name: name.trim(), owner_id: userId })
    .select('id')
    .single();

  if (error) throw error;

  const { error: memberError } = await supabase
    .from('agora_members')
    .insert({ agora_id: data.id, user_id: userId });

  if (memberError) throw memberError;
  return data.id;
}

export async function getMyAgoras(userId: string): Promise<Agora[]> {
  const { data: memberships, error } = await supabase
    .from('agora_members')
    .select('agora_id, agoras(id, name, owner_id, created_at)')
    .eq('user_id', userId);

  if (error) throw error;

  const rows = (memberships ?? []) as unknown as Array<{
    agora_id: string;
    agoras: { id: string; name: string; owner_id: string; created_at: string } | null;
  }>;
  const agoraList = rows
    .map((row) => row.agoras)
    .filter((a): a is { id: string; name: string; owner_id: string; created_at: string } => a !== null)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  if (agoraList.length === 0) return [];

  const ids = agoraList.map((a) => a.id);
  const { data: allMembers, error: membersError } = await supabase
    .from('agora_members')
    .select('agora_id')
    .in('agora_id', ids);

  if (membersError) throw membersError;

  const countByAgora = new Map<string, number>();
  (allMembers ?? []).forEach((m) => countByAgora.set(m.agora_id, (countByAgora.get(m.agora_id) ?? 0) + 1));

  return agoraList.map((a) => ({
    id: a.id,
    name: a.name,
    ownerId: a.owner_id,
    memberCount: countByAgora.get(a.id) ?? 1,
  }));
}

export async function getAgoraMembers(agoraId: string): Promise<AgoraMember[]> {
  const { data, error } = await supabase.from('agoras').select('owner_id').eq('id', agoraId).single();
  if (error) throw error;
  const ownerId = data.owner_id;

  const { data: members, error: membersError } = await supabase
    .from('agora_members')
    .select('user_id, role')
    .eq('agora_id', agoraId);
  if (membersError) throw membersError;

  const userIds = (members ?? []).map((m) => m.user_id);
  if (userIds.length === 0) return [];

  const roleByUser = new Map((members ?? []).map((m) => [m.user_id, m.role as string | null]));

  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, display_name')
    .in('id', userIds);
  if (profileError) throw profileError;

  return (profiles ?? []).map((profile) => ({
    userId: profile.id,
    label: profile.display_name || profile.email,
    isOwner: profile.id === ownerId,
    isAdmin: roleByUser.get(profile.id) === 'admin',
  }));
}

export async function setAgoraMemberRole(
  agoraId: string,
  userId: string,
  role: 'member' | 'admin',
): Promise<void> {
  const { error } = await supabase
    .from('agora_members')
    .update({ role })
    .eq('agora_id', agoraId)
    .eq('user_id', userId);

  if (error) throw error;
}

/**
 * Calls a SECURITY DEFINER function that checks shared-Ágora membership
 * server-side and returns only the derived Virtus stage — never raw points.
 * Mirrors getFriendVirtusStage's privacy pattern for Fraternidad.
 */
export async function getAgoraMemberVirtusStage(targetUserId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_agora_member_virtus_stage', { target_user: targetUserId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function addAgoraMember(agoraId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('agora_members')
    .upsert({ agora_id: agoraId, user_id: userId }, { onConflict: 'agora_id,user_id', ignoreDuplicates: true });

  if (error) throw error;
}

export async function removeAgoraMember(agoraId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('agora_members')
    .delete()
    .eq('agora_id', agoraId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function deleteAgora(agoraId: string): Promise<void> {
  const { error } = await supabase.from('agoras').delete().eq('id', agoraId);
  if (error) throw error;
}

export type AgoraSearchResult = { id: string; name: string; memberCount: number };

export async function searchAgoras(query: string): Promise<AgoraSearchResult[]> {
  const { data, error } = await supabase.rpc('search_agoras', { query: query.trim() });
  if (error) throw error;
  return ((data ?? []) as Array<{ id: string; name: string; member_count: number }>).map((row) => ({
    id: row.id,
    name: row.name,
    memberCount: row.member_count,
  }));
}

export type AgoraJoinRequestStatus = 'pending' | 'accepted' | 'rejected';

/** Estado de mis solicitudes a varias Ágoras, por id de Ágora, en una sola consulta (sin solicitud: no aparece). */
export async function getAgoraJoinRequestStatuses(
  agoraIds: string[],
  userId: string,
): Promise<Record<string, AgoraJoinRequestStatus>> {
  if (agoraIds.length === 0) return {};
  const { data, error } = await supabase
    .from('agora_join_requests')
    .select('agora_id, status')
    .eq('user_id', userId)
    .in('agora_id', agoraIds);

  if (error) throw error;
  return Object.fromEntries((data ?? []).map((row) => [row.agora_id, row.status as AgoraJoinRequestStatus]));
}

export async function requestAgoraAccess(agoraId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('agora_join_requests')
    .insert({ agora_id: agoraId, user_id: userId, status: 'pending' });

  if (error) throw error;
}

export async function getPendingAgoraRequestsCount(userId: string): Promise<number> {
  const { data: owned, error: ownedError } = await supabase.from('agoras').select('id').eq('owner_id', userId);
  if (ownedError) throw ownedError;

  const agoraIds = (owned ?? []).map((a) => a.id);
  if (agoraIds.length === 0) return 0;

  const { count, error } = await supabase
    .from('agora_join_requests')
    .select('id', { count: 'exact', head: true })
    .in('agora_id', agoraIds)
    .eq('status', 'pending');

  if (error) throw error;
  return count ?? 0;
}

export type PendingAgoraRequest = {
  id: string;
  agoraId: string;
  agoraName: string;
  fromUserId: string;
  label: string;
  createdAt: string;
};

export async function getPendingAgoraRequests(userId: string): Promise<PendingAgoraRequest[]> {
  const { data: owned, error: ownedError } = await supabase.from('agoras').select('id, name').eq('owner_id', userId);
  if (ownedError) throw ownedError;

  const agoraIds = (owned ?? []).map((a) => a.id);
  if (agoraIds.length === 0) return [];
  const agoraNameById = new Map((owned ?? []).map((a) => [a.id, a.name]));

  const { data, error } = await supabase
    .from('agora_join_requests')
    .select('id, agora_id, user_id, created_at')
    .in('agora_id', agoraIds)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) throw error;

  const rows = data ?? [];
  const fromIds = [...new Set(rows.map((row) => row.user_id))];
  if (fromIds.length === 0) return [];

  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, display_name')
    .in('id', fromIds);
  if (profileError) throw profileError;

  const labelById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name || profile.email]));

  return rows.map((row) => ({
    id: row.id,
    agoraId: row.agora_id,
    agoraName: agoraNameById.get(row.agora_id) ?? 'Ágora',
    fromUserId: row.user_id,
    label: labelById.get(row.user_id) ?? 'Alguien',
    createdAt: row.created_at,
  }));
}

export async function respondToAgoraRequest(requestId: string, accept: boolean): Promise<void> {
  if (accept) {
    const { data, error } = await supabase
      .from('agora_join_requests')
      .select('agora_id, user_id')
      .eq('id', requestId)
      .single();
    if (error) throw error;

    await addAgoraMember(data.agora_id, data.user_id);
  }

  const { error: updateError } = await supabase
    .from('agora_join_requests')
    .update({ status: accept ? 'accepted' : 'rejected', responded_at: new Date().toISOString() })
    .eq('id', requestId);

  if (updateError) throw updateError;
}

export async function shareJournalEntryToAgora(
  fromUser: string,
  journalEntryId: string,
  agoraId: string,
): Promise<number> {
  const { data: members, error } = await supabase
    .from('agora_members')
    .select('user_id')
    .eq('agora_id', agoraId);

  if (error) throw error;

  const recipients = (members ?? []).map((m) => m.user_id).filter((id) => id !== fromUser);
  if (recipients.length === 0) return 0;

  const rows = recipients.map((toUser) => ({
    from_user: fromUser,
    to_user: toUser,
    journal_entry_id: journalEntryId,
    agora_id: agoraId,
  }));

  const { error: insertError } = await supabase
    .from('journal_shares')
    .upsert(rows, { onConflict: 'journal_entry_id,to_user', ignoreDuplicates: true });
  if (insertError) throw insertError;
  return recipients.length;
}

// ---------------------------------------------------------------------------
// Ágoras — panel dedicado (miembros, mensajes, journals, archivos)
// ---------------------------------------------------------------------------

export async function getAgoraById(agoraId: string): Promise<Agora | null> {
  const { data, error } = await supabase
    .from('agoras')
    .select('id, name, owner_id')
    .eq('id', agoraId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { count, error: countError } = await supabase
    .from('agora_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('agora_id', agoraId);
  if (countError) throw countError;

  return { id: data.id, name: data.name, ownerId: data.owner_id, memberCount: count ?? 1 };
}

export type AgoraMessage = {
  id: string;
  authorId: string;
  authorLabel: string;
  message: string;
  createdAt: string;
};

/**
 * Mensajes de un Ágora. Con `since`, trae solo los creados desde esa fecha
 * (inclusive, para no perder dos con la misma hora; se deduplican con
 * `mergeMessages`). Con `knownLabels`, solo consulta los perfiles de autores
 * que todavía no tienen nombre. Así el refresco periódico baja pocas filas en
 * vez de todo el historial cada vez (auditoría R2).
 */
export async function getAgoraMessages(
  agoraId: string,
  options: { since?: string | null; knownLabels?: ReadonlyMap<string, string> } = {},
): Promise<AgoraMessage[]> {
  let query = supabase
    .from('agora_messages')
    .select('id, author_id, message, created_at')
    .eq('agora_id', agoraId);
  if (options.since) query = query.gte('created_at', options.since);
  const { data, error } = await query.order('created_at', { ascending: true });
  if (error) throw error;

  const rows = data ?? [];
  if (rows.length === 0) return [];

  const labelById = new Map(options.knownLabels ?? []);
  const missing = unknownIds(
    rows.map((row) => row.author_id),
    labelById,
  );
  if (missing.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, email, display_name')
      .in('id', missing);
    if (profileError) throw profileError;
    (profiles ?? []).forEach((profile) => labelById.set(profile.id, profile.display_name || profile.email));
  }

  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    authorLabel: labelById.get(row.author_id) ?? 'Alguien',
    message: row.message,
    createdAt: row.created_at,
  }));
}

export async function sendAgoraMessage(agoraId: string, authorId: string, message: string): Promise<void> {
  const { error } = await supabase
    .from('agora_messages')
    .insert({ agora_id: agoraId, author_id: authorId, message });
  if (error) throw error;
}

const AGORA_FILES_BUCKET = 'agora-files';

export type AgoraFile = {
  id: string;
  fileName: string;
  title: string | null;
  storagePath: string;
  url: string;
  uploaderId: string;
  uploaderLabel: string;
  sizeBytes: number | null;
  createdAt: string;
};

export async function getAgoraFiles(agoraId: string): Promise<AgoraFile[]> {
  const { data, error } = await supabase
    .from('agora_files')
    .select('id, uploader_id, file_name, title, storage_path, size_bytes, created_at')
    .eq('agora_id', agoraId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const rows = data ?? [];
  const uploaderIds = [...new Set(rows.map((row) => row.uploader_id))];
  const labelById = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, email, display_name')
      .in('id', uploaderIds);
    if (profileError) throw profileError;
    (profiles ?? []).forEach((profile) => labelById.set(profile.id, profile.display_name || profile.email));
  }

  // Un solo pedido firma todos los archivos (antes, uno por archivo; auditoría R4).
  const urlByPath = new Map<string, string>();
  if (rows.length > 0) {
    const { data: signed, error: signError } = await supabase.storage
      .from(AGORA_FILES_BUCKET)
      .createSignedUrls(
        rows.map((row) => row.storage_path),
        SIGNED_URL_TTL_SECONDS,
      );
    // Sin URL firmada el archivo se lista igual (con url vacía), como antes
    // cuando fallaba la firma individual.
    if (!signError) {
      (signed ?? []).forEach((item) => {
        if (item.path && item.signedUrl && !item.error) urlByPath.set(item.path, item.signedUrl);
      });
    }
  }

  return rows.map((row) => ({
    id: row.id,
    fileName: row.file_name,
    title: row.title,
    storagePath: row.storage_path,
    url: urlByPath.get(row.storage_path) ?? '',
    uploaderId: row.uploader_id,
    uploaderLabel: labelById.get(row.uploader_id) ?? 'Alguien',
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  }));
}

export async function uploadAgoraFile(
  agoraId: string,
  uploaderId: string,
  file: File,
  title?: string,
): Promise<void> {
  const check = checkAgoraFile(file);
  if (!check.ok) throw new Error(check.message);

  // Id aleatorio en la ruta; el nombre original queda solo en file_name.
  const path = `${agoraId}/${storageObjectName(file.name, crypto.randomUUID())}`;
  const { error: uploadError } = await supabase.storage.from(AGORA_FILES_BUCKET).upload(path, file);
  if (uploadError) throw uploadError;

  const { error } = await supabase.from('agora_files').insert({
    agora_id: agoraId,
    uploader_id: uploaderId,
    file_name: file.name,
    title: title?.trim() || null,
    storage_path: path,
    size_bytes: file.size,
  });
  if (error) {
    // Sin fila en la tabla nadie ve el archivo: se borra para no dejarlo
    // huérfano. Si el borrado también falla, se informa el error original.
    // remove() no da error si las políticas no dejan borrar: devuelve una
    // lista vacía. Por eso se revisan las dos cosas.
    const { data: removed, error: cleanupError } = await supabase.storage.from(AGORA_FILES_BUCKET).remove([path]);
    if (cleanupError || !removed?.length) console.error('No se pudo borrar el archivo huérfano', path, cleanupError);
    throw error;
  }
}

export async function removeAgoraFile(fileId: string, storagePath: string): Promise<void> {
  // Primero la fila (lo que la app muestra) y después el archivo: si falla el
  // segundo paso, el archivo queda sin enlace visible en vez de quedar un
  // registro que apunta a un archivo borrado.
  const { error } = await supabase.from('agora_files').delete().eq('id', fileId);
  if (error) throw error;

  const { data: removed, error: storageError } = await supabase.storage.from(AGORA_FILES_BUCKET).remove([storagePath]);
  if (storageError || !removed?.length) {
    console.error('No se pudo borrar el archivo de Storage', storagePath, storageError);
  }
}

/** Enlace firmado recién hecho para abrir un archivo de Ágora. */
export async function getAgoraFileUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(AGORA_FILES_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) throw new Error('No se pudo abrir el archivo. Recarga la página e intenta de nuevo.');
  return data.signedUrl;
}

export type AgoraSharedEntry = {
  id: string;
  journalEntryId: string;
  entryDate: string;
  fromUserId: string;
  fromLabel: string;
  createdAt: string;
};

export async function getAgoraSharedEntries(agoraId: string, limit = 100): Promise<AgoraSharedEntry[]> {
  const { data, error } = await supabase
    .from('journal_shares')
    .select('id, from_user, journal_entry_id, created_at, journal_entries(entry_date)')
    .eq('agora_id', agoraId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = (data ?? []) as unknown as Array<{
    id: string;
    from_user: string;
    journal_entry_id: string;
    created_at: string;
    journal_entries: { entry_date: string } | null;
  }>;

  const fromIds = [...new Set(rows.map((row) => row.from_user))];
  if (fromIds.length === 0) return [];

  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, display_name')
    .in('id', fromIds);
  if (profileError) throw profileError;

  const labelById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name || profile.email]));

  return rows.map((row) => ({
    id: row.id,
    journalEntryId: row.journal_entry_id,
    entryDate: row.journal_entries?.entry_date ?? '',
    fromUserId: row.from_user,
    fromLabel: labelById.get(row.from_user) ?? 'Alguien',
    createdAt: row.created_at,
  }));
}
