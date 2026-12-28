import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { ContentInput, SourceFile } from '../src/shared/content/validate.ts';

export const repoRoot = join(import.meta.dirname, '..');

function readJson(root: string, path: string): SourceFile {
  const rel = relative(root, path).split(sep).join('/');
  try {
    return { path: rel, data: JSON.parse(readFileSync(path, 'utf8')) };
  } catch (error) {
    return { path: rel, data: null, parseError: (error as Error).message };
  }
}

function jsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return jsonFiles(path);
      return name.endsWith('.json') ? [path] : [];
    });
}

/** Читает content/ относительно root (по умолчанию — корень репозитория). */
export function loadContent(root = repoRoot, dir = 'content'): ContentInput {
  const base = join(root, dir);
  const optional = (name: string) => (existsSync(join(base, name)) ? readJson(root, join(base, name)) : null);
  return {
    stages: optional('stages.json'),
    topics: jsonFiles(join(base, 'topics')).map((path) => readJson(root, path)),
    speaking: jsonFiles(join(base, 'speaking')).map((path) => readJson(root, path)),
    interview: optional('interview.json'),
  };
}
