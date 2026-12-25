import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const clientDir = join(root, 'src', 'client');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

const rules: Array<[string, RegExp]> = [
  ['«сырой» цвет', /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/],
  ['размер в px', /\b\d+(\.\d+)?px\b/],
  ['инлайн-стиль не через --ds-*', /style=\{\{(?![^}]*--ds-)[^}]*\}\}|style="(?![^"]*--ds-)[^"]*"/],
];

describe('дизайн-система: только токены и компоненты (принцип VI)', () => {
  const sources = files(clientDir);

  it('в клиенте есть файлы', () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  for (const [label, pattern] of rules) {
    it(`нет: ${label}`, () => {
      const hits = sources.flatMap((path) =>
        readFileSync(path, 'utf8')
          .split('\n')
          .map((line, i) => ({ line, i }))
          .filter(({ line }) => pattern.test(line))
          .map(({ line, i }) => `${relative(root, path)}:${i + 1}: ${line.trim()}`),
      );
      expect(hits).toEqual([]);
    });
  }
});
