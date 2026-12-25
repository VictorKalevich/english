/** Предпочтительные американские голоса по платформам (research.md R10), в порядке убывания качества. */
const PREFERRED = [
  /Microsoft (Ava|Andrew|Emma|Brian|Jenny|Aria|Guy).*Online.*Natural/i,
  /\b(Ava|Zoe|Allison|Evan|Nathan|Noelle)\b/i,
  /Google US English/i,
  /\bSamantha\b/i,
  /en-us-x-/i,
];

export function normalizeLang(lang: string): string {
  return lang.replace('_', '-').toLowerCase();
}

function isUsable(voice: SpeechSynthesisVoice): boolean {
  return normalizeLang(voice.lang) === 'en-us' && Boolean(voice.name) && !/undefined/i.test(voice.name);
}

function rank(voice: SpeechSynthesisVoice): number {
  const index = PREFERRED.findIndex((pattern) => pattern.test(voice.name) || pattern.test(voice.voiceURI));
  return (index < 0 ? PREFERRED.length : index) * 2 + (voice.localService ? 0 : 1);
}

export function supported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Американские голоса устройства; список может появиться не сразу — ждём voiceschanged. */
export async function americanVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (!supported()) return [];
  const read = () => speechSynthesis.getVoices().filter(isUsable);
  let voices = read();
  if (voices.length === 0) {
    voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      const done = () => resolve(read());
      speechSynthesis.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, timeoutMs);
    });
  }
  const seen = new Set<string>();
  return voices
    .filter((voice) => !seen.has(voice.voiceURI) && seen.add(voice.voiceURI))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function pickVoice(voices: SpeechSynthesisVoice[], preferredUri: string | null): SpeechSynthesisVoice | null {
  return voices.find((voice) => voice.voiceURI === preferredUri) ?? voices[0] ?? null;
}
