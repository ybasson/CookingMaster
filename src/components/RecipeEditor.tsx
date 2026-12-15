import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { ingredientsFromText, ingredientsToText, stepsFromText, stepsToText, useCoverUrl } from '@/data/recipes';
import { useI18n } from '@/i18n';
import type { OvenMode, RecipeDraft } from '@/lib/types';
import { colors, space, type } from '@/theme';

import { CloseIcon, PlusIcon } from './icons';
import { Button, ErrorNote, Field, Headline, Kicker, Photo, Rule, Screen, TopBar } from './ui';

const OVEN_MODES: OvenMode[] = ['fan', 'top_bottom', 'conventional', 'grill', 'bottom'];

const numOrNull = (v: string) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};

function PhotoThumb({ path, onRemove }: { path: string; onRemove: () => void }) {
  const local = !path.startsWith('imports/') && /^(file|content|ph|https?):/.test(path);
  const signed = useCoverUrl(local ? null : path);
  return (
    <View>
      <Photo uri={local ? path : signed.data} height={84} width={84} />
      <Pressable
        onPress={onRemove}
        accessibilityLabel="Remove photo"
        hitSlop={8}
        style={{ position: 'absolute', top: 4, right: 4, backgroundColor: colors.paper, padding: 2 }}>
        <CloseIcon size={14} />
      </Pressable>
    </View>
  );
}

/**
 * Create, edit and import-review share this form. Ingredients and steps are
 * edited as plain text (one per line) and parsed on save, which is quick to
 * type on a phone and easy to fix after an AI import.
 */
export function RecipeEditor({
  initial,
  title,
  backLabel,
  onSave,
  saving,
  error,
  existingPhotoCount = 0,
}: {
  initial: RecipeDraft;
  title: string;
  backLabel: string;
  onSave: (draft: RecipeDraft) => void;
  saving: boolean;
  error?: string | null;
  existingPhotoCount?: number;
}) {
  const { t } = useI18n();
  const [d, setD] = useState<RecipeDraft>(initial);
  const [ingredientsText, setIngredientsText] = useState(ingredientsToText(initial.ingredients));
  const [stepsText, setStepsText] = useState(stepsToText(initial.steps));
  const [tagsText, setTagsText] = useState(initial.tags.join(', '));
  const uncertain = initial.ingredients.filter((i) => i.uncertain);

  const set = <K extends keyof RecipeDraft>(k: K, v: RecipeDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  async function addPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true });
    if (!res.canceled) set('photos', [...(d.photos ?? []), ...res.assets.map((a) => a.uri)]);
  }

  function save() {
    onSave({
      ...d,
      title: d.title.trim(),
      ingredients: ingredientsFromText(ingredientsText, initial.ingredients),
      steps: stepsFromText(stepsText).map((s) => {
        // Keep AI-detected timers for steps the user didn't change.
        const prev = initial.steps.find((p) => p.text === s.text);
        return prev ? { ...s, timer_minutes: prev.timer_minutes ?? s.timer_minutes } : s;
      }),
      tags: tagsText.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen footer={<Button label={t.common.save} onPress={save} loading={saving} disabled={!d.title.trim()} />}>
        <TopBar backLabel={backLabel} />
        <Headline size="h1" before={title} />
        {uncertain.length ? (
          <View style={{ borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: 10 }}>
            <Text style={[type.small, { color: colors.ink }]}>{t.editor.lowConfidence}</Text>
            <Text style={[type.amount, { marginTop: 4 }]}>{uncertain.map((i) => i.raw).join(' · ')}</Text>
          </View>
        ) : null}

        <Field label={t.editor.title} value={d.title} onChangeText={(v) => set('title', v)} />
        <Field label={t.editor.description} value={d.description ?? ''} onChangeText={(v) => set('description', v || null)} />

        <View style={{ gap: 8 }}>
          <Kicker color={colors.muted}>{t.editor.photos}</Kicker>
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {(d.photos ?? []).map((p, i) => (
              <PhotoThumb key={p + i} path={p} onRemove={() => set('photos', (d.photos ?? []).filter((_, j) => j !== i))} />
            ))}
            <Pressable
              onPress={addPhoto}
              accessibilityRole="button"
              accessibilityLabel={t.editor.addPhoto}
              style={{ width: 84, height: 84, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
              <PlusIcon />
            </Pressable>
          </ScrollView>
          {existingPhotoCount ? <Text style={type.small}>{`+ ${existingPhotoCount}`}</Text> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label={t.editor.servings} keyboardType="number-pad" value={String(d.servings)} onChangeText={(v) => set('servings', numOrNull(v) ?? 1)} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t.editor.totalMinutes} keyboardType="number-pad" value={d.total_minutes?.toString() ?? ''} onChangeText={(v) => set('total_minutes', numOrNull(v))} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label={t.editor.ovenTemp} keyboardType="number-pad" value={d.oven_temp_c?.toString() ?? ''} onChangeText={(v) => set('oven_temp_c', numOrNull(v))} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t.editor.ovenMinutes} keyboardType="number-pad" value={d.oven_minutes?.toString() ?? ''} onChangeText={(v) => set('oven_minutes', numOrNull(v))} />
          </View>
        </View>
        {d.oven_temp_c ? (
          <View style={{ gap: 6 }}>
            <Text style={type.label}>{t.editor.ovenMode}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {OVEN_MODES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => set('oven_mode', d.oven_mode === m ? null : m)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: d.oven_mode === m }}
                  style={{ borderWidth: 1, borderColor: colors.ink, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: d.oven_mode === m ? colors.ink : colors.paper }}>
                  <Text style={[type.label, { color: d.oven_mode === m ? colors.paper : colors.ink }]}>{t.recipe.ovenModes[m]}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Rule />
        <Field label={t.recipe.ingredients} placeholder={t.editor.ingredientsHint} multiline value={ingredientsText} onChangeText={setIngredientsText} />
        <Field label={t.recipe.method} placeholder={t.editor.stepsHint} multiline value={stepsText} onChangeText={setStepsText} />
        <Field label={t.editor.tags} value={tagsText} onChangeText={setTagsText} autoCapitalize="none" />
        <Field label={t.editor.notes} multiline value={d.notes ?? ''} onChangeText={(v) => set('notes', v || null)} />
        <Field label={t.editor.sourceUrl} value={d.source_url ?? ''} onChangeText={(v) => set('source_url', v || null)} autoCapitalize="none" keyboardType="url" />
        {error ? <ErrorNote message={error} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

export const emptyDraft = (): RecipeDraft => ({
  title: '',
  description: null,
  servings: 4,
  total_minutes: null,
  oven_temp_c: null,
  oven_mode: null,
  oven_minutes: null,
  source_url: null,
  source_type: 'manual',
  ingredients: [],
  steps: [],
  notes: null,
  tags: [],
  photos: [],
});
