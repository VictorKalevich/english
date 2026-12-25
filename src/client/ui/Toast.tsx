import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';

export const toastMessage = signal<string | null>(null);

export function showToast(message: string): void {
  toastMessage.value = message;
}

export function Toast() {
  const message = toastMessage.value;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => (toastMessage.value = null), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return (
    <div class="ds-toast" role="status">
      {message}
    </div>
  );
}
