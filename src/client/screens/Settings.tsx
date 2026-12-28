import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import type { Learner } from '../../shared/api.ts';
import { api } from '../api/client.ts';
import { deviceKind } from '../device.ts';
import { setPreferredVoice, speak } from '../speech/speak.ts';
import { americanVoices, pickVoice, supported } from '../speech/voices.ts';
import { applyLearner, ensureData, learner } from '../store/data.ts';
import { showToast } from '../ui/Toast.tsx';

const SAMPLE = "Hi! I'm your English coach. Let's practice speaking every day.";

const HOW_TO: Record<ReturnType<typeof deviceKind>, string> = {
  ios: 'iPhone: Safari даёт сайтам только встроенные голоса. Скачанные в настройках (Ava, Zoe) здесь обычно не появляются, а встроенный голос после загрузки его улучшенной версии может пропасть из списка.',
  android: 'Android: Настройки → Специальные возможности → Синтез речи → Google → Установить голосовые данные → English (United States).',
  windows: 'Windows: в Edge доступны онлайн-голоса Natural (Ava, Jenny, Guy) — они звучат лучше всего. Ещё голоса: Параметры → Время и язык → Речь → Добавить голоса.',
  other: 'Установи голос English (United States) в настройках речи своей системы.',
};

/** Голос и автопроигрывание эталона (FR-039). */
export function Settings() {
  const { route } = useLocation();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState<string | null>(null);
  const [autoplay, setAutoplay] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    ensureData().then(
      () => {
        setVoiceUri(learner.value?.voiceUri ?? null);
        setAutoplay(learner.value?.autoplay ?? true);
      },
      () => undefined,
    );
    void americanVoices().then(setVoices);
  }, []);

  const current = pickVoice(voices, voiceUri);

  const save = async () => {
    setSaving(true);
    try {
      const { learner: updated } = await api<{ learner: Learner }>('/me/settings', { method: 'PUT', body: { voiceUri, autoplay } });
      applyLearner(updated);
      setPreferredVoice(updated.voiceUri);
      showToast('Настройки сохранены');
      route('/');
    } catch {
      showToast('Не удалось сохранить — проверь связь');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <h1 class="ds-title">Настройки</h1>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Голос</span>
        {!supported() || voices.length === 0 ? (
          <p class="ds-text-muted">В этом браузере нет американского голоса. Эталоны будут видны текстом.</p>
        ) : (
          <>
            <label class="ds-field">
              <span class="ds-field__label">Американский голос</span>
              <select
                class="ds-select"
                value={current?.voiceURI ?? ''}
                onChange={(e) => {
                  const uri = (e.target as HTMLSelectElement).value;
                  setVoiceUri(uri);
                  setPreferredVoice(uri);
                }}
              >
                {voices.map((voice) => (
                  <option value={voice.voiceURI}>
                    {voice.name}
                    {voice.localService ? '' : ' · онлайн'}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button class="ds-btn ds-btn--secondary" type="button" onClick={() => void speak(SAMPLE)}>
                Послушать пример
              </button>
            </div>
          </>
        )}
        <p class="ds-text-sm ds-text-muted">{HOW_TO[deviceKind()]}</p>
      </section>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Эталон</span>
        <div class="ds-row ds-row--between">
          <span>Проигрывать эталон сразу после «Показать ответ»</span>
          <button class="ds-toggle" type="button" aria-pressed={autoplay} onClick={() => setAutoplay(!autoplay)}>
            {autoplay ? 'Да' : 'Нет'}
          </button>
        </div>
      </section>
      <button class="ds-btn ds-btn--block" type="button" disabled={saving} onClick={() => void save()}>
        Сохранить
      </button>
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        Назад
      </button>
    </main>
  );
}
