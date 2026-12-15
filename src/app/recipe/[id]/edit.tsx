import { router, useLocalSearchParams } from 'expo-router';

import { RecipeEditor } from '@/components/RecipeEditor';
import { Loading } from '@/components/ui';
import { useRecipe, useRecipePhotos, useSaveRecipe } from '@/data/recipes';
import { useI18n } from '@/i18n';

export default function EditRecipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const recipe = useRecipe(id);
  const photos = useRecipePhotos(id);
  const save = useSaveRecipe();

  if (!recipe.data) return <Loading />;
  const r = recipe.data;

  return (
    <RecipeEditor
      initial={{ ...r, photos: [] }}
      title={t.editor.editTitle}
      backLabel={r.title}
      existingPhotoCount={photos.data?.length ?? 0}
      saving={save.isPending}
      error={save.error ? save.error.message : null}
      onSave={async (draft) => {
        const { id: _id, owner_id: _o, created_at: _c, updated_at: _u, ...rest } = { ...r, ...draft };
        await save.mutateAsync({ ...rest, id: r.id });
        router.back();
      }}
    />
  );
}
