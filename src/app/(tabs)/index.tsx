import { Link, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlusIcon, SearchIcon } from '@/components/icons';
import { ErrorNote, Headline, Kicker, Loading, Photo, Rule, Segmented, SquareButton } from '@/components/ui';
import { useUserId } from '@/data/auth';
import { useCoverUrl, useRecipes } from '@/data/recipes';
import { useSharedWithMe } from '@/data/sharing';
import { useI18n } from '@/i18n';
import type { Recipe } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';

function Hero({ recipe }: { recipe: Recipe }) {
  const { t } = useI18n();
  const cover = useCoverUrl(recipe.cover_path);
  const meta = [recipe.tags[0], recipe.total_minutes ? `${recipe.total_minutes} ${t.common.min}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link href={`/recipe/${recipe.id}`} asChild>
      <Pressable accessibilityRole="link" style={{ gap: 14 }}>
        <Photo uri={cover.data} height={230} label={recipe.title} />
        <View style={{ gap: 4 }}>
          {meta ? <Kicker>{meta}</Kicker> : null}
          <Text style={[type.h2, { fontSize: 26, lineHeight: 30 }]}>{recipe.title}</Text>
          {recipe.description ? (
            <Text style={[type.small, { fontSize: 14, lineHeight: 20 }]} numberOfLines={2}>
              {recipe.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

function Row({ recipe, n }: { recipe: Recipe; n: number }) {
  const { t } = useI18n();
  const cover = useCoverUrl(recipe.cover_path);
  const meta = [recipe.total_minutes ? `${recipe.total_minutes} ${t.common.min}` : null, t.recipes.fromSource[recipe.source_type]]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link href={`/recipe/${recipe.id}`} asChild>
      <Pressable
        accessibilityRole="link"
        style={{ borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: 12, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Text style={[type.italic, { fontSize: 22, width: 30 }]}>{String(n).padStart(2, '0')}</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>{recipe.title}</Text>
          <Text style={[type.small, { fontSize: 12 }]}>{meta}</Text>
        </View>
        <Photo uri={cover.data} height={56} width={56} />
      </Pressable>
    </Link>
  );
}

export default function RecipesScreen() {
  const { t } = useI18n();
  const userId = useUserId();
  const recipes = useRecipes();
  const shared = useSharedWithMe(userId);
  const [filter, setFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes.data ?? []) for (const tag of r.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tag]) => tag);
  }, [recipes.data]);

  const visible = useMemo(() => {
    let list = recipes.data ?? [];
    if (filter === 'shared') list = list.filter((r) => r.owner_id !== userId);
    else if (filter !== 'all') list = list.filter((r) => r.tags.includes(filter));
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          r.ingredients.some((i) => i.name.toLowerCase().includes(q)),
      );
    }
    return list;
  }, [recipes.data, filter, query, userId]);

  const hasShared = (recipes.data ?? []).some((r) => r.owner_id !== userId) || (shared.data?.length ?? 0) > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120, gap: space.md }}
        refreshControl={<RefreshControl refreshing={recipes.isRefetching} onRefresh={() => void recipes.refetch()} />}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, marginTop: 8 }}>
          <Kicker color={colors.muted}>{t.recipes.kicker}</Kicker>
          <Pressable onPress={() => setSearching((s) => !s)} accessibilityLabel={t.recipes.search} hitSlop={10}>
            <SearchIcon />
          </Pressable>
        </View>
        <Headline before={t.recipes.title1} accent={t.recipes.titleAccent} after={t.recipes.title2} />
        {searching ? (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={t.recipes.search}
            placeholderTextColor={colors.faint}
            style={{ fontFamily: fonts.body, fontSize: 15, minHeight: 44, color: colors.ink }}
          />
        ) : null}
        <View>
          <Rule strong />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t.recipes.all },
                ...(hasShared ? [{ value: 'shared', label: t.recipes.shared }] : []),
                ...tags.map((tag) => ({ value: tag, label: tag })),
              ]}
            />
          </ScrollView>
          <Rule />
        </View>

        {recipes.isLoading ? <Loading /> : null}
        {recipes.error ? <ErrorNote message={t.common.error} onRetry={() => recipes.refetch()} retryLabel={t.common.retry} /> : null}
        {recipes.data && !visible.length ? (
          <Text style={[type.body, { color: colors.muted, marginTop: space.lg }]}>{t.recipes.empty}</Text>
        ) : null}
        {visible[0] ? <Hero recipe={visible[0]} /> : null}
        {visible.slice(1).map((r, i) => (
          <Row key={r.id} recipe={r} n={i + 2} />
        ))}
      </ScrollView>
      <View style={{ position: 'absolute', right: space.lg, bottom: 20 + 0 }}>
        <SquareButton dark label={t.importer.title + ' ' + t.importer.titleAccent} onPress={() => router.push('/import')}>
          <PlusIcon color={colors.paper} size={24} />
        </SquareButton>
      </View>
    </SafeAreaView>
  );
}
