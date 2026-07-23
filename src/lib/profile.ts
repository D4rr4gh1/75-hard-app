import { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type Profile = Database['public']['Tables']['profiles']['Row'];

export async function getProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (error) throw error;
  return data;
}

/** Uploads to a stable per-user path (upsert) so re-uploading just replaces
 * the previous avatar file rather than accumulating one per change. */
export async function updateAvatar(params: {
  userId: string;
  uri: string;
  contentType: string;
  fileExt: string;
}): Promise<string> {
  const { userId, uri, contentType, fileExt } = params;
  const path = `${userId}/avatar.${fileExt}`;

  const response = await fetch(uri);
  const arrayBuffer = await response.arrayBuffer();

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, arrayBuffer, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  const {
    data: { publicUrl },
  } = supabase.storage.from('avatars').getPublicUrl(path);
  // Cache-busted so the new image doesn't get served from a stale CDN/browser
  // cache keyed on the same (upserted) path as the previous avatar.
  const avatarUrl = `${publicUrl}?t=${Date.now()}`;

  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', userId);
  if (updateError) throw updateError;

  return avatarUrl;
}
