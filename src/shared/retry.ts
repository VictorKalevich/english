const FIRST_MS = 5_000;
const LONGEST_MS = 60_000;

/**
 * Через сколько повторить неудачную отправку (specs/016-cloudflare-load, FR-124). `status` 0 — нет сети: проверяем её
 * часто. После ошибки сервера ждём с каждым разом вдвое дольше. `null` — повтор не поможет: запрос отклонён.
 */
export function retryDelay(status: number, failures: number): number | null {
  if (status === 0) return FIRST_MS;
  if (status < 500 && status !== 408 && status !== 429) return null;
  return Math.min(LONGEST_MS, FIRST_MS * 2 ** (failures - 1));
}
