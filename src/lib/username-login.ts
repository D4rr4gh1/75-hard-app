import { supabase } from '@/lib/supabase';

/** Resolves a login identifier (email or username) down to an email
 * signInWithPassword can use. profiles has no email column on purpose, so a
 * username needs a server-side lookup (see get_email_for_username). */
export async function resolveLoginEmail(identifier: string): Promise<string> {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) return trimmed;

  const { data, error } = await supabase.rpc('get_email_for_username', { p_username: trimmed });
  if (error) throw error;
  if (!data) throw new Error('No account found with that username.');
  return data;
}
