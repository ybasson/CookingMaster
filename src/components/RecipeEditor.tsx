import * as ImagePicker from 'expo-image-picker';
import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, type TextInputProps, View } from 'react-native';

import { ingredientsFromText, ingredientsToText, stepsFromText, stepsToText, useCoverUrl } from '@/data/recipes';
import { useI18n } from '@/i18n';
import type { OvenMode, RecipeDraft } from '@/lib/types';
import { colors, space, type } from '@/theme';

import { CloseIcon, PhotoIcon, PlusIcon } from './icons';
import { Button, ErrorNote, Field, Kicker, Photo, Rule, Screen, TopBar } from './ui';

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
      <Photo uri={local ? path : signed.data} height={64} width={64} />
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

  const photos = d.photos ?? [];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen footer={<Button label={t.common.save} onPress={save} loading={saving} disabled={!d.title.trim()} />}>
        <TopBar backLabel={backLabel} />
        <Kicker>{title}</Kicker>

        {/* Cover photo first: it makes the recipe feel like a recipe. */}
        {photos.length ? (
          <View style={{ gap: 8 }}>
            <Cover path={photos[0]} />
            <ScrollView horizontal contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
              {photos.map((p, i) => (
                <PhotoThumb key={p + i} path={p} onRemove={() => set('photos', photos.filter((_, j) => j !== i))} />
              ))}
              <AddPhotoTile onPress={addPhoto} label={t.editor.addPhoto} />
            </ScrollView>
          </View>
        ) : (
          <Pressable
            onPress={addPhoto}
            accessibilityRole="button"
            accessibilityLabel={t.editor.addPhoto}
            style={({ pressed }) => [
              { height: 170, backgroundColor: colors.wash, alignItems: 'center', justifyContent: 'center', gap: 8 },
              pressed && { opacity: 0.7 },
            ]}>
            <PhotoIcon size={28} color={colors.muted} />
            <Text style={[type.label, { color: colors.muted }]}>{t.editor.addPhoto}</Text>
          </Pressable>
        )}
        {existingPhotoCount ? <Text style={type.small}>{`+ ${existingPhotoCount}`}</Text> : null}

        <TextInput
          value={d.title}
          onChangeText={(v) => set('title', v)}
          placeholder={t.editor.titlePlaceholder}
          placeholderTextColor={colors.faint}
          multiline
          style={[type.h1, { padding: 0, paddingTop: 4 }]}
        />
        <TextInput
          value={d.description ?? ''}
          onChangeText={(v) => set('description', v || null)}
          placeholder={t.editor.descriptionPlaceholder}
          placeholderTextColor={colors.faint}
          multiline
          style={[type.body, { color: colors.muted, padding: 0, marginTop: -6 }]}
        />

        {uncertain.length ? (
          <View style={{ borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: 10 }}>
            <Text style={[type.small, { color: colors.ink }]}>{t.editor.lowConfidence}</Text>
            <Text style={[type.amount, { marginTop: 4 }]}>{uncertain.map((i) => i.raw).join(' · ')}</Text>
          </View>
        ) : null}

        {/* Quick facts as a 2x2 grid of number boxes. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.rule }}>
          <Stat label={t.editor.servings} value={String(d.servings)} onChange={(v) => set('servings', numOrNull(v) ?? 1)} />
          <Stat label={t.editor.totalMinutes} value={d.total_minutes?.toString() ?? ''} onChange={(v) => set('total_minutes', numOrNull(v))} />
          <Stat label={t.editor.ovenTemp} value={d.oven_temp_c?.toString() ?? ''} onChange={(v) => set('oven_temp_c', numOrNull(v))} />
          <Stat label={t.editor.ovenMinutes} value={d.oven_minutes?.toString() ?? ''} onChange={(v) => set('oven_minutes', numOrNull(v))} />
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

        <Section title={t.recipe.ingredients} hint={t.editor.ingredientsHint}>
          <BoxInput value={ingredientsText} onChangeText={setIngredientsText} placeholder={t.editor.ingredientsExample} minHeight={150} />
        </Section>
        <Section title={t.recipe.method} hint={t.editor.stepsHint}>
          <BoxInput value={stepsText} onChangeText={setStepsText} placeholder={t.editor.stepsExample} minHeight={180} />
        </Section>
        <Section title={t.editor.more}>
          <Field label={t.editor.tags} value={tagsText} onChangeText={setTagsText} autoCapitalize="none" placeholder={t.editor.tagsExample} />
          <Field label={t.editor.notes} multiline value={d.notes ?? ''} onChangeText={(v) => set('notes', v || null)} />
          <Field label={t.editor.sourceUrl} value={d.source_url ?? ''} onChangeText={(v) => set('source_url', v || null)} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
        </Section>
        {error ? <ErrorNote message={error} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Cover({ path }: { path: string }) {
  const local = !path.startsWith('imports/') && /^(file|content|ph|https?):/.test(path);
  const signed = useCoverUrl(local ? null : path);
  return <Photo uri={local ? path : signed.data} height={200} />;
}

function AddPhotoTile({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 64, height: 64, backgroundColor: colors.wash, alignItems: 'center', justifyContent: 'center' }}>
      <PlusIcon />
    </Pressable>
  );
}

function Stat({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ width: '50%', borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.rule, padding: space.md, gap: 2 }}>
      <Text style={[type.label, { fontSize: 10 }]} numberOfLines={1}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        placeholder="—"
        placeholderTextColor={colors.faint}
        style={[type.h2, { padding: 0 }]}
      />
    </View>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm, marginTop: space.md }}>
      <Text style={type.h2}>{title}</Text>
      <Rule strong />
      {hint ? <Text style={type.small}>{hint}</Text> : null}
      <View style={{ gap: space.md, marginTop: 4 }}>{children}</View>
    </View>
  );
}

function BoxInput({ minHeight, ...props }: TextInputProps & { minHeight: number }) {
  return (
    <TextInput
      multiline
      placeholderTextColor={colors.faint}
      {...props}
      style={[type.body, { backgroundColor: colors.wash, padding: space.md, minHeight, textAlignVertical: 'top', lineHeight: 24 }]}
    />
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
