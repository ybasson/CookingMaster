import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CloseIcon, MicIcon } from '@/components/icons';
import { Button, Kicker, Loading, Rule } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { fmt, speechLocale, useI18n } from '@/i18n';
import { formatAmount, scaleQuantity, UNIT_LABELS } from '@/lib/ingredients';
import { speak, useVoiceCommands } from '@/lib/use-voice-commands';
import { matchIngredient, type VoiceCommand } from '@/lib/voice-commands';
import { isRtlText, rtlText } from '@/lib/rtl';
import { colors, fonts, space, type } from '@/theme';

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Spoken units read better as words: "200 grams", "2 teaspoons". */
const SPOKEN_UNITS: Record<'en' | 'bg', Partial<Record<string, string>>> = {
  en: { g: 'grams', kg: 'kilograms', ml: 'millilitres', l: 'litres', tsp: 'teaspoons', tbsp: 'tablespoons', cup: 'cups', pc: '' },
  bg: { g: 'грама', kg: 'килограма', ml: 'милилитра', l: 'литра', tsp: 'чаени лъжички', tbsp: 'супени лъжици', cup: 'чаши', pc: '' },
};

export default function CookMode() {
  useKeepAwake();
  const { id, servings } = useLocalSearchParams<{ id: string; servings?: string }>();
  const { t, lang } = useI18n();
  const recipe = useRecipe(id);
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [timerEnd, setTimerEnd] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [answer, setAnswer] = useState<string | null>(null);
  const announced = useRef(-1);

  const r = recipe.data;
  const locale = speechLocale(lang);
  const say = useCallback((text: string) => speak(text, locale), [locale]);
  const steps = r?.steps ?? [];
  const serves = servings ? Number(servings) : r?.servings ?? 4;
  const current = steps[step];
  const remaining = timerEnd ? Math.max(0, Math.round((timerEnd - now) / 1000)) : null;

  const spokenAmount = useCallback(
    (name: string) => {
      if (!r) return null;
      const ing = matchIngredient(r.ingredients, name);
      if (!ing) return null;
      const q = scaleQuantity(ing.quantity, r.servings, serves);
      const amount = formatAmount(q, null, lang);
      const unit = ing.unit ? SPOKEN_UNITS[lang][ing.unit] ?? UNIT_LABELS[lang][ing.unit] : '';
      return [amount, unit, ing.name].filter(Boolean).join(' ');
    },
    [r, serves, lang],
  );

  const handle = useCallback(
    (cmd: VoiceCommand) => {
      if (!r) return;
      switch (cmd.type) {
        case 'next':
          setAnswer(null);
          if (step < steps.length - 1) setStep(step + 1);
          else {
            setFinished(true);
            say(t.cook.done);
          }
          break;
        case 'back':
          setAnswer(null);
          setStep(Math.max(0, step - 1));
          announced.current = -1;
          break;
        case 'repeat':
          if (current) say(current.text);
          break;
        case 'timer': {
          const minutes = cmd.minutes ?? current?.timer_minutes ?? null;
          if (minutes) {
            setTimerEnd(Date.now() + minutes * 60_000);
            say(fmt(t.cook.startTimer, { min: minutes }));
          }
          break;
        }
        case 'stopTimer':
          setTimerEnd(null);
          break;
        case 'ingredient': {
          const said = spokenAmount(cmd.query);
          const text = said ?? fmt(t.cook.unknownIngredient, { name: cmd.query });
          setAnswer(text);
          say(text);
          break;
        }
        case 'ingredients': {
          const text = `${t.cook.ingredientsIntro} ${r.ingredients.map((i) => spokenAmount(i.name) ?? i.name).join(', ')}`;
          setAnswer(text);
          say(text);
          break;
        }
        case 'exit':
          router.back();
          break;
        default:
          break;
      }
    },
    [r, step, steps.length, current, spokenAmount, t, say],
  );

  const voice = useVoiceCommands({ locale, enabled: !!r && !finished, onCommand: handle });

  // Read each step aloud when it appears.
  useEffect(() => {
    if (!current || announced.current === step || finished) return;
    announced.current = step;
    say(`${t.recipe.step} ${step + 1}. ${current.text}`);
  }, [step, current, finished, say, t]);

  // Timer tick + alarm.
  useEffect(() => {
    if (!timerEnd) return;
    const tick = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= timerEnd) {
        setTimerEnd(null);
        Vibration.vibrate([0, 600, 300, 600, 300, 600]);
        say(t.cook.timerDone);
      }
    }, 500);
    return () => clearInterval(tick);
  }, [timerEnd, say, t]);

  if (!r) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <View style={{ flex: 1, paddingHorizontal: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
          <Kicker>{finished ? r.title : fmt(t.cook.stepOf, { n: step + 1, total: steps.length })}</Kicker>
          <Pressable onPress={() => router.back()} accessibilityLabel={t.common.done} hitSlop={12}>
            <CloseIcon />
          </Pressable>
        </View>
        {/* progress rule */}
        <View style={{ height: 2, backgroundColor: colors.rule }}>
          <View style={{ height: 2, width: `${((finished ? steps.length : step + 1) / Math.max(1, steps.length)) * 100}%`, backgroundColor: colors.accent }} />
        </View>

        {/* Tap anywhere on the step to go on: the fallback when voice misfires. */}
        <Pressable style={{ flex: 1, justifyContent: 'center' }} onPress={() => handle({ type: 'next' })} accessibilityHint={t.cook.next}>
          {finished ? (
            <Text style={[type.hero, { fontSize: 46, lineHeight: 52 }]}>
              <Text style={type.italic}>{t.cook.done}</Text>
            </Text>
          ) : (
            <Text style={[{ fontFamily: fonts.displayMedium, fontSize: 30, lineHeight: 40, color: colors.ink }, isRtlText(current?.text) && rtlText]}>{current?.text}</Text>
          )}
          {answer ? <Text style={[type.amount, { fontSize: 20, marginTop: space.lg }]}>{answer}</Text> : null}
        </Pressable>

        {remaining != null ? (
          <View style={{ borderTopWidth: 1, borderTopColor: colors.ink, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={type.label}>{t.cook.timer}</Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.accent }}>{clock(remaining)}</Text>
            <Pressable onPress={() => setTimerEnd(null)} accessibilityLabel={t.common.cancel} hitSlop={10}>
              <CloseIcon />
            </Pressable>
          </View>
        ) : current?.timer_minutes && !finished ? (
          <Button variant="secondary" label={fmt(t.cook.startTimer, { min: current.timer_minutes })} onPress={() => handle({ type: 'timer', minutes: null })} />
        ) : null}

        <Rule />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
          <View style={{ opacity: voice.listening ? 1 : 0.35 }}>
            <MicIcon color={voice.listening ? colors.accent : colors.ink} size={20} />
          </View>
          <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>
            {voice.available === false ? t.cook.noVoice : voice.heard ? `“${voice.heard}”` : t.cook.say}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: space.md }}>
          <Button style={{ flex: 1 }} variant="secondary" label={t.cook.back} disabled={step === 0 && !finished} onPress={() => (finished ? setFinished(false) : handle({ type: 'back' }))} />
          <Button style={{ flex: 2 }} label={finished ? t.common.done : step === steps.length - 1 ? t.cook.finish : t.cook.next} onPress={() => (finished ? router.back() : handle({ type: 'next' }))} />
        </View>
      </View>
    </SafeAreaView>
  );
}
