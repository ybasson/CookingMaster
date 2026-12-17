import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleProp,
  TextStyle,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, space, type } from '@/theme';

import { BackIcon, CheckIcon } from './icons';

export function Screen({
  children,
  scroll = true,
  footer,
  edges = ['top'],
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  edges?: ('top' | 'bottom')[];
}) {
  // Android draws edge to edge: keep content and the footer above the system navigation bar.
  const insets = useSafeAreaInsets();
  const bottom = edges.includes('bottom') ? 0 : insets.bottom;
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: (footer ? 140 : space.xl) + bottom }]}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1, paddingBottom: space.xl + bottom }]}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { paddingBottom: 16 + bottom }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

/** Small uppercase line above headlines. Red by default, like the mockups. */
export function Kicker({ children, color = colors.accent }: { children: ReactNode; color?: string }) {
  return <Text style={[type.label, { color }]}>{children}</Text>;
}

/** Serif headline with an optional italic accent word: "Your *kitchen* notebook". */
export function Headline({
  before,
  accent,
  after,
  size = 'hero',
  accentColor = colors.accent,
  style,
}: {
  before?: string;
  accent?: string;
  after?: string;
  size?: 'hero' | 'h1' | 'h2';
  accentColor?: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[type[size], style]} accessibilityRole="header">
      {before ? `${before} ` : ''}
      {accent ? <Text style={[type.italic, { color: accentColor }]}>{accent}</Text> : null}
      {after ? (after.startsWith('?') ? after : ` ${after}`) : ''}
    </Text>
  );
}

export function Rule({ strong, style }: { strong?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: strong ? colors.ink : colors.rule }, style]} />;
}

export function TopBar({ backLabel, right }: { backLabel?: string; right?: ReactNode }) {
  return (
    <View style={styles.topBar}>
      {backLabel ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={8}
          accessibilityRole="button"
          style={styles.back}>
          <BackIcon />
          <Text style={[type.label, { color: colors.ink, fontSize: 12 }]}>{backLabel}</Text>
        </Pressable>
      ) : (
        <View />
      )}
      <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>{right}</View>
    </View>
  );
}

export function TextAction({ label, onPress, color = colors.ink }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={[type.label, { color, fontSize: 12 }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}) {
  const primary = variant === 'primary';
  const off = disabled || loading;
  // Disabled buttons stay opaque so content scrolling underneath never shows through.
  const fg = primary ? colors.paper : off ? colors.faint : variant === 'danger' ? colors.danger : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        variant === 'danger' && { borderColor: colors.danger },
        off && (primary ? { backgroundColor: '#9A9A9A' } : { borderColor: colors.rule }),
        pressed && { opacity: 0.8 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <Text style={[type.button, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function SquareButton({
  onPress,
  children,
  label,
  dark,
}: {
  onPress: () => void;
  children: ReactNode;
  label: string;
  dark?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.square,
        dark && { backgroundColor: colors.ink },
        pressed && { opacity: 0.8 },
      ]}>
      {children}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.faint}
        {...props}
        style={[styles.field, props.multiline && { minHeight: 110, textAlignVertical: 'top', paddingTop: 10 }, props.style]}
      />
    </View>
  );
}

export function Checkbox({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && { backgroundColor: colors.ink }]}>
      {checked ? <CheckIcon /> : null}
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 18 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ paddingVertical: 10 }}>
            <Text
              style={[
                type.label,
                { fontSize: 12, color: active ? colors.ink : colors.muted },
                active && styles.underline,
              ]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Avatar({ name, index = 0, size = 28 }: { name: string | null; index?: number; size?: number }) {
  const palette = [colors.ink, colors.accent, '#E6E1D6'];
  const bg = palette[index % palette.length];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        borderWidth: 2,
        borderColor: colors.paper,
        marginLeft: index ? -8 : 0,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: bg === '#E6E1D6' ? colors.ink : colors.paper }}>
        {(name ?? '?').slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

export function Photo({ uri, height, width, label }: { uri?: string | null; height: number; width?: number | `${number}%`; label?: string }) {
  if (uri) {
    return <Image source={{ uri }} style={{ height, width: width ?? '100%', backgroundColor: colors.wash }} contentFit="cover" transition={150} />;
  }
  return (
    <View style={{ height, width: width ?? '100%', backgroundColor: colors.wash, alignItems: 'center', justifyContent: 'center' }}>
      {label ? <Text style={[type.italic, { color: colors.faint, fontSize: 16 }]}>{label}</Text> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

export function ErrorNote({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <View style={{ gap: space.sm, paddingVertical: space.md }}>
      <Text style={[type.body, { color: colors.danger }]}>{message}</Text>
      {onRetry ? <TextAction label={retryLabel ?? 'Retry'} onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: 28,
    gap: space.sm,
    backgroundColor: colors.paper,
  },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, marginTop: 4 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  button: {
    minHeight: 56,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  primary: { backgroundColor: colors.ink },
  secondary: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.ink, minHeight: 44 },
  square: {
    width: 56,
    height: 56,
    borderWidth: 1,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    borderWidth: 1,
    borderColor: colors.rule,
    minHeight: 48,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    paddingHorizontal: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  underline: {
    color: colors.ink,
    borderBottomWidth: 2,
    borderBottomColor: colors.accent,
    paddingBottom: 4,
  },
});
