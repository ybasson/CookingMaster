import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';

import { CameraIcon, CloseIcon, LinkIcon, PenIcon, PhotoIcon, TextIcon } from '@/components/icons';
import { Button, ErrorNote, Field, Headline, Rule, Screen } from '@/components/ui';
import { useUserId } from '@/data/auth';
import { useImportJob, useStartImport } from '@/data/imports';
import { useI18n } from '@/i18n';
import { colors, space, type } from '@/theme';

function Option({ icon, title, hint, onPress }: { icon: ReactNode; title: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        { flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.ruleLight },
        pressed && { opacity: 0.6 },
      ]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{title}</Text>
        <Text style={type.small}>{hint}</Text>
      </View>
    </Pressable>
  );
}

/** Import sheet. Also opened with ?url=… when a link is shared to the app. */
export default function ImportScreen() {
  const { url: sharedUrl } = useLocalSearchParams<{ url?: string }>();
  const { t } = useI18n();
  const userId = useUserId();
  const start = useStartImport(userId);
  const [mode, setMode] = useState<'menu' | 'link' | 'text'>(sharedUrl ? 'link' : 'menu');
  const [link, setLink] = useState(sharedUrl ?? '');
  const [text, setText] = useState('');
  const [jobId, setJobId] = useState<string>();
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const job = useImportJob(jobId);

  // A link on the clipboard is probably what the user wants to import.
  useEffect(() => {
    if (mode !== 'link' || link) return;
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
            <Option icon={<PhotoIcon />} title={t.importer.photo} hint={t.importer.photoHint} onPress={() => pick(false)} />
            <Option icon={<CameraIcon />} title={t.importer.camera} hint={t.importer.photoHint} onPress={() => pick(true)} />
            <Option icon={<LinkIcon />} title={t.importer.link} hint={t.importer.linkHint} onPress={() => setMode('link')} />
            <Option icon={<TextIcon />} title={t.importer.text} hint={t.importer.textHint} onPress={() => setMode('text')} />
            <Option icon={<PenIcon />} title={t.importer.manual} hint="" onPress={() => router.replace('/recipe/new')} />
          </View>
        ) : null}

        {!working && mode === 'link' ? (
          <View style={{ gap: space.md }}>
            <Field
              label={t.importer.link}
              placeholder={t.importer.linkPlaceholder}
              value={link}
              onChangeText={setLink}
              autoCapitalize="none"
              keyboardType="url"
              autoFocus={!link}
            />
            <Text style={type.small}>{t.importer.linkHint}</Text>
            <Button label={t.common.add} disabled={!/^https?:\/\/\S+/.test(link.trim())} onPress={() => begin({ source: 'web', url: link })} />
          </View>
        ) : null}

        {!working && mode === 'text' ? (
          <View style={{ gap: space.md }}>
            <Field label={t.importer.text} placeholder={t.importer.textPlaceholder} value={text} onChangeText={setText} multiline style={{ minHeight: 220 }} autoFocus />
            <Button label={t.common.add} disabled={text.trim().length < 20} onPress={() => begin({ source: 'text', text })} />
          </View>
        ) : null}

        {failed ? <ErrorNote message={failed} onRetry={() => { setJobId(undefined); start.reset(); }} retryLabel={t.common.retry} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
