import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImageManipulator from 'expo-image-manipulator';
import { useEffect } from 'react';

import { normalizeName } from '@/lib/ingredients';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';
import type { ImportJob, RecipeDraft } from '@/lib/types';

import { keys } from './query';

export type ImportInput =
  | { source: 'photo'; localUris: string[] }
  | { source: 'web'; url: string }
  | { source: 'text'; text: string };

async function uploadForImport(userId: string, uri: string): Promise<string> {
  const resized = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 2000 } }], {
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const body = await (await fetch(resized.uri)).arrayBuffer();
  const path = `imports/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export function useStartImport(userId: string) {
  return useMutation({
    mutationFn: async (input: ImportInput) => {
      let body: Record<string, unknown>;
      let photoPaths: string[] = [];
      if (input.source === 'photo') {
        photoPaths = await Promise.all(input.localUris.map((u) => uploadForImport(userId, u)));
        body = { source: 'photo', image_paths: photoPaths };
      } else if (input.source === 'web') {
        body = { source: 'web', url: input.url.trim() };
      } else {
        body = { source: 'text', text: input.text };
      }
      const { data, error } = await supabase.functions.invoke('import-recipe', { body });
      if (error) throw new Error(await functionErrorMessage(error));
      return { jobId: data.job_id as string, photoPaths };
    },
  });
}

/** Follows a job until it finishes: Realtime for speed, polling as a fallback. */
export function useImportJob(jobId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!jobId) return;
    const channel = supabase
      .channel(`import-${jobId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'import_jobs', filter: `id=eq.${jobId}` }, () =>
        qc.invalidateQueries({ queryKey: keys.importJob(jobId) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [jobId, qc]);

  return useQuery({
    queryKey: keys.importJob(jobId ?? ''),
    enabled: !!jobId,
    queryFn: async () => {
      const { data, error } = await supabase.from('import_jobs').select('*').eq('id', jobId!).single();
      if (error) throw error;
      return data as ImportJob;
    },
    refetchInterval: (q) => (q.state.data && ['done', 'failed'].includes(q.state.data.status) ? false : 2500),
    networkMode: 'online',
  });
}

/** Import result → editor draft. Photo imports keep the user's own photos. */
export function draftFromJob(job: ImportJob, photoPaths: string[] = []): RecipeDraft {
  const r = job.result!;
  return {
    title: r.title,
    description: r.description ?? null,
    servings: r.servings || 4,
    total_minutes: r.total_minutes ?? null,
    oven_temp_c: r.oven_temp_c ?? null,
    oven_mode: r.oven_mode ?? null,
    oven_minutes: r.oven_minutes ?? null,
    source_url: r.source_url ?? null,
    source_type: job.source,
    ingredients: r.ingredients.map((i) => ({ ...i, normalized_name: normalizeName(i.name) })),
    steps: r.steps,
    notes: null,
    tags: r.tags ?? [],
    photos: [...photoPaths, ...(r.photos ?? [])],
  };
}

/** supabase-js wraps function errors; dig out the server's message. */
export async function functionErrorMessage(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return String(body.error);
    } catch {
      // not JSON
    }
  }
  return error instanceof Error ? error.message : 'Request failed';
}
