// Screen controller: shows one view at a time (title, help, settings, pause, gameOver, victory), owns selection
// (keyboard W/S/arrows, hover, tap), Enter/Space activate, Esc back, and the non-blocking floor intro card.
// Content lives in screen-views.js, nav rules in menu-model.js, text drawing in pixel-dom.js.
import { createMenu, menuStep, navKey, selectIndex } from './menu-model.js';
import { VIEWS } from './screen-views.js';
import { el, ptext, textScales } from './pixel-dom.js';
import { THEME } from './theme.js';
import { SKY_H, SKY_W, TOWER_CX } from './skyline.js';

const FADE_MS = 220;
const INTRO_MS = 1500;

/**
 * handlers: { intro, credit, settings, onStart, onResume, onRestart, onRestartFloor, onMenu, floorTimes() }.
 * Returns { current, isOpen, show(name, game, { from }), hide, floorIntro(title, sub), hideIntro, tick(ms) }.
 */
export function createScreens(handlers) {
  const root = el('div', 'screens');
  root.id = 'screens';
  const intro = el('div', 'floor-intro plate');
  document.body.append(root, intro);

  let cur = null; // { name, view, menu, from, game }
  let hideTimer = 0;
  let introTimer = 0;

  function paintSelection() {
    cur.view.items.forEach((it, i) => it.el.classList.toggle('sel', i === cur.menu.sel));
  }

  function select(i) {
    if (!cur) return;
    const next = selectIndex(cur.menu, i);
    if (next.sel !== cur.menu.sel) {
      cur.menu = next;
      paintSelection();
    }
  }

  function perform(action) {
    if (!action || !cur) return;
    const v = cur.view;
    const id = action.id;
    if (action.type === 'activate') v.activate(id);
    else if (action.type === 'adjust') v.adjust(id, action.dir);
    else if (action.type === 'back') v.back();
  }

  function wire(view) {
    view.items.forEach((it, i) => {
      it.el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') select(i); }); // hover = select
      it.el.addEventListener('click', () => {
        it.el.blur();
        select(i);
        perform(menuStep(cur.menu, 'enter').action);
      });
    });
  }

  function fitSkyline() {
    const k = Math.max(1, Math.ceil(window.innerWidth / SKY_W)); // cover the width; tall screens leave the (same-coloured) sky band empty on top
    // wide screens: the menu sits left, so the tower goes to ~70% of the width; narrow ones centre it
    const frac = window.innerWidth >= 900 ? 0.7 : 0.5;
    const left = Math.min(0, Math.max(window.innerWidth - SKY_W * k, window.innerWidth * frac - TOWER_CX * k));
    root.style.setProperty('--sky-k', String(k));
    root.style.setProperty('--sky-left', `${Math.round(left)}px`);
  }

  const api = {
    get current() { return cur?.name ?? null; },
    isOpen: () => cur !== null,
    show(name, game, opts = {}) {
      clearTimeout(hideTimer);
      root.textContent = '';
      const ctx = { h: handlers, sc: textScales(), game, from: opts.from, go: (n, o) => api.show(n, cur?.game ?? game, o) };
      const view = VIEWS[name](ctx);
      root.append(view.node);
      cur = { name, view, menu: createMenu(view.items.map((i) => i.def)), from: opts.from, game };
      root.dataset.screen = name;
      root.dataset.bg = opts.from === 'title' ? 'solid' : ''; // help/settings opened from the title keep a plain night backdrop
      wire(view);
      paintSelection();
      fitSkyline();
      root.classList.add('open');
      document.activeElement?.blur?.();
    },
    hide() {
      if (!cur) return;
      cur = null;
      root.classList.remove('open');
      hideTimer = setTimeout(() => { if (!cur) root.textContent = ''; }, FADE_MS);
    },
    /** Floor intro card (non-blocking, 1.5 s): title line + objective line. */
    floorIntro(title, sub) {
      clearTimeout(introTimer);
      const sc = textScales();
      intro.replaceChildren(
        ptext(title, { scale: sc.head, color: THEME.amber }),
        ptext(sub, { scale: sc.body, color: THEME.hudText }),
      );
      intro.classList.remove('show');
      void intro.offsetWidth; // restart the CSS animation
      intro.classList.add('show');
      introTimer = setTimeout(() => intro.classList.remove('show'), INTRO_MS);
    },
    hideIntro() {
      clearTimeout(introTimer);
      intro.classList.remove('show');
    },
    /** Per-frame hook (title skyline flicker). */
    tick(ms) {
      cur?.view.tick?.(ms);
    },
  };

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target.closest?.('.online')) return;
    if (cur?.view.capturing?.()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) cur.view.capture(e.key.toLowerCase());
      return;
    }
    if (!cur || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLAnchorElement && e.key === 'Enter') return;
    const key = navKey(e.key);
    if (!key) return;
    const step = menuStep(cur.menu, key);
    e.preventDefault();
    e.stopImmediatePropagation(); // the game's own keydown handlers (pause toggle etc.) must not see menu keys
    cur.menu = step.menu;
    paintSelection();
    cur.view.items[cur.menu.sel]?.el.scrollIntoView({ block: 'nearest' });
    perform(step.action);
  }, true);

  window.addEventListener('resize', () => { if (cur) fitSkyline(); });
  document.addEventListener('fullscreenchange', () => {
    if (cur?.name === 'title' || cur?.name === 'pause') api.show(cur.name, cur.game);
  });
  return api;
}
