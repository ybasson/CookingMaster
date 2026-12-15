import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { CloseIcon } from '@/components/icons';
import { Avatar, Button, ErrorNote, Headline, Kicker, Rule, Screen, Segmented, TextAction } from '@/components/ui';
import { useUserId } from '@/data/auth';
import { useCreateInvite, useMembers, useRemoveMember } from '@/data/sharing';
import { fmt, useI18n } from '@/i18n';
import type { ResourceType, Role } from '@/lib/types';
import { colors, space, type } from '@/theme';

/** Sharing sheet for a list, a recipe or a collection: invite link + members. */
export default function ShareSheet() {
  const { type: rtype, id, name } = useLocalSearchParams<{ type: ResourceType; id: string; name: string }>();
  const { t } = useI18n();
  const userId = useUserId();
  const members = useMembers(rtype, id);
  const invite = useCreateInvite();
  const removeMember = useRemoveMember(rtype, id);
  const [role, setRole] = useState<Role>(rtype === 'list' ? 'editor' : 'viewer');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const owner = members.data?.find((m) => m.is_owner);
  const isOwner = owner?.user_id === userId;

  async function create() {
    const url = await invite.mutateAsync({ type: rtype, id, role });
    setLink(url);
    return url;
  }

  async function send() {
    const url = link ?? (await create());
    await Share.share({ message: fmt(t.share.message, { type: t.share.types[rtype], name, url }) });
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', minHeight: 44, alignItems: 'center' }}>
        <Pressable onPress={() => router.back()} accessibilityLabel={t.common.cancel} hitSlop={10}>
          <CloseIcon />
        </Pressable>
      </View>
      <Kicker>{t.share.types[rtype]}</Kicker>
      <Headline size="h1" before={t.share.title} accent={name} />
      <Rule strong />

      {isOwner ? (
        <View style={{ gap: space.md }}>
          <Text style={type.h3}>{t.share.inviteLink}</Text>
          <Text style={type.small}>{t.share.inviteHint}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={type.label}>{t.share.role}</Text>
            <Segmented
              value={role}
              onChange={(r) => {
                setRole(r);
                setLink(null);
              }}
              options={[
                { value: 'editor', label: t.share.editor },
                { value: 'viewer', label: t.share.viewer },
              ]}
            />
          </View>
          {link ? (
            <Text selectable style={[type.amount, { color: colors.ink }]} numberOfLines={2}>
              {link}
            </Text>
          ) : null}
          <Button label={t.share.send} loading={invite.isPending} onPress={send} />
          {link ? (
            <Button
              variant="secondary"
              label={copied ? t.share.copied : t.share.copy}
              onPress={async () => {
                await Clipboard.setStringAsync(link);
                setCopied(true);
              }}
            />
          ) : null}
          {invite.error ? <ErrorNote message={invite.error.message} /> : null}
        </View>
      ) : null}

      <View style={{ marginTop: space.md }}>
        <Text style={[type.label, { marginBottom: 4 }]}>{t.share.members}</Text>
        {(members.data ?? []).map((m, i) => (
          <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
            <Avatar name={m.display_name} index={i} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={type.body}>{m.display_name ?? '—'}</Text>
              <Text style={type.small}>{m.is_owner ? t.share.owner : m.role === 'editor' ? t.share.editor : t.share.viewer}</Text>
            </View>
            {!m.is_owner && isOwner ? (
              <TextAction label={t.share.remove} color={colors.danger} onPress={() => removeMember.mutate(m.user_id)} />
            ) : null}
            {!m.is_owner && m.user_id === userId ? (
              <TextAction
                label={t.share.leave}
                color={colors.danger}
                onPress={() => removeMember.mutate(m.user_id, { onSuccess: () => router.dismissAll() })}
              />
            ) : null}
          </View>
        ))}
      </View>
    </Screen>
  );
}
