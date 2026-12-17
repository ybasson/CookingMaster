/**
 * Content shared into the app (Instagram, TikTok, browser, gallery) arrives
 * as a deep link the router can't map to a screen. Send it home instead;
 * ShareIntentHandler in the root layout picks up the content.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes('dataUrl=')) return '/';
    return path;
  } catch {
    return '/';
  }
}
