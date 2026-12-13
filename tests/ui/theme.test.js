import test from 'node:test';
import assert from 'node:assert/strict';
import { applyColorblind, BASE_THEME, cssVarName, dangerOr, fontScale, GRID, hudUnit, installCssVars, isColorblind, paletteTokens, safeOr, snap, THEME, withAlpha } from '../../src/ui/theme.js';

test('palette tokens from the spec', () => {
  assert.equal(THEME.hudBg, 'rgba(10,14,12,0.72)');
  assert.equal(THEME.hudLine, '#3d4a3f');
  assert.equal(THEME.hudText, '#e8e2c8');
  assert.equal(THEME.amber, '#f2b33d');
  assert.equal(THEME.amberDim, '#8a6a2a');
  assert.equal(THEME.danger, '#e04a3a');
  assert.equal(THEME.safe, '#6fcf6a');
  assert.equal(THEME.team, '#5fb4e8');
  assert.equal(THEME.muted, '#7d8578');
  assert.ok(Object.isFrozen(BASE_THEME));
});

test('css variable names are kebab-case', () => {
  assert.equal(cssVarName('hudBg'), '--hud-bg');
  assert.equal(cssVarName('amberDim'), '--amber-dim');
  assert.equal(cssVarName('safe'), '--safe');
});

test('installCssVars exports every token', () => {
  const set = {};
  installCssVars({ style: { setProperty: (k, v) => { set[k] = v; } } });
  assert.equal(Object.keys(set).length, Object.keys(THEME).length);
  assert.equal(set['--amber'], THEME.amber);
  assert.equal(set['--hud-line'], THEME.hudLine);
});

test('spacing grid and font scale helpers', () => {
  assert.equal(GRID, 4);
  assert.equal(snap(5), 8);
  assert.equal(snap(8), 8);
  assert.equal(fontScale(), 1);
  assert.equal(fontScale(true), 2);
  assert.equal(hudUnit(1280, 800), 2);
  assert.equal(hudUnit(375, 812, true), 1);
  assert.equal(hudUnit(812, 375, true), 1);
});

test('colorblind palette swaps danger/safe live and restores', () => {
  const set = {};
  applyColorblind(true, { style: { setProperty: (k, v) => { set[k] = v; } } });
  assert.equal(isColorblind(), true);
  assert.equal(THEME.danger, '#ff8a1f');
  assert.equal(THEME.safe, '#3d8bff');
  assert.equal(set['--danger'], '#ff8a1f');
  assert.equal(set['--safe'], '#3d8bff');
  assert.equal(THEME.amber, BASE_THEME.amber, 'other tokens untouched');
  assert.equal(dangerOr('#ff4a4a'), '#ff8a1f');
  assert.equal(safeOr('#4aff8a'), '#3d8bff');
  applyColorblind(false);
  assert.equal(THEME.danger, '#e04a3a');
  assert.equal(dangerOr('#ff4a4a'), '#ff4a4a');
  assert.deepEqual(paletteTokens(false), { ...BASE_THEME });
});

test('withAlpha converts hex to rgba', () => {
  assert.equal(withAlpha('#ff8a1f', 0.5), 'rgba(255,138,31,0.500)');
});
