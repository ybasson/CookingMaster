import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { TrashIcon } from '@/components/icons';
import { Avatar, Button, Checkbox, Headline, Kicker, Loading, Rule, Screen, TextAction, TopBar } from '@/components/ui';
import { useUserId } from '@/data/auth';
import {
  newItemFromText,
  useAddItems,
  useClearChecked,
  useDeleteItem,
  useDeleteList,
  useList,
  useListItems,
  useToggleItem,
} from '@/data/lists';
import { useRecipes } from '@/data/recipes';
import { useMembers } from '@/data/sharing';
import { fmt, useI18n } from '@/i18n';
import { AISLE_ORDER, formatAmount, type Aisle } from '@/lib/ingredients';
import type { ListItem } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';

export default function ListDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useI18n();
  const userId = useUserId();
  const list = useList(id);
  const items = useListItems(id);
  const members = useMembers('list', id);
  const recipes = useRecipes();
  const add = useAddItems(id);
  const toggle = useToggleItem(id);
  const remove = useDeleteItem(id);
  const clear = useClearChecked(id);
  const delList = useDeleteList();
  const [text, setText] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  const names = useMemo(() => new Map((members.data ?? []).map((m) => [m.user_id, m.display_name ?? '?'])), [members.data]);
  const recipeTitles = useMemo(() => new Map((recipes.data ?? []).map((r) => [r.id, r.title])), [recipes.data]);

  const groups = useMemo(() => {
    const open = (items.data ?? []).filter((i) => !i.checked);
    const done = (items.data ?? []).filter((i) => i.checked);
    const byAisle = new Map<Aisle, ListItem[]>();
    for (const i of open) {
      const a = (AISLE_ORDER.includes(i.aisle) ? i.aisle : 'other') as Aisle;
      byAisle.set(a, [...(byAisle.get(a) ?? []), i]);
    }
    return { aisles: AISLE_ORDER.filter((a) => byAisle.has(a)).map((a) => ({ aisle: a, items: byAisle.get(a)! })), done };
  }, [items.data]);

  if (!list.data) return <Loading />;
  const total = items.data?.length ?? 0;
  const doneCount = groups.done.length;
  const isOwner = list.data.owner_id === userId;
  const others = (members.data ?? []).filter((m) => m.user_id !== userId);
  const recent = (items.data ?? [])
    .filter((i) => i.added_by && i.added_by !== userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  function submit() {
    const lines = text.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return;
    add.mutate(lines.map(newItemFromText));
    setText('');
    input.current?.focus();
  }

  function Item({ item }: { item: ListItem }) {
    const amount = formatAmount(item.quantity, item.unit, lang);
    const who = item.added_by && item.added_by !== userId ? names.get(item.added_by) : null;
    const forRecipe = item.from_recipe_id ? recipeTitles.get(item.from_recipe_id) : null;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
        <Pressable
          onPress={() => toggle.mutate({ id: item.id, checked: !item.checked })}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.checked }}
          accessibilityLabel={item.name}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}
          hitSlop={4}>
          <Checkbox checked={item.checked} />
          <Text style={[type.body, { flex: 1 }, item.checked && { color: colors.faint, textDecorationLine: 'line-through' }]}>
            {item.name}
            {forRecipe ? <Text style={[type.italic, { color: colors.muted }]}>{`  ${fmt(t.lists.forRecipe, { recipe: forRecipe })}`}</Text> : null}
          </Text>
          {who && !amount ? (
            <Text style={[type.label, { fontSize: 10 }]}>{fmt(t.lists.addedBy, { name: who })}</Text>
          ) : (
            <Text style={[type.amount, item.checked && { color: colors.faint }]}>{amount}</Text>
          )}
        </Pressable>
        <Pressable onPress={() => remove.mutate(item.id)} accessibilityLabel={t.common.delete} hitSlop={8}>
          <TrashIcon />
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        footer={
          <>
            <Button label={t.lists.sendToEbag} disabled={!total || doneCount === total} onPress={() => router.push(`/list/${id}/ebag`)} />
            <Button label={t.lists.orderNow} variant="secondary" disabled onPress={() => {}} />
          </>
        }>
        <TopBar
          backLabel={t.tabs.lists}
          right={
            <Pressable
              onPress={() => router.push({ pathname: '/share', params: { type: 'list', id, name: list.data!.name } })}
              accessibilityRole="button"
              accessibilityLabel={t.common.share}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
              {(members.data ?? []).length > 1 ? (
                <View style={{ flexDirection: 'row' }}>
                  {(members.data ?? []).slice(0, 3).map((m, i) => (
                    <Avatar key={m.user_id} name={m.display_name} index={i} />
                  ))}
                </View>
              ) : null}
              <Text style={[type.label, { color: colors.ink, fontSize: 12 }]}>{t.common.share}</Text>
            </Pressable>
          }
        />
        {recent ? (
          <Kicker>{`${t.lists.shared} · ${fmt(t.lists.addedBy, { name: names.get(recent.added_by!) ?? '' })}`}</Kicker>
        ) : others.length ? (
          <Kicker>{t.lists.shared}</Kicker>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Headline before={list.data.name} />
          </View>
          <Text style={[type.italic, { color: colors.muted, fontSize: 18 }]}>{fmt(t.lists.ofCount, { done: doneCount, total })}</Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderTopWidth: 1, borderTopColor: colors.ink, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
          <Text style={[type.h2, { color: colors.accent, fontFamily: fonts.displayMedium }]}>+</Text>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder={t.lists.addItem}
            placeholderTextColor={colors.faint}
            style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, minHeight: 44 }}
          />
        </View>

        {items.isLoading ? <Loading /> : null}
        {groups.aisles.map((g) => (
          <View key={g.aisle}>
            <Text style={[type.label, { marginBottom: 2 }]}>{t.lists.aisles[g.aisle]}</Text>
            {g.items.map((i) => (
              <Item key={i.id} item={i} />
            ))}
          </View>
        ))}
        {groups.done.length ? (
          <View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={type.label}>{`✓ ${doneCount}`}</Text>
              <TextAction label={t.lists.clearChecked} onPress={() => clear.mutate()} />
            </View>
            {groups.done.map((i) => (
              <Item key={i.id} item={i} />
            ))}
          </View>
        ) : null}

        {isOwner ? (
          <View style={{ marginTop: space.lg }}>
            <Rule />
            <TextAction
              label={t.common.delete}
              color={colors.danger}
              onPress={() =>
                Alert.alert(t.lists.deleteConfirm, undefined, [
                  { text: t.common.cancel, style: 'cancel' },
                  { text: t.common.delete, style: 'destructive', onPress: () => delList.mutate(id, { onSuccess: () => router.back() }) },
                ])
              }
            />
          </View>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
