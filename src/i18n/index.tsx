import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { Lang, strings, Strings } from './strings';

const KEY = 'cm.language';

function deviceLanguage(): Lang {
  const code = getLocales()[0]?.languageCode;
  return code === 'bg' ? 'bg' : 'en';
}

interface I18n {
  lang: Lang;
  t: Strings;
  setLang: (lang: Lang) => void;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(deviceLanguage);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (v === 'bg' || v === 'en') setLangState(v);
    });
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(KEY, l);
  }, []);

  const value = useMemo(() => ({ lang, t: strings[lang], setLang }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n outside I18nProvider');
  return v;
}

/** "Add {count} to {list}" + { count: 2, list: 'Weekly' } */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));
}

/** Speech locale for voice in and out. */
export function speechLocale(lang: Lang): string {
  return lang === 'bg' ? 'bg-BG' : 'en-US';
}
