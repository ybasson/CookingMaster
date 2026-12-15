import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { MicIcon } from '@/components/icons';
import { ListPicker } from '@/components/ListPicker';
import {
  Button,
  Checkbox,
  ErrorNote,
  Headline,
  Kicker,
  Loading,
  Photo,
  Rule,
  Screen,
  Segmented,
  SquareButton,
  TextAction,
  TopBar,
} from '@/components/ui';
import { useUserId } from '@/data/auth';
import { newItemFromIngredient, useAddItemsToAnyList, useLists } from '@/data/lists';
import { useDeleteRecipe, useRecipe, useRecipePhotos, useUpdateNotes } from '@/data/recipes';
import { fmt, useI18n } from '@/i18n';
import { formatAmount, scaleQuantity } from '@/lib/ingredients';
import { isRtlText, rtlText } from '@/lib/rtl';
import { colors, fonts, space, type } from '@/theme';

function Stat({ label, value, accent, first }: { label: string; value: string; accent?: boolean; first?: boolean }) {
  return (
    <View style={{ flex: 1, paddingVertical: 10, paddingLeft: first ? 0 : 12, borderLeftWidth: first ? 0 : 1, borderLeftColor: colors.rule }}>
      <Text style={[type.label, { fontSize: 10 }]}>{label}</Text>
      <Text style={[type.h3, { fontSize: 20, lineHeight: 26 }, accent && { color: colors.accent }]}>{value}</Text>
    </View>
  );
}

