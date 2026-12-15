import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImageManipulator from 'expo-image-manipulator';

import { normalizeName, parseIngredient } from '@/lib/ingredients';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';
import type { Ingredient, Recipe, RecipeDraft, RecipePhoto, Step } from '@/lib/types';

import { keys } from './query';

export function useRecipes() {
  return useQuery({
    queryKey: keys.recipes,
    queryFn: async () => {
      const { data, error } = await supabase.from('recipes').select('*').order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Recipe[];
    },
  });
}

export function useRecipe(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.recipe(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('recipes').select('*').eq('id', id!).single();
      if (error) throw error;
      return data as Recipe;
    },
    initialData: () => qc.getQueryData<Recipe[]>(keys.recipes)?.find((r) => r.id === id),
  });
}

export function useRecipePhotos(recipeId: string | undefined) {
  return useQuery({
    queryKey: keys.recipePhotos(recipeId ?? ''),
    enabled: !!recipeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_photos')
        .select('*')
        .eq('recipe_id', recipeId!)
        .order('position');
      if (error) throw error;
      const photos = data as RecipePhoto[];
      if (!photos.length) return [];
      const { data: signed, error: sErr } = await supabase.storage
        .from(PHOTO_BUCKET)
        .createSignedUrls(photos.map((p) => p.storage_path), 60 * 60 * 24);
      if (sErr) throw sErr;
      return photos.map((p, i) => ({ ...p, url: signed[i]?.signedUrl ?? null }));
    },
    staleTime: 1000 * 60 * 60,
  });
}

/** Signed URL for a recipe card's cover photo. */
export function useCoverUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['cover', path],
    enabled: !!path,
    staleTime: 1000 * 60 * 60 * 12,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path!, 60 * 60 * 24);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

/** Turns editor text ("one per line") into structured ingredients. */
export function ingredientsFromText(text: string, previous: Ingredient[] = []): Ingredient[] {
  let section: string | null = null;
  const out: Ingredient[] = [];
  for (const line of text.split('\n')) {
    const raw = line.trim();
    if (!raw) continue;
    // "For the sauce:" style headers become sections.
    if (/:$/.test(raw) && raw.length < 40) {
      section = raw.slice(0, -1);
      continue;
    }
    const prev = previous.find((p) => p.raw === raw);
    if (prev) {
      out.push({ ...prev, section });
      continue;
    }
    const p = parseIngredient(raw);
    out.push({ raw, quantity: p.quantity, unit: p.unit, name: p.name, normalized_name: p.normalizedName, section });
  }
  return out;
}

export function ingredientsToText(ingredients: Ingredient[]): string {
  const lines: string[] = [];
  let section: string | null | undefined;
  for (const i of ingredients) {
    if (i.section && i.section !== section) lines.push(`${i.section}:`);
    section = i.section;
    lines.push(i.raw);
  }
  return lines.join('\n');
}

/** "Bake (25 min)" → timer 25. */
export function stepsFromText(text: string): Step[] {
  return text
    .split('\n')
    .map((l) => l.trim().replace(/^\d+[.)]\s*/, ''))
    .filter(Boolean)
    .map((t) => {
      const m = t.match(/(\d+)\s*(?:min|мин)/i);
      return { text: t, timer_minutes: m ? parseInt(m[1], 10) : null };
    });
}

export function stepsToText(steps: Step[]): string {
  return steps.map((s) => s.text).join('\n');
}

export function cleanIngredient(i: Partial<Ingredient> & { name: string }): Ingredient {
  return {
    raw: i.raw ?? i.name,
    quantity: i.quantity ?? null,
    unit: i.unit ?? null,
    name: i.name,
    normalized_name: i.normalized_name || normalizeName(i.name),
    section: i.section ?? null,
    uncertain: i.uncertain || undefined,
  };
}

async function uploadPhoto(recipeId: string, localUri: string): Promise<string> {
  // Resize so uploads stay small on mobile data.
  const resized = await ImageManipulator.manipulateAsync(localUri, [{ resize: { width: 1600 } }], {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const body = await (await fetch(resized.uri)).arrayBuffer();
  const path = `${recipeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Copies a photo uploaded during import into the recipe's own folder. */
async function adoptImportPhoto(recipeId: string, importPath: string): Promise<string> {
  const path = `${recipeId}/${importPath.split('/').pop()}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).copy(importPath, path);
  if (error) throw error;
  return path;
}

export function useSaveRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (draft: RecipeDraft) => {
      const { photos = [], id, ...fields } = draft;
      const row = {
        ...fields,
        ingredients: fields.ingredients.map(cleanIngredient),
      };
      let recipe: Recipe;
      if (id) {
        const { data, error } = await supabase.from('recipes').update(row).eq('id', id).select().single();
        if (error) throw error;
        recipe = data as Recipe;
      } else {
        const { data, error } = await supabase.from('recipes').insert(row).select().single();
        if (error) throw error;
        recipe = data as Recipe;
      }

      // New photos: local file URIs or import uploads. Existing storage paths are left as they are.
      const newPhotos = photos.filter((p) => p.startsWith('file:') || p.startsWith('imports/') || p.startsWith('content:') || p.startsWith('ph:'));
      if (newPhotos.length) {
        const { count } = await supabase
          .from('recipe_photos')
          .select('id', { count: 'exact', head: true })
          .eq('recipe_id', recipe.id);
        let position = count ?? 0;
        const paths: string[] = [];
        for (const p of newPhotos) {
          paths.push(p.startsWith('imports/') ? await adoptImportPhoto(recipe.id, p) : await uploadPhoto(recipe.id, p));
        }
        const { error } = await supabase
          .from('recipe_photos')
          .insert(paths.map((storage_path) => ({ recipe_id: recipe.id, storage_path, position: position++ })));
        if (error) throw error;
        if (!recipe.cover_path) {
          const { data } = await supabase.from('recipes').update({ cover_path: paths[0] }).eq('id', recipe.id).select().single();
          if (data) recipe = data as Recipe;
        }
      }
      return recipe;
    },
    onSuccess: (recipe) => {
      qc.setQueryData(keys.recipe(recipe.id), recipe);
      qc.invalidateQueries({ queryKey: keys.recipes });
      qc.invalidateQueries({ queryKey: keys.recipePhotos(recipe.id) });
    },
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data: photos } = await supabase.from('recipe_photos').select('storage_path').eq('recipe_id', id);
      if (photos?.length) await supabase.storage.from(PHOTO_BUCKET).remove(photos.map((p) => p.storage_path));
      const { error } = await supabase.from('recipes').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recipes }),
  });
}

export function useUpdateNotes(recipeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notes: string) => {
      const { error } = await supabase.from('recipes').update({ notes }).eq('id', recipeId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recipe(recipeId) }),
  });
}
