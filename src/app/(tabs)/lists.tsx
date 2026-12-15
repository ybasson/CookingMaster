import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, Button, ErrorNote, Field, Headline, Kicker, Loading, Rule } from '@/components/ui';
import { useUserId } from '@/data/auth';
import { ListSummary, useCreateList, useLists } from '@/data/lists';
import { useMembers } from '@/data/sharing';
import { fmt, useI18n } from '@/i18n';
import { colors, space, type } from '@/theme';

function ListRow({ list, mine }: { list: ListSummary; mine: boolean }) {
  const { t } = useI18n();
  const members = useMembers('list', list.id);
  const people = members.data ?? [];
  return (
    <Link href={`/list/${list.id}`} asChild>
      <Pressable
        accessibilityRole="link"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
        <View style={{ flex: 1, gap: 2 }}>
          {!mine || people.length > 1 ? <Kicker>{t.lists.shared}</Kicker> : null}
          <Text style={type.h2}>{list.name}</Text>
          <Text style={[type.amount, { color: colors.muted }]}>{fmt(t.lists.items, { count: list.open_count })}</Text>
        </View>
        {people.length > 1 ? (
          <View style={{ flexDirection: 'row' }}>
            {people.slice(0, 3).map((m, i) => (
              <Avatar key={m.user_id} name={m.display_name} index={i} />
            ))}
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}

export default function ListsScreen() {
  const { t } = useI18n();
  const userId = useUserId();
  const lists = useLists();
  const create = useCreateList();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 60, gap: space.md }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={lists.isRefetching} onRefresh={() => void lists.refetch()} />}>
        <View style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}>
          <Kicker color={colors.muted}>{t.lists.kicker}</Kicker>
        </View>
        <Headline before={t.lists.title1} accent={t.lists.titleAccent} />
        <Rule strong />
        {lists.isLoading ? <Loading /> : null}
        {lists.error ? <ErrorNote message={t.common.error} onRetry={() => lists.refetch()} retryLabel={t.common.retry} /> : null}
        {lists.data && !lists.data.length ? <Text style={[type.body, { color: colors.muted }]}>{t.lists.empty}</Text> : null}
        <View>
          {(lists.data ?? []).map((l) => (
            <ListRow key={l.id} list={l} mine={l.owner_id === userId} />
          ))}
        </View>
        {adding ? (
          <View style={{ gap: space.sm }}>
            <Field autoFocus placeholder={t.lists.newListName} value={name} onChangeText={setName} onSubmitEditing={() => name.trim() && create.mutate(name.trim(), { onSuccess: () => { setName(''); setAdding(false); } })} />
            <Button
              label={t.lists.newList}
              disabled={!name.trim()}
              loading={create.isPending}
              onPress={() => create.mutate(name.trim(), { onSuccess: () => { setName(''); setAdding(false); } })}
            />
          </View>
        ) : (
          <Button label={`+ ${t.lists.newList}`} variant="secondary" onPress={() => setAdding(true)} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
