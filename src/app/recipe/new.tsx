import { router, useLocalSearchParams } from 'expo-router';

import { emptyDraft, RecipeEditor } from '@/components/RecipeEditor';
import { ErrorNote, Loading, Screen, TopBar } from '@/components/ui';
import { draftFromJob, useImportJob } from '@/data/imports';
import { useSaveRecipe } from '@/data/recipes';
import { useI18n } from '@/i18n';

/** New recipe by hand, or the review step after an AI import (?job=…). */
export default function NewRecipe() {
  const { job: jobId, photos } = useLocalSearchParams<{ job?: string; photos?: string }>();
  const { t } = useI18n();
  const job = useImportJob(jobId);
  const save = useSaveRecipe();

  if (jobId && job.isLoading) return <Loading />;
  if (jobId && job.data?.status !== 'done') {
    return (
      <Screen>
        <TopBar backLabel={t.tabs.recipes} />
        <ErrorNote message={job.data?.error ?? t.importer.failed} />
      </Screen>
    );
  }

  const initial = jobId && job.data ? draftFromJob(job.data, photos ? (JSON.parse(photos) as string[]) : []) : emptyDraft();

  return (
    <RecipeEditor
      key={jobId ?? 'new'}
      initial={initial}
      title={jobId ? t.importer.review : t.editor.newTitle}
      backLabel={t.tabs.recipes}
      saving={save.isPending}
      error={save.error ? save.error.message : null}
      onSave={async (draft) => {
        const recipe = await save.mutateAsync(draft);
        router.replace(`/recipe/${recipe.id}`);
      }}
    />
  );
}
