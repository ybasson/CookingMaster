import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';

import { supabase } from '@/lib/supabase';
import type { Member, ResourceType, Role } from '@/lib/types';

import { keys } from './query';

/**
 * Invite links. With EXPO_PUBLIC_INVITE_BASE_URL set (for example
 * https://cookingmaster.app) links are web links that open the app through
 * universal/app links. Otherwise they go through the open-invite function, a
 * normal https link that chat apps make tappable and that redirects into the app.
 */
export function inviteUrl(token: string): string {
  const base = process.env.EXPO_PUBLIC_INVITE_BASE_URL;
  if (base) return `${base.replace(/\/$/, '')}/invite/${token}`;
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) return `${supabaseUrl.replace(/\/$/, '')}/functions/v1/open-invite?t=${token}`;
  return Linking.createURL(`invite/${token}`);
}

export function useMembers(type: ResourceType, id: string) {
  return useQuery({
    queryKey: keys.members(type, id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('resource_members', { p_type: type, p_id: id });
      if (error) throw error;
      return data as Member[];
    },
  });
}

export function useCreateInvite() {
  return useMutation({
    mutationFn: async ({ type, id, role }: { type: ResourceType; id: string; role: Role }) => {
      const { data, error } = await supabase
        .from('invites')
        .insert({ resource_type: type, resource_id: id, role })
        .select('token')
        .single();
      if (error) throw error;
      return inviteUrl(data.token as string);
    },
  });
}

export function useRemoveMember(type: ResourceType, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase
        .from('memberships')
        .delete()
        .eq('resource_type', type)
        .eq('resource_id', id)
        .eq('user_id', userId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.members(type, id) });
      qc.invalidateQueries({ queryKey: type === 'list' ? keys.lists : keys.recipes });
    },
  });
}

export interface InvitePreview {
  resource_type: ResourceType;
  resource_id: string;
  name: string | null;
  invited_by: string | null;
  role: Role;
  expired: boolean;
}

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: ['invite', token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('invite_preview', { p_token: token });
      if (error) throw error;
      return ((data as InvitePreview[])[0] ?? null) as InvitePreview | null;
    },
  });
}

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) => {
      const { data, error } = await supabase.rpc('accept_invite', { p_token: token });
      if (error) throw error;
      return (data as { resource_type: ResourceType; resource_id: string }[])[0];
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.lists });
      qc.invalidateQueries({ queryKey: keys.recipes });
    },
  });
}

/** Ids of resources shared with me (not owned), for the "Shared" filter and badges. */
export function useSharedWithMe(userId: string) {
  return useQuery({
    queryKey: ['shared-with-me', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memberships')
        .select('resource_type, resource_id')
        .eq('user_id', userId);
      if (error) throw error;
      return data as { resource_type: ResourceType; resource_id: string }[];
    },
  });
}
