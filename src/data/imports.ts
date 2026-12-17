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

const MAX_WIDTH = 1500;
const MAX_PIECE_HEIGHT = 2400;
const MAX_IMAGES = 8;

/**
 * Makes photos the AI can read: never upscaled, at most 1500 px wide, and
 * long screenshots cut into overlapping pieces (the API rejects images over
 * 8000 px and shrinks very tall ones until the text is unreadable).
 */
export function pieceRects(width: number, height: number) {
  const scale = Math.min(1, MAX_WIDTH / width);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  if (h <= MAX_PIECE_HEIGHT) return { w, h, pieces: [{ y: 0, height: h }] };
  const overlap = 150;
  const pieces: { y: number; height: number }[] = [];
  for (let y = 0; y < h; y += MAX_PIECE_HEIGHT - overlap) {
    pieces.push({ y, height: Math.min(MAX_PIECE_HEIGHT, h - y) });
    if (y + MAX_PIECE_HEIGHT >= h) break;
  }
  return { w, h, pieces };
}

async function prepareForImport(uri: string): Promise<string[]> {
  const original = await ImageManipulator.manipulateAsync(uri, []);
  const { w, pieces } = pieceRects(original.width, original.height);
  const resized = await ImageManipulator.manipulateAsync(uri, w < original.width ? [{ resize: { width: w } }] : [], {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  if (pieces.length === 1) return [resized.uri];
  const out: string[] = [];
  for (const p of pieces) {
    const piece = await ImageManipulator.manipulateAsync(
      resized.uri,
      [{ crop: { originX: 0, originY: p.y, width: resized.width, height: Math.min(p.height, resized.height - p.y) } }],
      { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
    );
    out.push(piece.uri);
  }
  return out;
}

async function uploadForImport(userId: string, localUri: string): Promise<string> {
  const body = await (await fetch(localUri)).arrayBuffer();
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
        const prepared = (await Promise.all(input.localUris.map(prepareForImport))).flat().slice(0, MAX_IMAGES);
        photoPaths = await Promise.all(prepared.map((u) => uploadForImport(userId, u)));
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

/** Import result → editor draft. The server keeps only photos that show the dish. */
export function draftFromJob(job: ImportJob): RecipeDraft {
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
    photos: r.photos ?? [],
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
