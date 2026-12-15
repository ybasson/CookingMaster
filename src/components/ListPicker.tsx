import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCreateList, useLists } from '@/data/lists';
import { fmt, useI18n } from '@/i18n';
import { colors, space, type } from '@/theme';

import { Button, Field, Rule } from './ui';

/** Bottom sheet: pick a list (or make one) to add ingredients to. */
export function ListPicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (listId: string, name: string) => void;
}) {
  const { t } = useI18n();
  const lists = useLists();
  const create = useCreateList();
  const [name, setName] = useState('');
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} onPress={onClose} accessibilityLabel={t.common.cancel} />
      <View style={{ backgroundColor: colors.paper, padding: space.lg, paddingBottom: insets.bottom + space.lg, gap: space.md, maxHeight: '75%' }}>
        <Text style={type.h2}>{t.recipe.chooseList}</Text>
        <Rule strong />
        <ScrollView style={{ flexGrow: 0 }}>
          {(lists.data ?? []).map((l) => (
            <Pressable
              key={l.id}
              onPress={() => onPick(l.id, l.name)}
              accessibilityRole="button"
              style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.ruleLight }}>
              <Text style={type.h3}>{l.name}</Text>
              <Text style={[type.amount, { color: colors.muted }]}>{fmt(t.lists.items, { count: l.open_count })}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Field placeholder={t.recipe.newList} value={name} onChangeText={setName} />
        <Button
          label={t.recipe.newList}
          variant="secondary"
          disabled={!name.trim()}
          loading={create.isPending}
          onPress={async () => {
            const list = await create.mutateAsync(name.trim());
            setName('');
            onPick(list.id, list.name);
          }}
        />
      </View>
    </Modal>
  );
}
