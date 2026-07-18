import { supabase } from '@/lib/supabase';

export async function checkInviteCode(code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_invite_code', { p_code: code });
  if (error) throw error;
  return data;
}

export async function createInviteCode(): Promise<string> {
  const { data, error } = await supabase.rpc('create_invite_code');
  if (error) throw error;
  return data;
}
