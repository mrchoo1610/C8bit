// IDs are the original gameplay keys. Menu, arrow and debug shortcuts stay fixed.
export const ACTIONS = Object.freeze({
  w: 'ĐI LÊN', a: 'SANG TRÁI', s: 'ĐI XUỐNG', d: 'SANG PHẢI', shift: 'ĐI NHẸ',
  e: 'TƯƠNG TÁC', r: 'NẠP ĐẠN', g: 'CHOÁNG', h: 'LỰU ĐẠN NỔ', q: 'ĐỔI VŨ KHÍ',
  1: 'VŨ KHÍ 1', 2: 'VŨ KHÍ 2', f: 'LỆNH ĐỘI',
});
const ids = Object.keys(ACTIONS);
export const DEFAULT_KEYS = Object.freeze(Object.fromEntries(ids.map(id => [id, id])));
export const keyName = key => key === ' ' ? 'SPACE' : key.toUpperCase();
export const validKey = key => typeof key === 'string' && /^(?:[a-z0-9 ]|shift)$/.test(key) && !['m', 'p', 'n'].includes(key);

export function validateKeys(raw) {
  if (!raw || !ids.every(id => validKey(raw[id])) || new Set(ids.map(id => raw[id])).size !== ids.length) return DEFAULT_KEYS;
  return Object.freeze(Object.fromEntries(ids.map(id => [id, raw[id]])));
}

export function actionKey(bindings, key) {
  if (!validKey(key)) return key;
  return ids.find(id => bindings[id] === key) ?? null;
}
