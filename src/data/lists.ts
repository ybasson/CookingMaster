import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import {
  aisleFor,
  combineAmounts,
  findMergeTarget,
  normalizeName,
  parseIngredient,
  type Unit,
} from '@/lib/ingredients';
import { supabase } from '@/lib/supabase';
import type { Ingredient, ListItem, ShoppingList } from '@/lib/types';

import { keys } from './query';

export interface ListSummary extends ShoppingList {
  item_count: number;
  open_count: number;
}

export function useLists() {
  return useQuery({
    queryKey: keys.lists,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lists')
        .select('*, list_items(checked)')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data as (ShoppingList & { list_items: { checked: boolean }[] })[]).map(({ list_items, ...l }) => ({
        ...l,
        item_count: list_items.length,
        open_count: list_items.filter((i) => !i.checked).length,
      })) as ListSummary[];
    },
  });
}

export function useList(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.list(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('lists').select('*').eq('id', id).single();
      if (error) throw error;
      return data as ShoppingList;
    },
    initialData: () => qc.getQueryData<ListSummary[]>(keys.lists)?.find((l) => l.id === id),
  });
}

export function useListItems(listId: string) {
  const qc = useQueryClient();

  // Live updates from other members.
  useEffect(() => {
    const channel = supabase
      .channel(`list-items-${listId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'list_items', filter: `list_id=eq.${listId}` },
        () => qc.invalidateQueries({ queryKey: keys.listItems(listId) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [listId, qc]);

  return useQuery({
    queryKey: keys.listItems(listId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('list_items')
        .select('*')
        .eq('list_id', listId)
        .order('created_at');
      if (error) throw error;
      return data as ListItem[];
    },
  });
}

export function useCreateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase.from('lists').insert({ name }).select().single();
      if (error) throw error;
      return data as ShoppingList;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

export function useRenameList(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase.from('lists').update({ name }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.list(id) });
      qc.invalidateQueries({ queryKey: keys.lists });
    },
  });
}

export function useDeleteList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('lists').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.lists }),
  });
}

/** Optimistic helper: apply a change to the cached items right away. */
function useOptimisticItems(listId: string) {
  const qc = useQueryClient();
  const key = keys.listItems(listId);
  return {
    async apply(update: (items: ListItem[]) => ListItem[]) {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ListItem[]>(key);
      qc.setQueryData<ListItem[]>(key, (items) => update(items ?? []));
      return { previous };
    },
    rollback(ctx?: { previous?: ListItem[] }) {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    settle() {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: keys.lists });
    },
  };
}

export function useToggleItem(listId: string) {
  const o = useOptimisticItems(listId);
  return useMutation({
    mutationFn: async ({ id, checked }: { id: string; checked: boolean }) => {
      const { error } = await supabase.from('list_items').update({ checked }).eq('id', id);
      if (error) throw error;
    },
    onMutate: ({ id, checked }) => o.apply((items) => items.map((i) => (i.id === id ? { ...i, checked } : i))),
    onError: (_e, _v, ctx) => o.rollback(ctx),
    onSettled: () => o.settle(),
  });
}

export function useDeleteItem(listId: string) {
  const o = useOptimisticItems(listId);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('list_items').delete().eq('id', id);
      if (error) throw error;
    },
    onMutate: (id) => o.apply((items) => items.filter((i) => i.id !== id)),
    onError: (_e, _v, ctx) => o.rollback(ctx),
    onSettled: () => o.settle(),
  });
}

export function useClearChecked(listId: string) {
  const o = useOptimisticItems(listId);
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('list_items').delete().eq('list_id', listId).eq('checked', true);
      if (error) throw error;
    },
    onMutate: () => o.apply((items) => items.filter((i) => !i.checked)),
    onError: (_e, _v, ctx) => o.rollback(ctx),
    onSettled: () => o.settle(),
  });
}

export interface NewItem {
  name: string;
  quantity: number | null;
  unit: Unit | null;
  from_recipe_id?: string | null;
}

/** Parses quick-add text like "2 l milk". */
export function newItemFromText(text: string): NewItem {
  const p = parseIngredient(text);
  return { name: p.name, quantity: p.quantity, unit: p.unit };
}

export function newItemFromIngredient(i: Ingredient, scale: number, recipeId: string): NewItem {
  return {
    name: i.name,
    quantity: i.quantity == null ? null : i.quantity * scale,
    unit: i.unit,
    from_recipe_id: recipeId,
  };
}

/**
 * Adds items, merging into an unchecked line with the same ingredient
 * (two recipes needing eggs = one line).
 */
export async function addItemsToList(listId: string, items: NewItem[]) {
  const { data: existing, error } = await supabase
    .from('list_items')
    .select('*')
    .eq('list_id', listId)
    .eq('checked', false);
  if (error) throw error;
  const current = (existing as ListItem[]).map((i) => ({ ...i, normalizedName: i.normalized_name }));

  const inserts: Partial<ListItem>[] = [];
  const updates = new Map<string, { quantity: number | null; unit: Unit | null }>();

  for (const item of items) {
    const normalized = normalizeName(item.name);
    const incoming = { normalizedName: normalized, quantity: item.quantity, unit: item.unit };
    const target = findMergeTarget(current, incoming);
    if (target) {
      const merged = combineAmounts(target, incoming)!;
      target.quantity = merged.quantity;
      target.unit = merged.unit;
      updates.set(target.id, merged);
      continue;
    }
    const pending = inserts.find((i) => i.normalized_name === normalized);
    const mergedPending = pending && combineAmounts(
      { quantity: pending.quantity ?? null, unit: (pending.unit as Unit) ?? null },
      incoming,
    );
    if (pending && mergedPending) {
      pending.quantity = mergedPending.quantity;
      pending.unit = mergedPending.unit;
      continue;
    }
    inserts.push({
      list_id: listId,
      name: item.name,
      normalized_name: normalized,
      quantity: item.quantity,
      unit: item.unit,
      aisle: aisleFor(item.name),
      from_recipe_id: item.from_recipe_id ?? null,
    });
  }

  for (const [id, amount] of updates) {
    const { error: uErr } = await supabase.from('list_items').update(amount).eq('id', id);
    if (uErr) throw uErr;
  }
  if (inserts.length) {
    const { error: iErr } = await supabase.from('list_items').insert(inserts);
    if (iErr) throw iErr;
  }
  await supabase.from('lists').update({ updated_at: new Date().toISOString() }).eq('id', listId);
}

export function useAddItems(listId: string) {
  const qc = useQueryClient();
  const o = useOptimisticItems(listId);
  return useMutation({
    mutationFn: (items: NewItem[]) => addItemsToList(listId, items),
    onMutate: (items) =>
      o.apply((current) => [
        ...current,
        ...items.map((i, n) => ({
          id: `optimistic-${Date.now()}-${n}`,
          list_id: listId,
          name: i.name,
          normalized_name: normalizeName(i.name),
          quantity: i.quantity,
          unit: i.unit,
          aisle: aisleFor(i.name),
          checked: false,
          note: null,
          added_by: null,
          from_recipe_id: i.from_recipe_id ?? null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })),
      ]),
    onError: (_e, _v, ctx) => o.rollback(ctx),
    onSettled: () => {
      o.settle();
      qc.invalidateQueries({ queryKey: keys.lists });
    },
  });
}

/** For "Add to list" from a recipe, where the list is picked at the end. */
export function useAddItemsToAnyList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, items }: { listId: string; items: NewItem[] }) => addItemsToList(listId, items),
    onSuccess: (_d, { listId }) => {
      qc.invalidateQueries({ queryKey: keys.listItems(listId) });
      qc.invalidateQueries({ queryKey: keys.lists });
    },
  });
}
