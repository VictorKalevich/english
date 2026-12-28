/** Плавно подводит экран к элементу; `nearest` — только если он не поместился (на телефоне оценки иначе ниже края, FR-038). */
export function bringIntoView(element: HTMLElement | null, block: 'nearest' | 'start'): void {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element?.scrollIntoView({ block, behavior: calm ? 'auto' : 'smooth' });
}
