// eBag redirects here after sign-in. Exchanges the code for tokens, stores them
// encrypted, then sends the browser back to the app (which closes the sheet).
// Deploy with --no-verify-jwt: eBag's redirect carries no Supabase token; the
// one-time state row ties the request to the user.
import { callbackUrl, getClient, saveTokens, tokenRequest } from '../_shared/ebag.ts';
import { adminClient } from '../_shared/http.ts';

function back(returnUrl: string, params: Record<string, string>): Response {
  const url = new URL(returnUrl);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: url.toString() } });
}

Deno.serve(async (req) => {
  const params = new URL(req.url).searchParams;
  const state = params.get('state');
  if (!state) return new Response('Missing state', { status: 400 });

  const admin = adminClient();
  const { data: row } = await admin.from('oauth_states').select('*').eq('state', state).maybeSingle();
  if (!row) return new Response('This sign-in link has expired. Go back to the app and try again.', { status: 400 });
  await admin.from('oauth_states').delete().eq('state', state);

  if (params.get('error')) return back(row.return_url, { ebag: 'cancelled' });
  if (params.get('iss') && params.get('iss') !== 'https://ebag.bg') return back(row.return_url, { ebag: 'error' });
  const code = params.get('code');
  if (!code) return back(row.return_url, { ebag: 'error' });

  try {
    const client = await getClient(admin);
    const tokens = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl(),
      client_id: client.client_id,
      code_verifier: row.code_verifier,
    });
    await saveTokens(admin, row.user_id, tokens);
    return back(row.return_url, { ebag: 'linked' });
  } catch (e) {
    console.error(e);
    return back(row.return_url, { ebag: 'error' });
  }
});
