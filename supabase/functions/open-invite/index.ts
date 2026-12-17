// Web link for invites: https://<project>.supabase.co/functions/v1/open-invite?t=<token>
// Messaging apps don't make cookingmaster:// links tappable, so share links
// point here and this redirects into the app. Android gets an intent:// URL,
// which opens the app if installed and the fallback page if not.
// Deploy with --no-verify-jwt: anyone with the link may open it; the app
// still asks the person to sign in before the invite is accepted.

const PACKAGE = 'com.ybasson.cookingmaster';
const FALLBACK = Deno.env.get('APP_DOWNLOAD_URL') ??
  `https://play.google.com/store/apps/details?id=${PACKAGE}`;

export function redirectFor(token: string, userAgent: string): string {
  const path = `invite/${token}`;
  if (/android/i.test(userAgent)) {
    return `intent://${path}#Intent;scheme=cookingmaster;package=${PACKAGE};` +
      `S.browser_fallback_url=${encodeURIComponent(FALLBACK)};end`;
  }
  return `cookingmaster://${path}`;
}

if (import.meta.main) {
  Deno.serve((req) => {
    const token = new URL(req.url).searchParams.get('t') ?? '';
    if (!/^[0-9a-f]{16,64}$/.test(token)) return new Response('Invalid invite link', { status: 400 });
    return new Response(null, {
      status: 302,
      headers: { Location: redirectFor(token, req.headers.get('user-agent') ?? ''), 'Cache-Control': 'no-store' },
    });
  });
}
