import type { TextStyle } from 'react-native';

/** True when the text is mostly Hebrew or Arabic script. */
export function isRtlText(text: string | null | undefined): boolean {
  if (!text) return false;
  const rtl = (text.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  const ltr = (text.match(/[A-Za-z\u0400-\u04FF]/g) ?? []).length;
  return rtl > ltr;
}

/** Right-aligned, right-to-left text for recipes written in Hebrew or Arabic. */
export const rtlText: TextStyle = { writingDirection: 'rtl', textAlign: 'right' };
