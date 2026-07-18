import { Session } from '@supabase/supabase-js';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
};

const AuthContext = createContext<AuthContextValue>({ session: null, loading: true });

/**
 * A session can outlive the account it points to (e.g. the local dev DB gets
 * reset, or an account is deleted) — the JWT is still validly signed, so
 * Supabase itself won't reject it. Guard against that here rather than in
 * every screen: if there's no matching profile row, the session is orphaned
 * and we sign out rather than leaving the app stuck on half-loaded state.
 */
async function hasMatchingProfile(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
  if (error) return true; // an unrelated/network error shouldn't force a sign-out
  return !!data;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function syncSession(candidate: Session | null) {
      if (candidate && !(await hasMatchingProfile(candidate.user.id))) {
        await supabase.auth.signOut();
        candidate = null;
      }
      if (active) setSession(candidate);
    }

    supabase.auth.getSession().then(async ({ data }) => {
      await syncSession(data.session);
      if (active) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      syncSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={{ session, loading }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
