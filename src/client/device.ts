import type { Device } from '../shared/events.ts';

export function deviceKind(ua = navigator.userAgent): Device {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  return 'other';
}

/** Как `Date#getTimezoneOffset()`: минуты UTC минус местное время. */
export function tzOffset(at = new Date()): number {
  return at.getTimezoneOffset();
}
