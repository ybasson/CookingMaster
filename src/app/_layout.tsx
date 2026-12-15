import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import {
  PlayfairDisplay_500Medium,
  PlayfairDisplay_500Medium_Italic,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShareIntentHandler } from '@/components/ShareIntentHandler';
import { AuthProvider, useAuth } from '@/data/auth';
import { QueryProvider } from '@/data/query';
import { I18nProvider } from '@/i18n';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { session, loading } = useAuth();
  const [fontsLoaded] = useFonts({
    PlayfairDisplay_700Bold,
    PlayfairDisplay_500Medium,
    PlayfairDisplay_500Medium_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const ready = fontsLoaded && !loading;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  const signedIn = !!session;

  return (
    <>
    <ShareIntentHandler signedIn={signedIn} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="recipe/[id]/index" />
        <Stack.Screen name="recipe/[id]/edit" />
        <Stack.Screen name="recipe/[id]/cook" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="recipe/new" />
        <Stack.Screen name="import" options={{ presentation: 'modal' }} />
        <Stack.Screen name="list/[id]/index" />
        <Stack.Screen name="list/[id]/ebag" />
        <Stack.Screen name="share" options={{ presentation: 'modal' }} />
        <Stack.Screen name="ai-assistants" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      {/* Invites open signed in or out; the screen asks to sign in first. */}
      <Stack.Screen name="invite/[token]" />
      <Stack.Screen name="auth-callback" />
    </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ShareIntentProvider>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <QueryProvider>
            <AuthProvider>
              <StatusBar style="dark" />
              <RootStack />
            </AuthProvider>
          </QueryProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </ShareIntentProvider>
  );
}
