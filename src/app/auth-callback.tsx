import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { ErrorNote, Loading, Screen } from '@/components/ui';
import { useI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';

/**
 * Where the email sign-in link (and Google sign-in) lands:
 * cookingmaster://auth-callback?code=… Exchanges the code for a session.
 */
export default function AuthCallback() {
  const { code, error_description } = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(error_description ?? null);

  useEffect(() => {
    let done = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session && code) {
        const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
        // Google's flow may have used this code already; only fail if still signed out.
        if (exErr && !(await supabase.auth.getSession()).data.session) {
          if (!done) setError(exErr.message);
          return;
        }
      }
      if (!done && (data.session || code)) router.replace('/');
    })();
    return () => {
      done = true;
    };
  }, [code]);

  return (
    <Screen>
      {error ? <ErrorNote message={error} onRetry={() => router.replace('/sign-in')} retryLabel={t.common.back} /> : <Loading />}
    </Screen>
  );
}
