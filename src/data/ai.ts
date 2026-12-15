import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

import { keys } from './query';

export interface ApiToken {
  id: string;
  name: string;
  token_hint: string;
  read_only: boolean;
  last_used_at: string | null;
  created_at: string;
}

/** The address AI assistants connect to (MCP over HTTP). */
export function mcpUrl(): string {
  return `${(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '')}/functions/v1/mcp`;
}

export function useApiTokens() {
  return useQuery({
    queryKey: keys.apiTokens,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('api_tokens')
        .select('id, name, token_hint, read_only, last_used_at, created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as ApiToken[];
    },
  });
}

/** Creates a key and returns it. It is shown once and never stored in the app. */
export function useCreateApiToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, readOnly }: { name: string; readOnly: boolean }) => {
      const { data, error } = await supabase.rpc('create_api_token', { p_name: name, p_read_only: readOnly });
      if (error) throw error;
      return (data as { id: string; token: string }[])[0].token;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.apiTokens }),
  });
}

export function useRevokeApiToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('api_tokens').delete().eq('id', id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.apiTokens }),
  });
}
