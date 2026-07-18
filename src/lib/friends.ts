import { Database } from '@/lib/database.types';
import { Profile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

export type FriendRequest = Database['public']['Tables']['friend_requests']['Row'];

export async function searchProfiles(query: string, excludeUserId: string): Promise<Profile[]> {
  if (!query.trim()) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .ilike('username', `%${query.trim()}%`)
    .neq('id', excludeUserId)
    .limit(20);
  if (error) throw error;
  return data;
}

export async function sendFriendRequest(requesterId: string, addresseeId: string) {
  const { error } = await supabase
    .from('friend_requests')
    .insert({ requester_id: requesterId, addressee_id: addresseeId });
  if (error) throw error;
}

export async function getIncomingRequests(
  userId: string
): Promise<(FriendRequest & { requester: Profile })[]> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('*, requester:profiles!friend_requests_requester_id_fkey(*)')
    .eq('addressee_id', userId)
    .eq('status', 'pending');
  if (error) throw error;
  return data;
}

export async function getOutgoingRequests(
  userId: string
): Promise<(FriendRequest & { addressee: Profile })[]> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('*, addressee:profiles!friend_requests_addressee_id_fkey(*)')
    .eq('requester_id', userId)
    .eq('status', 'pending');
  if (error) throw error;
  return data;
}

export async function respondToFriendRequest(requestId: string, accept: boolean) {
  const { error } = await supabase
    .from('friend_requests')
    .update({ status: accept ? 'accepted' : 'declined' })
    .eq('id', requestId);
  if (error) throw error;
}

export async function cancelFriendRequest(requestId: string) {
  const { error } = await supabase.from('friend_requests').delete().eq('id', requestId);
  if (error) throw error;
}

export async function getFriends(userId: string): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('friendships')
    .select('friend:profiles!friendships_friend_id_fkey(*)')
    .eq('user_id', userId);
  if (error) throw error;
  return data.map((row) => row.friend);
}
