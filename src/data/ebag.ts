import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';
import type { EbagMatch, EbagProduct } from '@/lib/types';

import { functionErrorMessage } from './imports';
import { keys } from './query';

export class EbagNotLinkedError extends Error {}

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const message = await functionErrorMessage(error);
    if (message === 'ebag_not_linked') throw new EbagNotLinkedError(message);
    throw new Error(message);
  }
  return data as T;
}

export function useLinkedShops() {
  return useQuery({
    queryKey: keys.linkedShops,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('linked_shops');
      if (error) throw error;
      return (data as { shop: string; linked_at: string }[]).map((r) => r.shop);
    },
  });
}

/** Opens eBag sign-in in an in-app browser; resolves true when linked. */
export async function connectEbag(): Promise<boolean> {
  const returnUrl = Linking.createURL('ebag-linked');
  const { url } = await invoke<{ url: string }>('ebag-connect', { return_url: returnUrl });
  const result = await WebBrowser.openAuthSessionAsync(url, returnUrl);
  if (result.type !== 'success') return false;
  return new URL(result.url).searchParams.get('ebag') === 'linked';
}

export function useUnlinkEbag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('unlink_shop', { p_shop: 'ebag' });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.linkedShops }),
  });
}

export function useEbagMatches(listId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ebag-matches', listId],
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: (count, err) => !(err instanceof EbagNotLinkedError) && count < 1,
    queryFn: async () => (await invoke<{ matches: EbagMatch[] }>('ebag-send-list', { list_id: listId, action: 'match' })).matches,
  });
}

export function searchEbag(listId: string, query: string) {
  return invoke<{ products: EbagProduct[] }>('ebag-send-list', { list_id: listId, action: 'search', query }).then(
    (r) => r.products,
  );
}

export function useAddToEbagCart(listId: string) {
  return useMutation({
    mutationFn: (lines: { item_id: string; normalized_name: string; product: EbagProduct; quantity: number }[]) =>
      invoke<{ added: number; failed: string[]; cart_url: string }>('ebag-send-list', {
        list_id: listId,
        action: 'add',
        lines,
      }),
  });
}
