'use strict';
// Çevrimdışı listesi: sayfanın istediği her dosya saklanmalı, listedeki her dosya gerçekten olmalı
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const listed = [...read('sw.js').match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const used = (html) => [...html.matchAll(/<(?:script|link)[^>]*(?:src|href)="([^"]+)"/g)].map((m) => m[1]);

test('ana sayfanın bütün dosyaları çevrimdışı listesinde', () => {
  const css = ['css/base.css', 'css/style.css'].flatMap((f) => [...read(f).matchAll(/url\((\.\.[^)]+)\)/g)].map((m) => path.posix.join('css', m[1])));
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src);
  const need = new Set([...used(read('index.html')), ...css, ...icons]);
  assert.ok(need.size > 20);
  assert.deepEqual([...need].filter((f) => !listed.includes(f)), []);
});

test('listedeki her dosya var, iki kez yazılmamış ve kullanılıyor', () => {
  assert.equal(new Set(listed).size, listed.length);
  for (const f of listed) assert.ok(fs.existsSync(path.join(root, f === './' ? 'index.html' : f)), f);
  const all = read('index.html') + read('css/base.css') + read('css/style.css') + read('manifest.webmanifest');
  for (const f of listed) if (f !== './') assert.ok(all.includes(path.basename(f)), f);
});

test('telefon sayfasının istediği her dosya var', () => {
  const need = used(read('t/index.html'));
  assert.ok(need.length > 8);
  for (const f of need) assert.ok(fs.existsSync(path.join(root, 't', f)), f);
});
