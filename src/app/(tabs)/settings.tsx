import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Text, View } from 'react-native';

import { Button, Headline, Kicker, Rule, Screen, Segmented, TextAction } from '@/components/ui';
import { deleteAccount, signOut, useAuth } from '@/data/auth';
import { connectEbag, useLinkedShops, useUnlinkEbag } from '@/data/ebag';
import { useI18n } from '@/i18n';
import { colors, space, type } from '@/theme';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm, marginTop: space.md }}>
      <Text style={type.label}>{title}</Text>
      <Rule strong />
      {children}
    </View>
  );
}

export default function SettingsScreen() {
  const { t, lang, setLang } = useI18n();
  const { session } = useAuth();
  const shops = useLinkedShops();
  const unlink = useUnlinkEbag();
  const linked = shops.data?.includes('ebag');

  return (
    <Screen>
      <View style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}>
        <Kicker color={colors.muted}>{t.appName}</Kicker>
      </View>
      <Headline before={t.settings.title} />

      <Section title={t.settings.account}>
        <Text style={type.body}>{session?.user.email || session?.user.user_metadata?.full_name || (session?.user.is_anonymous ? t.settings.guest : '—')}</Text>
        <TextAction label={t.settings.signOut} onPress={signOut} />
      </Section>

      <Section title={t.settings.language}>
        <Segmented
          value={lang}
          onChange={setLang}
          options={[
            { value: 'bg', label: 'Български' },
            { value: 'en', label: 'English' },
          ]}
        />
      </Section>

      <Section title={t.settings.shops}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={type.h3}>eBag</Text>
          {linked ? (
            <TextAction label={t.ebag.unlink} color={colors.danger} onPress={() => unlink.mutate()} />
          ) : (
            <TextAction
              label={t.ebag.connect}
              color={colors.accent}
              onPress={async () => {
                await connectEbag();
                shops.refetch();
              }}
            />
          )}
        </View>
        {linked ? <Text style={type.small}>{t.ebag.linked}</Text> : <Text style={type.small}>{t.ebag.connectHint}</Text>}
      </Section>

      <Section title={t.settings.ai}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md }}>
          <Text style={[type.small, { flex: 1 }]}>{t.settings.aiHint}</Text>
          <TextAction label={t.settings.aiManage} color={colors.accent} onPress={() => router.push('/ai-assistants')} />
        </View>
      </Section>

      <Section title={t.settings.units}>
        <Text style={type.body}>{t.settings.metric}</Text>
      </Section>

      <View style={{ marginTop: space.xl, gap: space.sm }}>
        {process.env.EXPO_PUBLIC_PRIVACY_URL ? (
          <TextAction label={t.settings.privacy} onPress={() => WebBrowser.openBrowserAsync(process.env.EXPO_PUBLIC_PRIVACY_URL!)} />
        ) : null}
        <Button
          variant="danger"
          label={t.settings.deleteAccount}
          onPress={() =>
            Alert.alert(t.settings.deleteAccount, t.settings.deleteConfirm, [
              { text: t.common.cancel, style: 'cancel' },
              { text: t.common.delete, style: 'destructive', onPress: () => deleteAccount().catch((e) => Alert.alert(t.common.error, e.message)) },
            ])
          }
        />
        <Text style={type.small}>{`${t.settings.version} ${Constants.expoConfig?.version ?? ''}`}</Text>
      </View>
    </Screen>
  );
}
