import { Database, Json } from '@/lib/database.types';
import { Profile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import { TaskKind } from '@/types/challenge';

export type FeedEvent = Database['public']['Tables']['feed_events']['Row'];
export type FeedEventWithActor = FeedEvent & { actor: Profile };

/** A single task's contribution to a day's roundup, denormalized off
 * task_completions + the challenge's task_schema at post time — so the post
 * stays a fixed historical record even if the challenge definition or the
 * user's own log entries change afterwards. */
export type CheckinTaskSummary = {
  task_id: string;
  label: string;
  kind: TaskKind;
  unit?: string;
  target_value?: number;
  value: Json;
  notes: string | null;
};

export type CheckinPayload = {
  day: number;
  challenge_name: string;
  duration_days: number;
  photo_path: string | null;
  complete: boolean;
  progress: { done: number; total: number };
  tasks: CheckinTaskSummary[];
};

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
 * Creates or refreshes the one feed event for a given (actor, type, ref) —
 * used for the day's roundup post, which starts on the first task ticked and
 * keeps getting overwritten in place as more tasks are ticked (or un-ticked)
 * that same day, rather than a new post per tick. Relies on a unique
 * constraint on (actor_user_id, type, ref_id) as the upsert target.
 */
export async function upsertFeedEvent(params: {
  actorUserId: string;
  groupId: string | null;
  type: 'checkin' | 'photo' | 'milestone' | 'streak_broken';
  refId: string;
  payload: Json;
}) {
  const { actorUserId, groupId, type, refId, payload } = params;
  const { error } = await supabase.from('feed_events').upsert(
    { actor_user_id: actorUserId, group_id: groupId, type, ref_id: refId, payload },
    { onConflict: 'actor_user_id,type,ref_id' }
  );
  if (error) throw error;
}

/** Clears a day's roundup post if the user un-ticks every task they'd ticked
 * so far that day — otherwise it'd linger showing stale progress. */
export async function deleteFeedEventByRef(params: {
  actorUserId: string;
  type: 'checkin' | 'photo' | 'milestone' | 'streak_broken';
  refId: string;
}) {
  const { actorUserId, type, refId } = params;
  const { error } = await supabase
    .from('feed_events')
    .delete()
    .eq('actor_user_id', actorUserId)
    .eq('type', type)
    .eq('ref_id', refId);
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

export async function getFeedEvent(id: string): Promise<FeedEventWithActor> {
  const { data, error } = await supabase
    .from('feed_events')
    .select('*, actor:profiles(*)')
    .eq('id', id)
    .single();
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
