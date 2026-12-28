import { formatError, validateContent } from '../src/shared/content/validate.ts';
import { loadContent } from './content-lib.ts';

const { errors, report } = validateContent(loadContent());

if (errors.length > 0) {
  console.error(`Контент не прошёл проверку — ошибок: ${errors.length}\n`);
  for (const error of errors) console.error(`  ${formatError(error)}`);
  process.exit(1);
}

const line = (map: Record<string, number>) =>
  Object.entries(map)
    .map(([key, value]) => `${key}: ${value}`)
    .join(', ') || '—';

console.log('Контент в порядке.');
console.log(`  Темы: ${report.topics}; выражения: ${report.items}`);
console.log(`  По этапам: ${line(report.itemsByStage)}`);
console.log(`  По группам: ${line(report.itemsByGroup)}`);
console.log(`  По видам: ${line(report.itemsByKind)}`);
console.log(`  Говорение: ${line(report.speakingByFormat)}`);
console.log(`  Дорожка собеседований: тем ${report.interviewTopics}`);
