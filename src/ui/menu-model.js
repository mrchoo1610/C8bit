// Pure menu navigation state machine (no DOM). A menu is { items, sel }; items are { id, kind, disabled? } with kind
// 'button' | 'slider' | 'toggle' | 'choice'. menuStep() maps one nav key to a new menu + an optional action.
// Nav keys: 'up' | 'down' | 'left' | 'right' | 'enter' | 'back'.
export const NAV_KEYS = Object.freeze({
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
  enter: 'enter', ' ': 'enter', escape: 'back', backspace: 'back',
});

/** KeyboardEvent.key -> nav key or null. */
export const navKey = (key) => NAV_KEYS[String(key).toLowerCase()] ?? null;

const enabled = (item) => item && !item.disabled;

/** First enabled index at/after `from` (wrapping); -1 when none. */
function firstEnabled(items, from = 0) {
  for (let i = 0; i < items.length; i++) {
    const j = (from + i) % items.length;
    if (enabled(items[j])) return j;
  }
  return -1;
}

export function createMenu(items, sel = 0) {
  return { items, sel: Math.max(0, firstEnabled(items, Math.min(Math.max(0, sel), Math.max(0, items.length - 1)))) };
}

/** Move the selection by dir (+1 / -1), wrapping and skipping disabled items. */
export function moveSelection(menu, dir) {
  const n = menu.items.length;
  if (n === 0) return menu;
  let j = menu.sel;
  for (let i = 0; i < n; i++) {
    j = (j + dir + n) % n;
    if (enabled(menu.items[j])) return { ...menu, sel: j };
  }
  return menu;
}

/** Hover / touch: select item i when it exists and is enabled. */
export function selectIndex(menu, i) {
  return enabled(menu.items[i]) ? { ...menu, sel: i } : menu;
}

/**
 * One key press. Returns { menu, action }: action is null or
 * { type: 'activate' | 'adjust' | 'back', id?, dir? }. left/right adjust slider/choice items; on toggles they flip it;
 * enter activates buttons and toggles/choices (choice cycles forward).
 */
export function menuStep(menu, key) {
  const item = menu.items[menu.sel];
  switch (key) {
    case 'up': return { menu: moveSelection(menu, -1), action: null };
    case 'down': return { menu: moveSelection(menu, 1), action: null };
    case 'back': return { menu, action: { type: 'back' } };
    case 'left':
    case 'right': {
      const dir = key === 'left' ? -1 : 1;
      if (item && enabled(item) && ['slider', 'choice', 'toggle'].includes(item.kind)) return { menu, action: { type: 'adjust', id: item.id, dir } };
      return { menu, action: null };
    }
    case 'enter': {
      if (!enabled(item)) return { menu, action: null };
      if (item.kind === 'choice' || item.kind === 'toggle') return { menu, action: { type: 'adjust', id: item.id, dir: 1 } };
      if (item.kind === 'slider') return { menu, action: null };
      return { menu, action: { type: 'activate', id: item.id } };
    }
    default: return { menu, action: null };
  }
}
