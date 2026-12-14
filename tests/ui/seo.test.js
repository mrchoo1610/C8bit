import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = 'https://c8bit.mimehub.top/';
const html = readFileSync('index.html', 'utf8');
const metadata = new Map([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]+)"/g)]
  .map(([, name, value]) => [name, value]));
const objects = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map(([, json]) => JSON.parse(json));

function assertPng(path, width, height) {
  const data = readFileSync(path);
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(data.readUInt32BE(16), width);
  assert.equal(data.readUInt32BE(20), height);
}

test('the title footer identifies the deployed package version', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const footer = html.match(/<footer class="title-credit">([\s\S]*?)<\/footer>/)[1];
  assert.ok(footer.includes(`<small class="game-version">v${version}</small>`));
});

test('Vietnamese landing page describes the game before JavaScript runs', () => {
  assert.match(html, /<html lang="vi">/);
  assert.match(html, /<title>C8bit – .+<\/title>/);
  assert.ok(metadata.get('description').includes('C8bit'));
  assert.equal(html.match(/<h1>/g)?.length, 1);
  assert.ok(html.includes('<h1>C8bit</h1>'));
  assert.ok(html.includes(`rel="canonical" href="${site}"`));
  assert.doesNotMatch(metadata.get('robots'), /noindex/);
  assert.match(readFileSync('tests/browser/index.html', 'utf8'), /name="robots" content="noindex/);
  assert.ok(readFileSync('sitemap.xml', 'utf8').includes(`<loc>${site}</loc>`));
  assert.ok(readFileSync('robots.txt', 'utf8').includes(`Sitemap: ${site}sitemap.xml`));
});

test('structured data and social previews use the public game URL and a real 1200x630 image', () => {
  const game = objects.find((o) => o['@type'] === 'VideoGame');
  const website = objects.find((o) => o['@type'] === 'WebSite');
  assert.equal(website.mainEntity['@id'], game['@id']);
  for (const obj of [game, website]) {
    assert.equal(obj.url, site);
    assert.equal(obj.name, 'C8bit');
  }
  assert.equal(metadata.get('og:url'), site);
  assert.equal(metadata.get('twitter:card'), 'summary_large_image');
  assert.equal(game.image, metadata.get('og:image'));
  assert.equal(game.image, metadata.get('twitter:image'));
  assert.ok(game.image.startsWith(site));
  assertPng(game.image.slice(site.length), 1200, 630);
  assert.equal(metadata.get('og:image:width'), '1200');
  assert.equal(metadata.get('og:image:height'), '630');
});

test('favicon, Apple touch icon and manifest reference matching asset sizes', () => {
  for (const path of ['favicon.ico', 'favicon.svg', 'icons/c8bit-96.png', 'icons/c8bit-180.png', 'site.webmanifest']) {
    assert.ok(html.includes(`href="${path}"`), path);
  }
  assert.match(readFileSync('favicon.svg', 'utf8'), /viewBox="0 0 16 16"/);
  const ico = readFileSync('favicon.ico');
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  assert.deepEqual([ico[6], ico[22], ico[38]], [16, 32, 48]);
  assertPng('icons/c8bit-96.png', 96, 96);
  assertPng('icons/c8bit-180.png', 180, 180);
  const manifest = JSON.parse(readFileSync('site.webmanifest', 'utf8'));
  assert.equal(manifest.name, 'C8bit');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((item) => item.sizes === `${size}x${size}`);
    assertPng(icon.src, size, size);
  }
});
