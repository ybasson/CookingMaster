/**
 * "Editorial" design: white pages, serif headlines with italic red accents,
 * thin rules, uppercase letter-spaced labels, square black buttons.
 */
import { StyleSheet } from 'react-native';

export const colors = {
  paper: '#FFFFFF',
  ink: '#161616',
  accent: '#D63B23', // tomato red
  muted: '#5E5E5E',
  faint: '#8A8A8A',
  rule: '#E6E6E6',
  ruleLight: '#EFEFEF',
  wash: '#F6F4EF', // photo placeholders
  danger: '#B3261E',
} as const;

export const fonts = {
  display: 'PlayfairDisplay_700Bold',
  displayItalic: 'PlayfairDisplay_500Medium_Italic',
  displayMedium: 'PlayfairDisplay_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
} as const;

export const space = { xs: 4, sm: 8, md: 14, lg: 22, xl: 32 } as const;

export const type = StyleSheet.create({
  hero: { fontFamily: fonts.display, fontSize: 42, lineHeight: 44, letterSpacing: -0.8, color: colors.ink },
  h1: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, letterSpacing: -0.6, color: colors.ink },
  h2: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: colors.ink },
  h3: { fontFamily: fonts.display, fontSize: 18, lineHeight: 22, color: colors.ink },
  italic: { fontFamily: fonts.displayItalic, color: colors.accent },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  button: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
  },
  amount: { fontFamily: fonts.displayItalic, fontSize: 15, color: colors.accent },
});
