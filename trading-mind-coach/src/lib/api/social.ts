// Social: amigos, solicitudes de amistad, compartir entradas y feedback.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { eitherColumnEquals, pairInEitherDirection } from '../postgrestFilters';
import { supabase } from '../supabaseClient';

// ---------------------------------------------------------------------------
// Social — amigos y compartir
// ---------------------------------------------------------------------------

export type Friend = { userId: string; label: string; lastSeenAt: string | null };

export async function getFriends(userId: string): Promise<Friend[]> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('from_user, to_user, status')
    .eq('status', 'accepted')
    .or(eitherColumnEquals('from_user', 'to_user', userId));

  if (error) throw error;

  const friendIds = (data ?? []).map((row) => (row.from_user === userId ? row.to_user : row.from_user));
  if (friendIds.length === 0) return [];

  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, display_name, last_seen_at')
    .in('id', friendIds);

  if (profileError) throw profileError;

  return (profiles ?? []).map((profile) => ({
    userId: profile.id,
    label: profile.display_name || profile.email,
    lastSeenAt: profile.last_seen_at,
  }));
}

export async function shareJournalEntry(
  fromUser: string,
  toUser: string,
  journalEntryId: string,
): Promise<void> {
  const { error } = await supabase
    .from('journal_shares')
    .insert({ from_user: fromUser, to_user: toUser, journal_entry_id: journalEntryId });

  if (error) throw error;
}

export async function getRecentShareFriendOrder(userId: string, limit = 200): Promise<string[]> {
  const { data, error } = await supabase
    .from('journal_shares')
    .select('to_user, created_at')
    .eq('from_user', userId)
    .is('agora_id', null)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  const seen = new Set<string>();
  const order: string[] = [];
  for (const row of data ?? []) {
    if (!seen.has(row.to_user)) {
      seen.add(row.to_user);
      order.push(row.to_user);
    }
  }
  return order;
}

export async function getRecentShareAgoraOrder(userId: string, limit = 200): Promise<string[]> {
  const { data, error } = await supabase
    .from('journal_shares')
    .select('agora_id, created_at')
    .eq('from_user', userId)
    .not('agora_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  const seen = new Set<string>();
  const order: string[] = [];
  for (const row of data ?? []) {
    if (row.agora_id && !seen.has(row.agora_id)) {
      seen.add(row.agora_id);
      order.push(row.agora_id);
    }
  }
  return order;
}

export async function getPendingFriendRequestsCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('friend_requests')
    .select('id', { count: 'exact', head: true })
    .eq('to_user', userId)
    .eq('status', 'pending');

  if (error) throw error;
  return count ?? 0;
}

export type SharedEntry = {
  id: string;
  fromUserId: string;
  fromLabel: string;
  entryDate: string;
  journalEntryId: string;
  createdAt: string;
};

export async function getRecentSharesForMe(userId: string, limit = 4): Promise<SharedEntry[]> {
  const { data, error } = await supabase
    .from('journal_shares')
    .select('id, from_user, journal_entry_id, created_at, journal_entries(entry_date)')
    .eq('to_user', userId)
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
    fromUserId: row.from_user,
    fromLabel: labelById.get(row.from_user) ?? 'Alguien',
    entryDate: row.journal_entries?.entry_date ?? '',
    journalEntryId: row.journal_entry_id,
    createdAt: row.created_at,
  }));
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected';

export async function getFriendRequestBetween(
  userA: string,
  userB: string,
): Promise<{ id: string; status: FriendRequestStatus } | null> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('id, status')
    .or(pairInEitherDirection('from_user', 'to_user', userA, userB))
    .maybeSingle();

  if (error) throw error;
  return data as { id: string; status: FriendRequestStatus } | null;
}

export async function sendFriendRequest(fromUser: string, toUser: string): Promise<void> {
  const { error } = await supabase
    .from('friend_requests')
    .insert({ from_user: fromUser, to_user: toUser, status: 'pending' });

  if (error) throw error;
}

export type PendingFriendRequest = {
  id: string;
  fromUserId: string;
  label: string;
  /** La columna admite null en la base (tiene default now(), pero no not null). */
  createdAt: string | null;
};

export async function getPendingFriendRequests(userId: string): Promise<PendingFriendRequest[]> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('id, from_user, created_at')
    .eq('to_user', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) throw error;

  const rows = data ?? [];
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
    fromUserId: row.from_user,
    label: labelById.get(row.from_user) ?? 'Alguien',
    createdAt: row.created_at,
  }));
}

export async function respondToFriendRequest(requestId: string, accept: boolean): Promise<void> {
  const { error } = await supabase
    .from('friend_requests')
    .update({ status: accept ? 'accepted' : 'rejected', responded_at: new Date().toISOString() })
    .eq('id', requestId);

  if (error) throw error;
}

/**
 * Calls a SECURITY DEFINER function that checks friendship server-side and
 * returns only the derived Virtus stage (LOGOS/ETHOS/...) — never the raw
 * point total or event history.
 */
export async function getFriendVirtusStage(targetUserId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_friend_virtus_stage', { target_user: targetUserId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export type FeedbackItem = {
  id: string;
  authorLabel: string;
  message: string;
  /** La columna admite null en la base (tiene default now(), pero no not null). */
  createdAt: string | null;
};

export async function getEntryFeedback(journalEntryId: string): Promise<FeedbackItem[]> {
  const { data, error } = await supabase
    .from('entry_feedback')
    .select('id, author_id, message, created_at')
    .eq('journal_entry_id', journalEntryId)
    .order('created_at', { ascending: true });

  if (error) throw error;

  const rows = data ?? [];
  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  if (authorIds.length === 0) return [];

  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, display_name')
    .in('id', authorIds);
  if (profileError) throw profileError;

  const labelById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name || profile.email]));

  return rows.map((row) => ({
    id: row.id,
    authorLabel: labelById.get(row.author_id) ?? 'Alguien',
    message: row.message,
    createdAt: row.created_at,
  }));
}

export async function addEntryFeedback(journalEntryId: string, authorId: string, message: string): Promise<void> {
  const { error } = await supabase
    .from('entry_feedback')
    .insert({ journal_entry_id: journalEntryId, author_id: authorId, message });

  if (error) throw error;
}
