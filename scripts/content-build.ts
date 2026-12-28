import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexItems, sortTopics, topicEntry } from '../src/shared/content/manifest.ts';
import type { ItemIndexEntry, Manifest, WorkerContentIndex } from '../src/shared/content/types.ts';
import { formatError, validateContent } from '../src/shared/content/validate.ts';
import { loadContent, repoRoot } from './content-lib.ts';

const { errors, content } = validateContent(loadContent());
if (errors.length > 0) {
  console.error(`Сборка контента остановлена — ошибок: ${errors.length}. Подробности: npm run content:check`);
  for (const error of errors.slice(0, 20)) console.error(`  ${formatError(error)}`);
  process.exit(1);
}

const outDir = join(repoRoot, 'public', 'content');
const generatedDir = join(repoRoot, 'src', 'worker', 'generated');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'topics'), { recursive: true });
mkdirSync(join(outDir, 'speaking'), { recursive: true });
mkdirSync(generatedDir, { recursive: true });

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

function emit(dir: string, name: string, data: unknown): string {
  const json = JSON.stringify(data);
  const file = `${dir}/${name}.${hash(json)}.json`;
  writeFileSync(join(outDir, file), json);
  return file;
}

const topics = sortTopics(content.topics);
const items: ItemIndexEntry[] = indexItems(topics);
const topicEntries = topics.map((topic) => topicEntry(topic, emit('topics', topic.id, topic)));

const speakingFiles: Record<string, string> = {};
for (const stage of content.stages) {
  const tasks = content.speaking.filter((task) => task.stage === stage.id);
  speakingFiles[String(stage.id)] = emit('speaking', String(stage.id), { stage: stage.id, tasks });
}

const body = {
  stages: content.stages,
  topics: topicEntries,
  items,
  speaking: content.speaking.map((task) => ({ id: task.id, stage: task.stage, format: task.format })),
  speakingFiles,
  interview: content.interview,
};
const version = hash(JSON.stringify(body));
const manifest: Manifest = { version, ...body };
writeFileSync(join(outDir, `manifest.${version}.json`), JSON.stringify(manifest));

const workerIndex: WorkerContentIndex = { version, subjects: {} };
for (const item of items) workerIndex.subjects[item.id] = { stage: item.stage, group: item.group, kind: item.kind, topic: item.topic };
for (const task of content.speaking) workerIndex.subjects[task.id] = { stage: task.stage, group: 'speaking', kind: task.format };
writeFileSync(join(generatedDir, 'content-index.json'), JSON.stringify(workerIndex));

console.log(`Контент собран: версия ${version}, тем ${topics.length}, выражений ${items.length}, заданий на говорение ${content.speaking.length}.`);
