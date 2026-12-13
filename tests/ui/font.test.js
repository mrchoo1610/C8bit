import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { glyphFor, hasGlyph, measureText, textUnits } from '../../src/ui/pixel/font.js';
import { GLYPHS } from '../../src/ui/pixel/font-data.js';

test('measureText: glyph widths plus 1 px between, scaled', () => {
  assert.equal(measureText('', 1), 0);
  assert.equal(measureText('A', 1), 5);
  assert.equal(measureText('AB', 1), 11);
  assert.equal(measureText('AB', 2), 22);
  assert.equal(measureText('1 2', 1), 5 + 1 + 3 + 1 + 5); // space is 3 wide
  assert.equal(measureText('Đ', 1), 6);
  assert.equal(measureText('Ơ', 1), 6);
  assert.equal(measureText('ab', 1), measureText('AB', 1)); // lower case is uppercased
  assert.equal(textUnits('ă'), 5);
});

test('digits are tabular (same width)', () => {
  for (let d = 0; d <= 9; d++) assert.equal(glyphFor(String(d)).w, 5);
});

test('every base glyph is 7 rows with a constant width', () => {
  for (const [ch, rows] of Object.entries(GLYPHS)) {
    assert.equal(rows.length, 7, ch);
    assert.ok(rows.every((r) => r.length === rows[0].length), ch);
  }
});

test('Vietnamese: all 134 uppercase letters compose (no box fallback)', () => {
  const base = 'AĂÂBCDĐEÊGHIKLMNOÔƠPQRSTUƯVXY';
  const tones = ['', '́', '̀', '̉', '̃', '̣'];
  let n = 0;
  for (const b of base) {
    for (const t of tones) {
      const ch = (b + t).normalize('NFC');
      assert.ok(hasGlyph(ch), `missing ${ch}`);
      n++;
    }
  }
  assert.equal(n, base.length * tones.length);
});

test('tone marks add pixels above (or below for dot) without moving the base', () => {
  const a = glyphFor('A');
  const acute = glyphFor('Á');
  assert.ok(acute.px.length > a.px.length);
  assert.ok(acute.px.some(([, y]) => y < 0));
  assert.ok(glyphFor('Ạ').px.some(([, y]) => y > 6));
  const stacked = glyphFor('Ấ'); // circumflex + acute stay above the cap line
  assert.ok(stacked.px.filter(([, y]) => y < 0).length >= 5);
  assert.ok(stacked.px.every(([, y]) => y >= -4 && y <= 6));
});

test('unknown char falls back to a box and does not throw', () => {
  assert.equal(hasGlyph('€'), false);
  const g = glyphFor('€');
  assert.equal(g.known, false);
  assert.equal(g.w, 5);
  assert.ok(g.px.length > 10);
  assert.equal(measureText('€', 1), 5);
  assert.doesNotThrow(() => measureText('😀 ¤', 2));
});

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

test('every letter used in the game strings (src/core + src/ui + main) has a glyph', () => {
  const files = [...walk('src/core'), ...walk('src/ui'), 'src/main.js'].filter((f) => !f.includes('font-data'));
  const missing = new Set();
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      for (const ch of m[2].toUpperCase()) {
        if (/\p{L}/u.test(ch) && !hasGlyph(ch)) missing.add(`${ch} (${f})`);
      }
    }
  }
  assert.deepEqual([...missing], []);
});

test('punctuation used by the HUD has glyphs', () => {
  for (const ch of ' ·:/-+%×!?()⌜⌝⌞⌟—.,') assert.ok(hasGlyph(ch), ch);
});
