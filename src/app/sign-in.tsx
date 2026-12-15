import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';

import { Button, ErrorNote, Field, Headline, Kicker, Rule, Screen } from '@/components/ui';
import { sendEmailCode, signInAsGuest, signInWithApple, signInWithGoogle, verifyEmailCode } from '@/data/auth';
import { fmt, useI18n } from '@/i18n';
import { type } from '@/theme';

export default function SignIn() {
  const { t, lang, setLang } = useI18n();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);

  async function run(name: string, fn: () => Promise<unknown>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code !== 'ERR_REQUEST_CANCELED') setError(err.message ?? t.common.error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 }}>
          <Kicker color="#5E5E5E">{t.auth.kicker}</Kicker>
          <Text
            onPress={() => setLang(lang === 'bg' ? 'en' : 'bg')}
            style={[type.label, { color: '#161616' }]}
            accessibilityRole="button">
            {lang === 'bg' ? 'EN' : 'БГ'}
          </Text>
        </View>
        <View style={{ marginTop: 40, gap: 14 }}>
          <Headline before={t.auth.title1} accent={t.auth.titleAccent} after={t.auth.title2} />
          <Text style={[type.body, { color: '#5E5E5E' }]}>{t.auth.subtitle}</Text>
        </View>
        <Rule strong style={{ marginTop: 24 }} />

        <View style={{ gap: 10, marginTop: 8 }}>
          {appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={0}
              style={{ height: 56 }}
              onPress={() => run('apple', signInWithApple)}
            />
          ) : null}
          <Button
            label={t.auth.google}
            variant="secondary"
            loading={busy === 'google'}
            onPress={() => run('google', signInWithGoogle)}
            style={{ minHeight: 56 }}
          />
        </View>

        <View style={{ gap: 12, marginTop: 20 }}>
          {!codeSent ? (
            <>
              <Field
                label={t.auth.email}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="you@example.com"
              />
              <Button
                label={t.auth.sendCode}
                disabled={!/^\S+@\S+\.\S+$/.test(email)}
                loading={busy === 'email'}
                onPress={() => run('email', async () => {
                  await sendEmailCode(email.trim());
                  setCodeSent(true);
                })}
              />
            </>
          ) : (
            <>
              <Text style={type.small}>{fmt(t.auth.codeSent, { email })}</Text>
              <Field
                label={t.auth.code}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
              />
              <Button
                label={t.auth.verify}
                disabled={code.length !== 6}
                loading={busy === 'verify'}
                onPress={() => run('verify', () => verifyEmailCode(email.trim(), code))}
              />
            </>
          )}
          {error ? <ErrorNote message={error} /> : null}
          <Button
            label={t.auth.guest}
            variant="secondary"
            loading={busy === 'guest'}
            onPress={() => run('guest', signInAsGuest)}
          />
          <Text style={type.small}>{t.auth.guestHint}</Text>
          <Text style={[type.small, { marginTop: 12 }]}>{t.auth.terms}</Text>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
