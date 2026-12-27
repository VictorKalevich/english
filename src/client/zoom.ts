/** Второе касание — не позже 300 мс после первого и рядом с ним. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 30;
/** Два быстрых нажатия на кнопки («Показать ответ», затем оценка) — не двойное касание. */
const INTERACTIVE = 'button, a, input, select, textarea';

let resetting = false;

function nextFrames(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** Chrome применяет новые ограничения масштаба только при пересчёте вёрстки — его вызывает пустой элемент. */
async function applyViewport(meta: HTMLMetaElement, content: string): Promise<void> {
  const spacer = document.createElement('div');
  meta.content = content;
  document.body.append(spacer);
  await nextFrames();
  spacer.remove();
}

/**
 * Возвращает масштаб страницы к исходному. Команды для этого в браузерах нет, масштаб двигают только ограничения в
 * meta viewport. Safari на iPhone не учитывает maximum-scale, но страницу на минимальном масштабе переводит на новый
 * минимум, поэтому минимум сначала поднимается до текущего масштаба и только потом опускается до 1.
 */
async function resetZoom(): Promise<void> {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const scale = window.visualViewport?.scale ?? 1;
  if (!meta || resetting || scale <= 1.01) return;
  resetting = true;
  const initial = meta.content;
  await applyViewport(meta, `${initial}, minimum-scale=${scale}`);
  await applyViewport(meta, `${initial}, minimum-scale=1, maximum-scale=1`);
  await applyViewport(meta, initial);
  resetting = false;
}

/** Двойное касание возвращает исходный масштаб; увеличение им отключено в дизайн-системе (`touch-action`). */
export function startZoomReset(): void {
  let last: { at: number; x: number; y: number } | null = null;
  document.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) {
      last = null;
      return;
    }
    const tap = { at: event.timeStamp, x: event.clientX, y: event.clientY };
    const double = last && tap.at - last.at <= DOUBLE_TAP_MS && Math.hypot(tap.x - last.x, tap.y - last.y) <= DOUBLE_TAP_DISTANCE;
    last = double ? null : tap;
    if (double) void resetZoom();
  });
}