export default function RecipeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useI18n();
  const userId = useUserId();
  const recipe = useRecipe(id);
  const photos = useRecipePhotos(id);
  const lists = useLists();
  const addItems = useAddItemsToAnyList();
  const del = useDeleteRecipe();
  const saveNotes = useUpdateNotes(id);
  const { width } = useWindowDimensions();

  const [tab, setTab] = useState<'ingredients' | 'method' | 'notes'>('ingredients');
  const [servings, setServings] = useState<number | null>(null);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [picker, setPicker] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  const r = recipe.data;
  const serves = servings ?? r?.servings ?? 4;
  const rtl = isRtlText(`${r?.title ?? ''} ${r?.ingredients.map((i) => i.name).join(' ') ?? ''}`);
  const scale = r ? serves / r.servings : 1;
  const selectedCount = r ? r.ingredients.length - skipped.size : 0;
  const defaultList = lists.data?.[0];

  const sections = useMemo(() => {
    const out: { title: string | null; items: { i: number }[] }[] = [];
    r?.ingredients.forEach((ing, i) => {
      const title = ing.section ?? null;
      if (!out.length || out[out.length - 1].title !== title) out.push({ title, items: [] });
      out[out.length - 1].items.push({ i });
    });
    return out;
  }, [r]);

  if (recipe.isLoading) return <Loading />;
  if (!r) return <Screen><TopBar backLabel={t.tabs.recipes} /><ErrorNote message={t.common.error} /></Screen>;

  const isOwner = r.owner_id === userId;
  const ovenValue = r.oven_temp_c
    ? `${r.oven_temp_c}°${r.oven_mode === 'fan' ? ` ${t.recipe.ovenModes.fan}` : ''}`
    : '—';
  const time = r.total_minutes ? `${r.total_minutes} ${t.common.min}` : '—';
  const kicker = [r.tags[0], t.recipes.fromSource[r.source_type]].filter(Boolean).join(' · ');
  const [firstWord, ...rest] = r.title.split(' ');

  async function addTo(listId: string, listName: string) {
    if (!r) return;
    setPicker(false);
    const items = r.ingredients
      .filter((_, i) => !skipped.has(i))
      .map((ing) => newItemFromIngredient(ing, scale, r.id));
    await addItems.mutateAsync({ listId, items });
    setToast(fmt(t.recipe.added, { list: listName }));
  }

  function confirmDelete() {
    Alert.alert(t.recipe.deleteConfirm, undefined, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await del.mutateAsync(r!.id);
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen
      footer={
        <>
          {toast ? (
            <View style={{ backgroundColor: colors.ink, padding: 12 }}>
              <Text style={[type.body, { color: colors.paper }]}>{toast}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SquareButton label={t.recipe.cook} onPress={() => router.push(`/recipe/${r.id}/cook?servings=${serves}`)}>
              <MicIcon />
            </SquareButton>
            <Button
              style={{ flex: 1 }}
              label={
                selectedCount
                  ? fmt(t.recipe.addToList, { count: selectedCount, list: defaultList?.name ?? t.tabs.lists.toLowerCase() })
                  : t.recipe.addToListNone
              }
              disabled={!selectedCount}
              loading={addItems.isPending}
              onPress={() => setPicker(true)}
            />
          </View>
        </>
      }>
      <TopBar
        backLabel={t.tabs.recipes}
        right={
          <>
            <TextAction label={t.common.edit} onPress={() => router.push(`/recipe/${r.id}/edit`)} />
            <TextAction
              label={t.common.share}
              onPress={() => router.push({ pathname: '/share', params: { type: 'recipe', id: r.id, name: r.title } })}
            />
            {isOwner ? <TextAction label={t.common.delete} color={colors.danger} onPress={confirmDelete} /> : null}
          </>
        }
      />
      {kicker ? <Kicker>{kicker}</Kicker> : null}
      {rest.length ? (
        <Headline style={rtl && rtlText} size="h1" before={firstWord} accent={rest.length > 1 ? rest[0] : undefined} after={rest.length > 1 ? rest.slice(1).join(' ') : rest[0]} accentColor={colors.ink} />
      ) : (
        <Headline style={rtl && rtlText} size="h1" before={r.title} />
      )}

      {photos.data?.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }}>
          {photos.data.map((p) => (
            <View key={p.id} style={{ width, paddingHorizontal: space.lg }}>
              <Photo uri={p.url} height={220} />
            </View>
          ))}
        </ScrollView>
      ) : null}
      {r.description ? <Text style={[type.body, { color: colors.muted }, rtl && rtlText]}>{r.description}</Text> : null}

      <View>
        <Rule strong />
        <View style={{ flexDirection: 'row' }}>
          <Stat first label={t.recipe.time} value={time} />
          <Stat label={t.recipe.oven} value={ovenValue} accent={!!r.oven_temp_c} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: colors.rule }}>
            <View>
              <Text style={[type.label, { fontSize: 10 }]}>{t.recipe.serves}</Text>
              <Text style={[type.h3, { fontSize: 20, lineHeight: 26 }]}>{serves}</Text>
            </View>
            <View style={{ gap: 2 }}>
              {(['+', '−'] as const).map((s) => (
                <Pressable
                  key={s}
                  accessibilityLabel={s === '+' ? 'More servings' : 'Fewer servings'}
                  onPress={() => setServings(Math.max(1, serves + (s === '+' ? 1 : -1)))}
                  hitSlop={6}
                  style={{ width: 28, height: 22, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13 }}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
        <Rule />
      </View>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'ingredients', label: t.recipe.ingredients },
          { value: 'method', label: `${t.recipe.method} (${r.steps.length})` },
          { value: 'notes', label: t.recipe.notes },
        ]}
      />

      {tab === 'ingredients'
        ? sections.map((s, si) => (
            <View key={si}>
              {s.title ? <Text style={[type.label, { marginTop: 8, marginBottom: 2 }, rtl && rtlText]}>{s.title}</Text> : null}
              {s.items.map(({ i }) => {
                const ing = r.ingredients[i];
                const on = !skipped.has(i);
                const amount = formatAmount(scaleQuantity(ing.quantity, r.servings, serves), ing.unit, lang);
                return (
                  <Pressable
                    key={i}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() =>
                      setSkipped((prev) => {
                        const next = new Set(prev);
                        if (next.has(i)) next.delete(i);
                        else next.add(i);
                        return next;
                      })
                    }
                    style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                    <Checkbox checked={on} />
                    <Text style={[type.amount, { width: 64 }, rtl && { textAlign: 'right' }, !on && { color: colors.faint }]}>{amount}</Text>
                    <Text style={[type.body, { flex: 1 }, rtl && rtlText, !on && { color: colors.faint }]}>{ing.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))
        : null}

      {tab === 'method'
        ? r.steps.map((s, i) => (
            <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 14, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.ruleLight }}>
              <Text style={[type.italic, { fontSize: 22, width: 30 }]}>{i + 1}</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[type.body, rtl && rtlText]}>{s.text}</Text>
                {s.timer_minutes ? <Text style={[type.label, { color: colors.accent }, rtl && { textAlign: 'right' }]}>{`${t.cook.timer} · ${s.timer_minutes} ${t.common.min}`}</Text> : null}
              </View>
            </View>
          ))
        : null}

      {tab === 'notes' ? (
        <View style={{ gap: space.sm }}>
          <TextInput
            multiline
            value={notes ?? r.notes ?? ''}
            onChangeText={setNotes}
            onBlur={() => notes !== null && notes !== r.notes && saveNotes.mutate(notes)}
            placeholder={t.recipe.noNotes}
            placeholderTextColor={colors.faint}
            style={[type.body, { minHeight: 120, textAlignVertical: 'top', fontFamily: fonts.body }]}
          />
          {r.source_url ? (
            <TextAction label={`${t.recipe.source} ↗`} onPress={() => WebBrowser.openBrowserAsync(r.source_url!)} color={colors.accent} />
          ) : null}
        </View>
      ) : null}

      <ListPicker visible={picker} onClose={() => setPicker(false)} onPick={addTo} />
    </Screen>
  );
}
