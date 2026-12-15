import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloseIcon } from '@/components/icons';
import { Button, ErrorNote, Headline, Kicker, Photo, Rule, Screen, TextAction, TopBar } from '@/components/ui';
import { connectEbag, EbagNotLinkedError, searchEbag, useAddToEbagCart, useEbagMatches } from '@/data/ebag';
import { useList } from '@/data/lists';
import { fmt, useI18n } from '@/i18n';
import type { EbagMatch, EbagProduct } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';

interface Line extends EbagMatch {
  include: boolean;
}

const money = (n: number | null) => (n == null ? '' : `${n.toFixed(2)} €`);

interface SwapProps {
  listId: string;
  line: Line | null;
  onClose: () => void;
  onPick: (p: EbagProduct) => void;
}

function SwapSheet(props: SwapProps) {
  return (
    <Modal visible={!!props.line} animationType="slide" transparent onRequestClose={props.onClose}>
      {props.line ? <SwapContent key={props.line.item_id} {...props} line={props.line} /> : null}
    </Modal>
  );
}

function SwapContent({ listId, line, onClose, onPick }: SwapProps & { line: Line }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState(line.item_name);
  const [results, setResults] = useState<EbagProduct[] | null>(line.alternatives);
  const [busy, setBusy] = useState(false);

  async function search() {
    setBusy(true);
    try {
      setResults(await searchEbag(listId, query));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.paper, padding: space.lg, paddingBottom: insets.bottom + space.lg, gap: space.md, maxHeight: '80%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={type.h2}>{line.item_name}</Text>
          <Pressable onPress={onClose} accessibilityLabel={t.common.cancel} hitSlop={10}>
            <CloseIcon />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.ink, borderBottomWidth: 1, borderBottomColor: colors.rule }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={search}
            returnKeyType="search"
            placeholder={t.ebag.search}
            style={{ flex: 1, minHeight: 48, fontFamily: fonts.body, fontSize: 15, color: colors.ink }}
          />
          {busy ? <ActivityIndicator color={colors.ink} /> : <TextAction label={t.ebag.search} onPress={search} />}
        </View>
        <ScrollView style={{ flexGrow: 0 }}>
          {(results ?? []).map((p) => (
            <Pressable
              key={p.id}
              onPress={() => onPick(p)}
              accessibilityRole="button"
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
              <Photo uri={p.image_url} height={48} width={48} />
              <View style={{ flex: 1 }}>
                <Text style={type.body} numberOfLines={2}>{p.name}</Text>
                {p.unit_label ? <Text style={type.small}>{p.unit_label}</Text> : null}
              </View>
              <Text style={type.amount}>{money(p.price)}</Text>
            </Pressable>
          ))}
          {results && !results.length ? <Text style={type.small}>{t.ebag.noMatch}</Text> : null}
        </ScrollView>
      </View>
    </>
  );
}

export default function SendToEbag() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const list = useList(id);
  const matches = useEbagMatches(id, true);
  const addToCart = useAddToEbagCart(id);
  const [overrides, setOverrides] = useState<Record<string, Partial<Line>>>({});
  const [swap, setSwap] = useState<Line | null>(null);
  const [result, setResult] = useState<{ added: number; cart_url: string } | null>(null);

  const lines: Line[] = (matches.data ?? []).map((m) => ({ ...m, include: !!m.product, ...overrides[m.item_id] }));

  const notLinked = matches.error instanceof EbagNotLinkedError;
  const chosen = lines.filter((l) => l.include && l.product);
  const total = chosen.reduce((sum, l) => sum + (l.product!.price ?? 0) * l.quantity, 0);

  function update(itemId: string, patch: Partial<Line>) {
    setOverrides((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }));
  }

  if (notLinked) {
    return (
      <Screen>
        <TopBar backLabel={list.data?.name ?? t.tabs.lists} />
        <Headline before={t.ebag.title} accent={t.ebag.titleAccent} />
        <Rule strong />
        <Text style={type.body}>{t.ebag.connectHint}</Text>
        <Button
          label={t.ebag.connect}
          onPress={async () => {
            if (await connectEbag()) matches.refetch();
          }}
        />
      </Screen>
    );
  }

  if (result) {
    return (
      <Screen>
        <TopBar backLabel={list.data?.name ?? t.tabs.lists} />
        <Kicker>{fmt(t.ebag.addAll, { count: result.added })}</Kicker>
        <Headline before={t.ebag.added} />
        <Rule strong />
        <Button label={t.ebag.openEbag} onPress={() => Linking.openURL(result.cart_url)} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        lines.length ? (
          <Button
            label={addToCart.isPending ? t.ebag.adding : fmt(t.ebag.addAll, { count: chosen.length })}
            disabled={!chosen.length}
            loading={addToCart.isPending}
            onPress={async () => {
              const res = await addToCart.mutateAsync(
                chosen.map((l) => ({ item_id: l.item_id, normalized_name: l.normalized_name, product: l.product!, quantity: l.quantity })),
              );
              setResult(res);
            }}
          />
        ) : null
      }>
      <TopBar backLabel={list.data?.name ?? t.tabs.lists} />
      <Headline before={t.ebag.title} accent={t.ebag.titleAccent} />
      <View>
        <Rule strong />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
          <Text style={type.label}>{t.ebag.total}</Text>
          <Text style={[type.h3, { color: colors.accent }]}>{money(total)}</Text>
        </View>
        <Rule />
      </View>

      {matches.isLoading ? (
        <View style={{ gap: space.sm, paddingVertical: space.lg }}>
          <ActivityIndicator color={colors.accent} />
          <Text style={type.small}>{t.ebag.matching}</Text>
        </View>
      ) : null}
      {matches.error && !notLinked ? <ErrorNote message={matches.error.message} onRetry={() => matches.refetch()} retryLabel={t.common.retry} /> : null}
      {addToCart.error ? <ErrorNote message={addToCart.error.message} /> : null}

      {lines.map((l) => (
        <View
          key={l.item_id}
          style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.ruleLight, opacity: l.include ? 1 : 0.45 }}>
          <Photo uri={l.product?.image_url} height={56} width={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.label}>{l.remembered ? `${l.item_name} · ${t.ebag.remembered}` : l.item_name}</Text>
            <Text style={type.body} numberOfLines={2}>{l.product?.name ?? t.ebag.noMatch}</Text>
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
              <TextAction label={t.ebag.swap} onPress={() => setSwap(l)} />
              <TextAction label={l.include ? t.ebag.skip : t.ebag.include} onPress={() => update(l.item_id, { include: !l.include })} />
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Text style={type.amount}>{money(l.product?.price ?? null)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {(['−', '+'] as const).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => update(l.item_id, { quantity: Math.max(1, l.quantity + (s === '+' ? 1 : -1)) })}
                  accessibilityLabel={s === '+' ? 'More' : 'Less'}
                  hitSlop={6}
                  style={{ width: 26, height: 26, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.bodySemi }}>{s}</Text>
                </Pressable>
              ))}
              <Text style={[type.body, { minWidth: 18, textAlign: 'center' }]}>{l.quantity}</Text>
            </View>
          </View>
        </View>
      ))}

      <SwapSheet
        listId={id}
        line={swap}
        onClose={() => setSwap(null)}
        onPick={(p) => {
          if (swap) update(swap.item_id, { product: p, include: true, remembered: false });
          setSwap(null);
        }}
      />
    </Screen>
  );
}
