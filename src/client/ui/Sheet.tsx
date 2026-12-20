import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';

/** Шторка дизайн-системы: снизу на телефоне, по центру на компьютере. Закрывается фоном и Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.body.classList.add('ds-root--locked');
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('ds-root--locked');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <>
      <div class="ds-overlay" onClick={onClose} />
      <div class="ds-sheet ds-stack" role="dialog" aria-modal="true" aria-label={title}>
        <div class="ds-sheet__handle" />
        <p class="ds-subtitle">{title}</p>
        {children}
      </div>
    </>
  );
}
