import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';

import { parseVoiceCommand, type VoiceCommand } from './voice-commands';

// Speaking pauses recognition so the app doesn't hear itself.
let speaking = false;
let resumeListening: (() => void) | null = null;

/** Speaks text with the mic paused, then resumes listening. */
export function speak(text: string, locale: string) {
  speaking = true;
  ExpoSpeechRecognitionModule.abort();
  Speech.stop();
  const done = () => {
    speaking = false;
    resumeListening?.();
  };
  Speech.speak(text, {
    language: locale,
    rate: 0.95,
    onDone: done,
    onError: done,
    onStopped: () => {
      speaking = false;
    },
  });
}

/**
 * Hands-free loop for cooking mode: listen for a short command, act on it,
 * listen again. Recognition runs on the phone (Apple / Google speech services).
 */
export function useVoiceCommands({
  locale,
  enabled,
  onCommand,
}: {
  locale: string;
  enabled: boolean;
  onCommand: (cmd: VoiceCommand) => void;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const active = useRef(enabled);
  const handler = useRef(onCommand);

  useEffect(() => {
    handler.current = onCommand;
    active.current = enabled;
  });

  const start = useCallback(() => {
    if (!active.current || speaking) return;
    ExpoSpeechRecognitionModule.start({
      lang: locale,
      interimResults: false,
      continuous: false,
      // Commands are short; hint the recognizer.
      contextualStrings: ['next', 'repeat', 'back', 'timer', 'следваща', 'повтори', 'назад', 'таймер', 'колко'],
      requiresOnDeviceRecognition: false,
      addsPunctuation: false,
      iosCategory: { category: 'playAndRecord', categoryOptions: ['defaultToSpeaker', 'allowBluetooth'], mode: 'default' },
    });
  }, [locale]);

  useEffect(() => {
    resumeListening = start;
    return () => {
      resumeListening = null;
    };
  }, [start]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        if (!cancelled) setAvailable(false);
        return;
      }
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!cancelled) setAvailable(perm.granted);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (available && enabled) start();
    if (!enabled) ExpoSpeechRecognitionModule.abort();
    return () => ExpoSpeechRecognitionModule.abort();
  }, [available, enabled, start]);

  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    // Keep listening until cooking mode closes.
    setTimeout(start, 250);
  });
  useSpeechRecognitionEvent('result', (e) => {
    if (!e.isFinal) return;
    const text = e.results[0]?.transcript ?? '';
    setHeard(text);
    handler.current(parseVoiceCommand(text));
  });
  useSpeechRecognitionEvent('error', (e) => {
    // "no-speech" and "speech-timeout" are normal in a quiet kitchen; "end" restarts.
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setAvailable(false);
  });

  useEffect(
    () => () => {
      Speech.stop();
    },
    [],
  );

  return { available, listening, heard };
}
