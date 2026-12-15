import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { CameraIcon, CloseIcon, LinkIcon, PenIcon, PhotoIcon, TextIcon } from '@/components/icons';
import { Button, ErrorNote, Field, Headline, Rule, Screen, TextAction } from '@/components/ui';
import { useUserId } from '@/data/auth';
import { useImportJob, useStartImport } from '@/data/imports';
import { useI18n } from '@/i18n';
import { colors, fonts, space, type } from '@/theme';

/** Big square-ish tile for the photo options. */
function Tile({ icon, title, onPress }: { icon: ReactNode; title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        { flex: 1, backgroundColor: colors.wash, padding: space.md, paddingVertical: space.lg, gap: space.md, minHeight: 118, justifyContent: 'space-between' },
        pressed && { opacity: 0.7 },
      ]}>
      {icon}
      <Text style={type.h3}>{title}</Text>
    </Pressable>
  );
}

/** Plain row for the less common options. */
function Row({ icon, title, onPress }: { icon: ReactNode; title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        { flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.ruleLight },
        pressed && { opacity: 0.6 },
      ]}>
      {icon}
      <Text style={[type.body, { flex: 1, fontFamily: fonts.bodyMedium }]}>{title}</Text>
      <Text style={[type.body, { color: colors.faint }]}>›</Text>
    </Pressable>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <Text style={[type.label, { marginTop: space.xl, marginBottom: space.sm }]}>{children}</Text>;
}

/** Import sheet. Also opened with ?url=… when a link is shared to the app. */
export default function ImportScreen() {
  const { url: sharedUrl, images: sharedImages, text: sharedText } = useLocalSearchParams<{ url?: string; images?: string; text?: string }>();
  const { t } = useI18n();
  const userId = useUserId();
  const start = useStartImport(userId);
  const [mode, setMode] = useState<'menu' | 'text'>(sharedText ? 'text' : 'menu');
  const [link, setLink] = useState(sharedUrl ?? '');
  const [text, setText] = useState(sharedText ?? '');
  const [jobId, setJobId] = useState<string>();
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const job = useImportJob(jobId);

  // A link on the clipboard is probably what the user wants to import.
  useEffect(() => {
    if (mode !== 'menu' || link) return;
    Clipboard.getStringAsync().then((s) => {
      if (/^https?:\/\/\S+$/.test(s.trim())) setLink(s.trim());
    });
  }, [mode, link]);

  useEffect(() => {
    if (job.data?.status === 'done' && jobId) {
      router.replace({ pathname: '/recipe/new', params: { job: jobId, photos: JSON.stringify(photoPaths) } });
    }
  }, [job.data?.status, jobId, photoPaths]);

  async function begin(input: Parameters<typeof start.mutateAsync>[0]) {
    const res = await start.mutateAsync(input);
    setPhotoPaths(res.photoPaths);
    setJobId(res.jobId);
  }

  async function pick(camera: boolean) {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: !camera, selectionLimit: 6 };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled) begin({ source: 'photo', localUris: res.assets.map((a) => a.uri) });
  }

  // Shared into the app: start right away.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current) return;
    if (sharedUrl && /^https?:\/\//.test(sharedUrl)) {
      autoStarted.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      begin({ source: 'web', url: sharedUrl.trim() }).catch(() => {});
    } else if (sharedImages) {
      autoStarted.current = true;
       
      begin({ source: 'photo', localUris: JSON.parse(sharedImages) as string[] }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedUrl, sharedImages]);

  const linkOk = /^https?:\/\/\S+/.test(link.trim());
  const working = start.isPending || (jobId && job.data?.status !== 'failed');
  const failed = job.data?.status === 'failed' ? job.data.error ?? t.importer.failed : start.error?.message;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', minHeight: 44, alignItems: 'center' }}>
          <Pressable onPress={() => router.back()} accessibilityLabel={t.common.cancel} hitSlop={10}>
            <CloseIcon />
          </Pressable>
        </View>
        <Headline before={t.importer.title} accent={t.importer.titleAccent} />
        <Rule strong />

        {working ? (
          <View style={{ gap: space.md, paddingVertical: space.xl, alignItems: 'flex-start' }}>
            <ActivityIndicator color={colors.accent} />
            <Text style={type.h2}>{t.importer.working}</Text>
            <Text style={type.small}>{t.importer.workingHint}</Text>
          </View>
        ) : null}

        {!working && mode === 'menu' ? (
          <View>
            <SectionLabel>{t.importer.link}</SectionLabel>
            <View style={{ borderWidth: 1, borderColor: colors.ink, flexDirection: 'row', alignItems: 'center', paddingLeft: space.md }}>
              <LinkIcon size={18} color={colors.muted} />
              <TextInput
                value={link}
                onChangeText={setLink}
                placeholder={t.importer.linkPlaceholder}
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={() => linkOk && begin({ source: 'web', url: link.trim() })}
                style={[type.body, { flex: 1, minWidth: 0, paddingHorizontal: space.sm, paddingVertical: 14 }]}
              />
              <Pressable
                onPress={() => begin({ source: 'web', url: link.trim() })}
                disabled={!linkOk}
                accessibilityRole="button"
                accessibilityLabel={t.importer.go}
                style={{ alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: space.md, backgroundColor: linkOk ? colors.ink : colors.rule }}>
                <Text style={[type.button, { color: linkOk ? colors.paper : colors.faint }]}>{t.importer.go}</Text>
              </Pressable>
            </View>
            <Text style={[type.small, { marginTop: space.sm }]}>{t.importer.linkHint}</Text>

            <SectionLabel>{t.importer.photoSection}</SectionLabel>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Tile icon={<PhotoIcon size={26} />} title={t.importer.photo} onPress={() => pick(false)} />
              <Tile icon={<CameraIcon size={26} />} title={t.importer.camera} onPress={() => pick(true)} />
            </View>
            <Text style={[type.small, { marginTop: space.sm }]}>{t.importer.photoHint}</Text>

            <SectionLabel>{t.importer.otherSection}</SectionLabel>
            <View style={{ borderTopWidth: 1, borderTopColor: colors.ruleLight }}>
              <Row icon={<TextIcon size={20} />} title={t.importer.text} onPress={() => setMode('text')} />
              <Row icon={<PenIcon size={20} />} title={t.importer.manual} onPress={() => router.replace('/recipe/new')} />
            </View>
          </View>
        ) : null}

        {!working && mode === 'text' ? (
          <View style={{ gap: space.md, marginTop: space.lg }}>
            <TextAction label={`‹ ${t.common.back}`} onPress={() => setMode('menu')} />
            <Field label={t.importer.text} placeholder={t.importer.textPlaceholder} value={text} onChangeText={setText} multiline style={{ minHeight: 220 }} autoFocus />
            <Button label={t.common.add} disabled={text.trim().length < 20} onPress={() => begin({ source: 'text', text })} />
          </View>
        ) : null}

        {failed ? <ErrorNote message={failed} onRetry={() => { setJobId(undefined); start.reset(); }} retryLabel={t.common.retry} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
