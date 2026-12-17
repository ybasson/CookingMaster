import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { ReactNode } from 'react';

// Lists must work in the shop with bad signal: cache everything on disk and
// replay changes when the phone is back online.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(!!state.isConnected)),
);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60 * 24 * 7,
      networkMode: 'offlineFirst',
      retry: 2,
    },
    mutations: { networkMode: 'offlineFirst' },
  },
});

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'cm.query-cache' });

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 1000 * 60 * 60 * 24 * 7 }}
      onSuccess={() => queryClient.resumePausedMutations()}>
      {children}
    </PersistQueryClientProvider>
  );
}

export const keys = {
  recipes: ['recipes'] as const,
  recipe: (id: string) => ['recipe', id] as const,
  recipePhotos: (id: string) => ['recipe-photos', id] as const,
  lists: ['lists'] as const,
  list: (id: string) => ['list', id] as const,
  listItems: (id: string) => ['list-items', id] as const,
  members: (type: string, id: string) => ['members', type, id] as const,
  profile: ['profile'] as const,
  linkedShops: ['linked-shops'] as const,
  importJob: (id: string) => ['import-job', id] as const,
  apiTokens: ['api-tokens'] as const,
};
