import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { Button, ErrorNote, Field, Headline, Kicker, Rule, Screen, Segmented, TextAction, TopBar } from '@/components/ui';
import { mcpUrl, useApiTokens, useCreateApiToken, useRevokeApiToken } from '@/data/ai';
import { fmt, useI18n } from '@/i18n';
import { colors, space, type } from '@/theme';

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={type.label}>{label}</Text>
      <View style={{ backgroundColor: colors.wash, padding: 12 }}>
        <Text selectable style={type.body}>
          {value}
        </Text>
      </View>
      <TextAction
        label={copied ? t.share.copied : t.ai.copy}
        color={colors.accent}
        onPress={async () => {
          await Clipboard.setStringAsync(value);
          setCopied(true);
        }}
      />
    </View>
  );
}

/** Keys that let AI assistants (Claude, ChatGPT, bots) use the app through MCP. */
export default function AiAssistantsScreen() {
  const { t, lang } = useI18n();
  const tokens = useApiTokens();
  const create = useCreateApiToken();
  const revoke = useRevokeApiToken();
  const [name, setName] = useState('');
  const [access, setAccess] = useState<'full' | 'read'>('full');
  const [newKey, setNewKey] = useState<string | null>(null);

  const dateFmt = new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'short' });

  return (
    <Screen>
      <TopBar backLabel={t.settings.title} />
      <Kicker>{t.ai.kicker}</Kicker>
      <Headline size="h1" before={t.ai.title} />
      <Text style={type.body}>{t.ai.intro}</Text>
      <Rule strong />

      <CopyRow label={t.ai.serverUrl} value={mcpUrl()} />

      <View style={{ gap: space.sm, marginTop: space.md }}>
        <Text style={type.h3}>{t.ai.newKey}</Text>
        {newKey ? (
          <View style={{ gap: space.sm }}>
            <CopyRow label={t.ai.yourKey} value={newKey} />
            <Text style={[type.small, { color: colors.accent }]}>{t.ai.showOnce}</Text>
            <Button variant="secondary" label={t.common.done} onPress={() => setNewKey(null)} />
          </View>
        ) : (
          <View style={{ gap: space.sm }}>
            <Field label={t.ai.keyName} placeholder={t.ai.keyNamePlaceholder} value={name} onChangeText={setName} maxLength={60} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={type.label}>{t.ai.access}</Text>
              <Segmented
                value={access}
                onChange={setAccess}
                options={[
                  { value: 'full', label: t.ai.full },
                  { value: 'read', label: t.ai.readOnly },
                ]}
              />
            </View>
            <Button
              label={t.ai.create}
              disabled={!name.trim()}
              loading={create.isPending}
              onPress={async () => {
                const key = await create.mutateAsync({ name: name.trim(), readOnly: access === 'read' });
                setNewKey(key);
                setName('');
              }}
            />
            {create.error ? <ErrorNote message={create.error.message} /> : null}
          </View>
        )}
      </View>

      <View style={{ marginTop: space.md }}>
        <Text style={[type.label, { marginBottom: 4 }]}>{t.ai.keys}</Text>
        {tokens.data?.length === 0 ? <Text style={type.small}>{t.ai.noKeys}</Text> : null}
        {(tokens.data ?? []).map((k) => (
          <View
            key={k.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>{k.name}</Text>
              <Text style={type.small}>
                {`cm_…${k.token_hint} · ${k.read_only ? t.ai.readOnly : t.ai.full} · ${
                  k.last_used_at ? fmt(t.ai.lastUsed, { date: dateFmt.format(new Date(k.last_used_at)) }) : t.ai.neverUsed
                }`}
              </Text>
            </View>
            <TextAction
              label={t.ai.revoke}
              color={colors.danger}
              onPress={() =>
                Alert.alert(t.ai.revoke, fmt(t.ai.revokeConfirm, { name: k.name }), [
                  { text: t.common.cancel, style: 'cancel' },
                  { text: t.ai.revoke, style: 'destructive', onPress: () => revoke.mutate(k.id) },
                ])
              }
            />
          </View>
        ))}
      </View>

      <View style={{ marginTop: space.lg, gap: 6 }}>
        <Text style={type.label}>{t.ai.howTo}</Text>
        <Text style={type.small}>{t.ai.howToBody}</Text>
      </View>
    </Screen>
  );
}
