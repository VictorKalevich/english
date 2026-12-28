import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const headers = readFileSync(join(import.meta.dirname, '..', '..', 'public', '_headers'), 'utf8');

describe('заголовки статических файлов (public/_headers)', () => {
  it('CSP только со своего источника, без фреймов и чужих скриптов', () => {
    const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('service worker не кешируется, файлы не помечены неизменяемыми: их хранит service worker (research R5)', () => {
    expect(headers).toMatch(/\/sw\.js\n\s+Cache-Control: no-cache/);
    expect(headers).not.toContain('immutable');
  });
});
