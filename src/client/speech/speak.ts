import { signal } from '@preact/signals';
import { americanVoices, pickVoice, supported } from './voices.ts';

export type SpeechStatus = 'idle' | 'speaking' | 'no-voice' | 'unsupported';

export const speechStatus = signal<SpeechStatus>(supported() ? 'idle' : 'unsupported');
export const speakingText = signal<string | null>(null);

let preferredUri: string | null = null;

export function setPreferredVoice(uri: string | null): void {
  preferredUri = uri;
}

function utter(text: string, voice: SpeechSynthesisVoice): Promise<boolean> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.voice = voice;
    u.rate = 0.95;
    // Сторож: на iOS onend иногда не приходит, и следующие speak() зависают (research.md R10).
    const watchdog = setTimeout(() => {
      speechSynthesis.cancel();
      resolve(false);
    }, Math.max(4000, text.length * 120) + 3000);
    u.onend = () => {
      clearTimeout(watchdog);
      resolve(true);
    };
    u.onerror = () => {
      clearTimeout(watchdog);
      resolve(false);
    };
    speechSynthesis.speak(u);
  });
}

/** Озвучивает фразу американским голосом. Первый вызов на iOS должен идти из обработчика нажатия. */
export async function speak(text: string): Promise<void> {
  if (!supported()) return;
  const voice = pickVoice(await americanVoices(), preferredUri);
  if (!voice) {
    speechStatus.value = 'no-voice';
    return;
  }
  speechSynthesis.cancel();
  speechStatus.value = 'speaking';
  speakingText.value = text;
  const ok = await utter(text, voice);
  if (!ok && speakingText.value === text) await utter(text, voice);
  if (speakingText.value === text) {
    speakingText.value = null;
    speechStatus.value = 'idle';
  }
}

export function stopSpeaking(): void {
  if (supported()) speechSynthesis.cancel();
  speakingText.value = null;
  if (speechStatus.value === 'speaking') speechStatus.value = 'idle';
}
