import { Tabs } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n';
import { colors, type } from '@/theme';

/** Editorial tab bar: uppercase words over a black rule, active word underlined in red. */
export default function TabsLayout() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const labels: Record<string, string> = { index: t.tabs.recipes, lists: t.tabs.lists, settings: t.tabs.settings };

  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <View
          style={{
            flexDirection: 'row',
            borderTopWidth: 1,
            borderTopColor: colors.ink,
            backgroundColor: colors.paper,
            paddingBottom: Math.max(insets.bottom, 12),
          }}>
          {state.routes.map((route, i) => {
            const active = state.index === i;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!active && !event.defaultPrevented) navigateToTab(route.key);
                }}
                style={{ flex: 1, alignItems: 'center', paddingTop: 16, paddingBottom: 6 }}>
                <Text
                  style={[
                    type.label,
                    { fontSize: 12, color: active ? colors.ink : colors.muted },
                    active && { borderBottomWidth: 2, borderBottomColor: colors.accent, paddingBottom: 4 },
                  ]}>
                  {labels[route.name] ?? route.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="lists" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
