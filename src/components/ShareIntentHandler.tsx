import { router } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect } from 'react';

/** First http(s) link in shared text, e.g. "Check this out https://instagram.com/reel/…". */
export function linkFromText(text: string | null | undefined): string | null {
  return text?.match(/https?:\/\/[^\s]+/)?.[0] ?? null;
}

/**
 * Opens the import screen with whatever was shared into the app: a link
 * (Instagram, TikTok, a recipe site), images, or plain recipe text.
 * Waits until the user is signed in.
 */
export function ShareIntentHandler({ signedIn }: { signedIn: boolean }) {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  useEffect(() => {
    if (!hasShareIntent || !signedIn) return;
    const url = shareIntent.webUrl ?? linkFromText(shareIntent.text);
    const images = (shareIntent.files ?? []).filter((f) => f.mimeType?.startsWith('image/')).map((f) => f.path);
    if (url) router.push({ pathname: '/import', params: { url } });
    else if (images.length) router.push({ pathname: '/import', params: { images: JSON.stringify(images.slice(0, 6)) } });
    else if (shareIntent.text?.trim()) router.push({ pathname: '/import', params: { text: shareIntent.text } });
    resetShareIntent();
  }, [hasShareIntent, signedIn, shareIntent, resetShareIntent]);

  return null;
}
