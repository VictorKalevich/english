// Рендер PNG-иконок приложения из public/icons/icon.svg: npm run icons
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'public', 'icons');
const svg = readFileSync(join(dir, 'icon.svg'), 'utf8');
const BLUE = '#2563eb';

/** `inset` — доля поля вокруг знака: у maskable-иконки безопасная зона — круг 80%. */
const targets = [
  { file: 'apple-touch-icon.png', size: 180, inset: 0, square: true },
  { file: 'icon-192.png', size: 192, inset: 0, square: false },
  { file: 'icon-512.png', size: 512, inset: 0, square: false },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.1, square: true },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, inset, square } of targets) {
  const body = square ? svg.replace('rx="112"', 'rx="0"') : svg;
  const pad = Math.round(size * inset);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:${square ? BLUE : 'transparent'}"><div style="padding:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px">${body.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  await page.screenshot({ path: join(dir, file), omitBackground: !square });
  console.log(`${file}: ${size}×${size}`);
}
await browser.close();
