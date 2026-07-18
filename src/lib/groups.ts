import { Database } from '@/lib/database.types';
import { Profile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

export type ChallengeGroup = Database['public']['Tables']['challenge_groups']['Row'];
export type GroupRole = Database['public']['Tables']['group_members']['Row']['role'];

export async function getMyGroups(
  userId: string
): Promise<{ role: GroupRole; group: ChallengeGroup }[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('role, group:challenge_groups(*)')
    .eq('user_id', userId);
  if (error) throw error;
  return data;
}

export async function createGroup(name: string): Promise<ChallengeGroup> {
  const { data, error } = await supabase.rpc('create_challenge_group', { p_name: name });
  if (error) throw error;
  return data;
}

export async function joinGroup(inviteCode: string): Promise<ChallengeGroup> {
  const { data, error } = await supabase.rpc('join_challenge_group', { p_invite_code: inviteCode });
  if (error) throw error;
  return data;
}

export async function getGroup(groupId: string): Promise<ChallengeGroup> {
  const { data, error } = await supabase.from('challenge_groups').select('*').eq('id', groupId).single();
  if (error) throw error;
  return data;
}

export async function getGroupMembers(
  groupId: string
): Promise<{ role: GroupRole; joined_at: string; profile: Profile }[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('role, joined_at, profile:profiles(*)')
    .eq('group_id', groupId)
    .order('joined_at');
  if (error) throw error;
  return data;
}

export async function renameGroup(groupId: string, name: string) {
  const { error } = await supabase.from('challenge_groups').update({ name }).eq('id', groupId);
  if (error) throw error;
}

export async function removeMember(groupId: string, userId: string) {
  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function deleteGroup(groupId: string) {
  const { error } = await supabase.from('challenge_groups').delete().eq('id', groupId);
  if (error) throw error;
}
