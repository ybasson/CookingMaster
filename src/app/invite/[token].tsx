import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

import { Button, ErrorNote, Headline, Kicker, Loading, Rule, Screen } from '@/components/ui';
import SignIn from '@/app/sign-in';
import { useAuth } from '@/data/auth';
import { useAcceptInvite, useInvitePreview } from '@/data/sharing';
import { fmt, useI18n } from '@/i18n';
import { type } from '@/theme';

/**
 * Opened from an invite link. Signed-out users sign in on this same screen,
 * then see the invite.
 */
export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { session } = useAuth();

  // Sign in right here; this screen then shows the invite.
  if (!session) return <SignIn />;
  return <SignedInInvite token={token} />;
}

function SignedInInvite({ token }: { token: string }) {
  const { t } = useI18n();
  const preview = useInvitePreview(token);
  const accept = useAcceptInvite();

  if (preview.isLoading) return <Loading />;
  const p = preview.data;

  return (
    <Screen>
      <Kicker>{t.appName}</Kicker>
      <Headline before={t.invite.title} />
      <Rule strong />
      {!p ? <ErrorNote message={t.invite.notFound} /> : null}
      {p?.expired ? <ErrorNote message={t.invite.expired} /> : null}
      {p && !p.expired ? (
        <>
          <Text style={type.body}>
            {fmt(t.invite.body, { who: p.invited_by ?? '—', type: t.share.types[p.resource_type], name: p.name ?? '' })}
          </Text>
          <Button
            label={t.invite.join}
            loading={accept.isPending}
            onPress={async () => {
              const res = await accept.mutateAsync(token);
              const path = res.resource_type === 'list' ? `/list/${res.resource_id}` : res.resource_type === 'recipe' ? `/recipe/${res.resource_id}` : '/';
              router.replace(path as never);
            }}
          />
          {accept.error ? <ErrorNote message={accept.error.message} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
