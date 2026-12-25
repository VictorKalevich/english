import { normalize } from '../../shared/content/validate.ts';

/** Ищет форму выражения в тексте без учёта регистра; «…» в форме — место для своих слов. */
function findRanges(text: string, form: string): Array<[number, number]> | null {
  const lower = text.toLowerCase().replace(/[’‘]/g, "'");
  const parts = normalize(form)
    .split('…')
    .map((p) => p.trim())
    .filter(Boolean);
  const ranges: Array<[number, number]> = [];
  let from = 0;
  for (const part of parts) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}'])(${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s,]+')})(?=$|[^\\p{L}\\p{N}'])`, 'iu');
    const match = pattern.exec(lower.slice(from));
    if (!match) return null;
    const start = from + match.index + match[1]!.length;
    ranges.push([start, start + match[2]!.length]);
    from = start + match[2]!.length;
  }
  return ranges.length ? ranges : null;
}

/** Текст эталона с выделенным выражением (ds-exercise__target). */
export function Highlight({ text, forms }: { text: string; forms: string[] }) {
  const ranges = forms.map((form) => findRanges(text, form)).find(Boolean);
  if (!ranges) return <>{text}</>;
  const nodes = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) nodes.push(text.slice(at, start));
    nodes.push(<span class="ds-exercise__target">{text.slice(start, end)}</span>);
    at = end;
  }
  nodes.push(text.slice(at));
  return <>{nodes}</>;
}
