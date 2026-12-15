// Starts linking the user's eBag account: returns the eBag sign-in URL.
// The app opens it in an in-app browser; eBag redirects to ebag-callback.
import { randomString, sha256Base64Url } from '../_shared/crypto.ts';
import { callbackUrl, EBAG, getClient } from '../_shared/ebag.ts';
import { adminClient, handler, HttpError, json, requireUser } from '../_shared/http.ts';

Deno.serve(
  handler(async (req) => {
    const user = await requireUser(req);
    const { return_url } = await req.json().catch(() => ({}));
    if (typeof return_url !== 'string' || !/^[a-z][a-z0-9+.-]*:/.test(return_url)) {
      throw new HttpError(400, 'return_url is required');
    }
    const admin = adminClient();
    const client = await getClient(admin);
    const state = randomString(24);
    const verifier = randomString(48);

    // Old unfinished attempts are useless; keep the table small.
    await admin.from('oauth_states').delete().lt('created_at', new Date(Date.now() - 3600_000).toISOString());
    const { error } = await admin.from('oauth_states').insert({
      state,
      user_id: user.id,
      shop: 'ebag',
      code_verifier: verifier,
      return_url,
    });
    if (error) throw error;

    const url = new URL(EBAG.authorize);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: callbackUrl(),
      scope: EBAG.scope,
      state,
      code_challenge: await sha256Base64Url(verifier),
      code_challenge_method: 'S256',
      resource: EBAG.mcp,
    }).toString();
    return json({ url: url.toString() });
  }),
);
