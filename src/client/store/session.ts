import { signal } from '@preact/signals';
import { api, ApiError } from '../api/client.ts';

export interface Me {
  user: { id: string; email: string; name: string; image?: string | null };
  isAdmin: boolean;
}

/** `undefined` — ещё не знаем, `null` — не вошёл. */
export const me = signal<Me | null | undefined>(undefined);

export async function loadMe(): Promise<void> {
  try {
    me.value = await api<Me>('/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) me.value = null;
    else throw error;
  }
}
