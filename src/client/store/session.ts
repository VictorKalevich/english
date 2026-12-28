import { signal } from '@preact/signals';

export interface Me {
  user: { id: string; email: string; name: string; image?: string | null };
  isAdmin: boolean;
}

/** `undefined` — ещё не знаем, `null` — не вошёл. */
export const me = signal<Me | null | undefined>(undefined);
