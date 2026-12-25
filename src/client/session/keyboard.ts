import { useEffect, useRef } from 'preact/hooks';
import type { Rating } from '../../shared/events.ts';

const RATING_CODES: Record<string, Rating> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Numpad1: 1,
  Numpad2: 2,
  Numpad3: 3,
  Numpad4: 4,
};

export interface KeyHandlers {
  onRate?: (rating: Rating) => void;
  onReveal?: () => void;
}

/**
 * Клавиши 1–4 — оценка, пробел и Enter — «Показать ответ» (research.md R11).
 * Слушатель один на экран, а действия берутся из ref: нажатие сразу после перерисовки не теряется.
 */
export function useSessionKeys(handlers: KeyHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const { onRate, onReveal } = ref.current;
      const rating = RATING_CODES[event.code];
      if (rating && onRate) {
        event.preventDefault();
        onRate(rating);
      } else if ((event.code === 'Space' || event.code === 'Enter') && onReveal) {
        if (target?.tagName === 'BUTTON' && event.code === 'Enter') return;
        event.preventDefault();
        onReveal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
