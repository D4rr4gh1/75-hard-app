import { Database, Json } from '@/lib/database.types';
import { Profile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

export type FeedEvent = Database['public']['Tables']['feed_events']['Row'];
export type FeedEventWithActor = FeedEvent & { actor: Profile };

export async function postFeedEvent(params: {
  actorUserId: string;
  groupId: string | null;
  type: 'checkin' | 'photo' | 'milestone' | 'streak_broken';
  payload?: Json;
  refId?: string;
}) {
  const { actorUserId, groupId, type, payload, refId } = params;
  const { error } = await supabase.from('feed_events').insert({
    actor_user_id: actorUserId,
    group_id: groupId,
    type,
    payload: payload ?? null,
    ref_id: refId ?? null,
  });
  if (error) throw error;
}

/**
 * The feed is friend-scoped (RLS enforces actor is a friend or self) — group
 * is purely an optional filter on top, not the access boundary. Pass null
 * for the unfiltered "all friends" view.
 */
export async function getFeed(groupId: string | null): Promise<FeedEventWithActor[]> {
  let query = supabase
    .from('feed_events')
    .select('*, actor:profiles(*)')
    .order('created_at', { ascending: false })
    .limit(50);

  if (groupId) {
    query = query.eq('group_id', groupId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * Photo visibility is friend-graph-scoped, not group-scoped (design spec
 * §8) — a group co-member who isn't also a friend won't be able to create a
 * signed URL for someone else's photo, since Storage RLS checks that at
 * signing time. Callers should treat null as "can't view this one".
 */
export async function getSignedPhotoUrl(photoPath: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from('progress-photos')
    .createSignedUrl(photoPath, 60 * 60);
  if (error) return null;
  return data.signedUrl;
}
