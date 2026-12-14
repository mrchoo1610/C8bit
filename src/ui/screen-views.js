// DOM content of every screen (title, help, settings, pause, results) in the Tactical HUD look. Each builder returns
// { node, items: [{ def, el, ... }], activate(id), adjust(id, dir), back(), refresh?() }; navigation lives in screens.js.
import { getPortrait, PORTRAIT_H, PORTRAIT_W } from './pixel/sprites.js';
import { THEME } from './theme.js';
import { glyphFor, TEXT_CAP } from './pixel/font.js';
import { el, iconEl, ptext, setPtext, textScales } from './pixel-dom.js';
import { createSkyline } from './skyline.js';
import { cycleChoice, SCALE_CHOICES, TOUCH_CHOICES } from '../services/settings.js';
import { floorTimeRows, formatFloorTime, resultRows, starCriteria, starRating } from './results.js';
import { formatTime } from './ui-math.js';
import { difficulty, difficulties } from '../core/difficulty.js';
import { badges } from '../services/history.js';
import { profilePanel } from './profile.js';
import { ACTIONS, actionKey, DEFAULT_KEYS, keyName, validKey } from '../services/bindings.js';

const SEG = 10; // slider segments

export const DESKTOP_HELP = [
  ['WASD / MŨI TÊN', 'DI CHUYỂN'], ['CHUỘT', 'NGẮM, BẤM = BẮN'], ['SHIFT', 'ĐI NHẸ (ÊM)'], ['R', 'NẠP ĐẠN'],
  ['E', 'CỬA / CẦU THANG'], ['G', 'NÉM CHOÁNG'], ['H', 'NÉM LỰU ĐẠN NỔ'], ['Q / 1 / 2', 'ĐỔI VŨ KHÍ'], ['F', 'ĐỘI: BÁM / GIỮ'],
  ['ESC / P', 'TẠM DỪNG'], ['M', 'TẮT / BẬT ÂM'],
];
export const MOBILE_HELP = [
  ['CẦN TRÁI', 'DI CHUYỂN (NHẸ = ĐI)'], ['CẦN PHẢI', 'NGẮM, ĐẨY MẠNH = BẮN'], ['NẠP', 'NẠP ĐẠN'], ['CỬA', 'CỬA / CẦU THANG'],
  ['CHOÁNG', 'NÉM CHOÁNG'], ['NỔ', 'NÉM LỰU ĐẠN NỔ'], ['ĐỔI', 'ĐỔI VŨ KHÍ'], ['ĐỘI', 'BÁM / GIỮ'], ['||', 'TẠM DỪNG'],
];
export const TIPS = [
  'NÚP SAU VẬT CẢN: ĐẠN KHÔNG XUYÊN QUA, ĐỊCH KHÓ NHẮM HƠN.',
  'NÉM CHOÁNG VÀO PHÒNG TRƯỚC KHI VÀO: ĐỊCH BỊ MÙ VÀ NGHE KHÔNG RÕ.',
  'MŨI TÊN ĐỎ Ở RÌA MÀN HÌNH LÀ ĐỊCH ĐỒNG ĐỘI BÁO: KHI MŨI TÊN SÁNG LÀ ĐỊCH Ở GẦN.',
  'LỰU ĐẠN NỔ GÂY SÁT THƯƠNG CẢ ĐỒNG ĐỘI: CHẠY KHI THẤY CẢNH BÁO ĐỎ. VẬT CẢN VÀ TƯỜNG CHẮN ĐƯỢC.',
  'CON TIN CHỈ ĐƯỢC CỨU KHI KHÔNG CÒN ĐỊCH GẦN. ĐỪNG BẮN NHẦM CON TIN.',
  'HẠ HẾT ĐỊCH Ở TẦNG, RỒI ĐỨNG TRÊN CẦU THANG LÊN HOẶC BẤM E.',
];

const onOff = (v) => (v ? 'BẬT' : 'TẮT');
const SCALE_LABEL = { auto: 'TỰ ĐỘNG', 2: 'X2', 3: 'X3', 4: 'X4' };
const TOUCH_LABEL = { auto: 'TỰ ĐỘNG', on: 'BẬT', off: 'TẮT' };

// ----- menu items -----

/** One selectable row. def: { id, kind: 'button'|'toggle'|'choice'|'slider', label, primary? }. Returns { def, el, setValue(text|frac) }. */
function menuItem(def, sc, onSlide) {
  const b = el('button', `mi mi-${def.kind}${def.primary ? ' primary' : ''}`);
  b.type = 'button';
  const opts = { scale: sc.body, color: THEME.hudText, selColor: THEME.amber };
  const mk = el('span', 'mk');
  mk.append(iconEl('play', { scale: sc.body, color: THEME.amber, selColor: THEME.amber }));
  const label = ptext(def.label, opts);
  label.classList.add('ml');
  b.append(mk, label);
  const item = { def, el: b };
  if (def.kind === 'slider') {
    const track = el('span', 'sl');
    for (let i = 0; i < SEG; i++) track.append(el('i'));
    const pct = el('span', 'mv');
    pct.append(ptext('0%', opts));
    b.append(track, pct);
    item.setValue = (frac) => {
      const on = Math.round(frac * SEG);
      [...track.children].forEach((s, i) => s.classList.toggle('on', i < on));
      setPtext(pct.firstChild, `${Math.round(frac * 100)}%`, opts);
    };
    const at = (e) => {
      const r = track.getBoundingClientRect();
      onSlide(def.id, Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * SEG) / SEG);
    };
    let drag = false;
    track.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      drag = true;
      try { track.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      at(e);
    });
    track.addEventListener('pointermove', (e) => { if (drag) at(e); });
    for (const t of ['pointerup', 'pointercancel']) track.addEventListener(t, () => { drag = false; });
    track.addEventListener('click', (e) => e.stopPropagation());
  } else if (def.kind !== 'button') {
    const v = el('span', 'mv');
    v.append(ptext('-', { ...opts, color: THEME.amber, selColor: THEME.amber }));
    b.append(v);
    item.setValue = (text) => setPtext(v.firstChild, text, { ...opts, color: THEME.amber, selColor: THEME.amber });
  }
  return item;
}

function plate(cls = '') {
  return el('div', `plate ${cls}`.trim());
}

function heading(text, sc, color = THEME.amber) {
  const h = el('div', 'hd');
  h.append(ptext(text, { scale: sc.head, color }));
  return h;
}

const note = (text, sc, color = THEME.muted) => {
  const p = el('p', 'note');
  p.append(ptext(text, { scale: sc.body, color }));
  return p;
};

function itemList(defs, sc, ctx, cls = 'menu') {
  const box = el('div', cls);
  const items = defs.map((d) => menuItem(d, sc, (id, f) => ctx.onSlide?.(id, f)));
  box.append(...items.map((i) => i.el));
  return { box, items };
}

// ----- views -----

// Keep the short, case-sensitive game name independent of the descriptive page title.
function titleLogo(name, scale) {
  const logo = el('canvas', 'logo');
  logo.setAttribute('role', 'img');
  logo.setAttribute('aria-label', name);
  logo.textContent = name;
  const glyphs = [...name].map(glyphFor);
  logo.width = (glyphs.reduce((width, glyph) => width + glyph.w + 1, 0) - 1) * scale;
  logo.height = TEXT_CAP * scale;
  const g = logo.getContext('2d');
  let x = 0;
  for (const [index, glyph] of glyphs.entries()) {
    g.fillStyle = index < 2 ? THEME.amber : THEME.hudText;
    for (const [dx, dy] of glyph.px) g.fillRect((x + dx) * scale, dy * scale, scale, scale);
    x += glyph.w + 1;
  }
  return logo;
}

function titleView(ctx) {
  const sc = ctx.sc;
  const node = el('div', 'scr title');
  const sky = createSkyline(7);
  sky.canvas.className = 'sky';
  const main = el('div', 'title-main');
  const art = plate('art');
  const portrait = el('canvas', 'portrait');
  portrait.width = PORTRAIT_W;
  portrait.height = PORTRAIT_H;
  portrait.getContext('2d').drawImage(getPortrait('swat-leader', 0), 0, 0);
  art.append(portrait);
  const side = plate('title-side');
  const { intro, credit } = ctx.h;
  const heading = intro.querySelector('h1');
  heading.replaceChildren(titleLogo(heading.textContent, sc.title + 2));
  const saved = ctx.h.savedFloor();
  const defs = [
    ...(saved ? [{ id: 'continue', kind: 'button', label: 'TIẾP TỤC F' + saved, primary: true }] : []),
    { id: 'start', kind: 'button', label: 'BẮT ĐẦU', primary: !saved },
    { id: 'campaign', kind: 'choice', label: 'BẢN ĐỒ' },
    { id: 'profile', kind: 'button', label: 'HỒ SƠ' },
    { id: 'help', kind: 'button', label: 'HƯỚNG DẪN' },
    { id: 'settings', kind: 'button', label: 'CÀI ĐẶT' },
    ...fullscreenItems(),
  ];
  const { box, items } = itemList(defs, sc, ctx);
  const campaign = items.find(i => i.def.id === 'campaign');
  const showMap = () => campaign.setValue(ctx.h.settings.value('campaign') === 'archive' ? 'KHO DỮ LIỆU' : 'CƠ QUAN');
  showMap();
  side.append(intro, box, credit);
  main.append(art, side);
  node.append(sky.canvas, main, el('div', 'hintbar').appendChild(ptext('W/S HOẶC MŨI TÊN: CHỌN · ENTER: XÁC NHẬN', { scale: sc.body, color: THEME.muted })).parentNode);
  return {
    node, items, tick: (ms) => sky.tick(ms),
    activate(id) {
      if (id === 'fullscreen') return toggleFullscreen();
      if (id === 'continue') return ctx.h.onContinue();
      if (id === 'start') {
        if (!saved || window.confirm('Bắt đầu ván mới sẽ ghi đè ván đang lưu. Tiếp tục?')) ctx.h.onStart();
        return;
      }
      ctx.go(id, { from: 'title' });
    },
    adjust(id) {
      if (id !== 'campaign') return;
      ctx.h.settings.set('campaign', ctx.h.settings.value('campaign') === 'archive' ? 'classic' : 'archive');
      showMap();
    },
    back: () => {},
  };
}

function helpRows(title, rows, sc) {
  const col = plate('col');
  col.append(el('div', 'ch').appendChild(ptext(title, { scale: sc.body, color: THEME.amber })).parentNode);
  for (const [k, v] of rows) {
    const r = el('div', 'hrow');
    const key = el('span', 'hk');
    key.append(ptext(k, { scale: sc.body, color: THEME.amber }));
    const val = el('span', 'hv');
    val.append(ptext(v, { scale: sc.body, color: THEME.hudText }));
    r.append(key, val);
    col.append(r);
  }
  return col;
}

function helpView(ctx) {
  const sc = ctx.sc;
  const node = el('div', 'scr dialog plate help');
  const cols = el('div', 'cols');
  const keys = ctx.h.settings.value('bindings');
  const desktop = DESKTOP_HELP.map(([label, text]) => [
    label.replace(/WASD|SHIFT|\b[REGHQ12F]\b/g, k => k === 'WASD'
      ? [...'wasd'].map(id => keyName(keys[id])).join('') : keyName(keys[k.toLowerCase()])), text,
  ]);
  cols.append(helpRows('MÁY TÍNH', desktop, sc), helpRows('ĐIỆN THOẠI', MOBILE_HELP, sc));
  const tips = plate('col tips');
  tips.append(el('div', 'ch').appendChild(ptext('MẸO', { scale: sc.body, color: THEME.amber })).parentNode);
  for (const t of TIPS) {
    const r = el('div', 'tip');
    r.append(iconEl('play', { scale: Math.max(1, sc.body - 1), color: THEME.amberDim }), ptext(t.replace('BẤM E.', 'BẤM ' + keyName(keys.e) + '.'), { scale: sc.body, color: THEME.hudText }));
    tips.append(r);
  }
  const { box, items } = itemList([{ id: 'back', kind: 'button', label: 'QUAY LẠI', primary: true }], sc, ctx, 'menu row');
  node.append(heading('HƯỚNG DẪN', sc), cols, tips, box);
  const back = () => ctx.go(ctx.from ?? 'title');
  return { node, items, activate: back, adjust: () => {}, back };
}

function settingsView(ctx) {
  const sc = ctx.sc;
  const st = ctx.h.settings;
  const node = el('div', 'scr dialog plate settings');
  const defs = [
    { id: 'volume', kind: 'slider', label: 'ÂM LƯỢNG' },
    { id: 'muted', kind: 'toggle', label: 'TẮT TIẾNG' },
    { id: 'shake', kind: 'toggle', label: 'RUNG MÀN HÌNH' },
    { id: 'scale', kind: 'choice', label: 'ĐỘ PHÓNG PIXEL' },
    { id: 'fps', kind: 'toggle', label: 'HIỆN FPS' },
    { id: 'colorblind', kind: 'toggle', label: 'MÀU CHO NGƯỜI MÙ MÀU' },
    { id: 'touch', kind: 'choice', label: 'ĐIỀU KHIỂN CẢM ỨNG' },
    { id: 'haptics', kind: 'toggle', label: 'RUNG KHI CHẠM' },
    { id: 'buttonSize', kind: 'choice', label: 'CỠ NÚT' },
    { id: 'buttonOffset', kind: 'choice', label: 'CÁCH MÉP PHẢI' },
    { id: 'sensitivity', kind: 'choice', label: 'ĐỘ NHẠY CẦN' },
    { id: 'difficulty', kind: 'choice', label: 'ĐỘ KHÓ VÁN MỚI' },
    { id: 'bindings', kind: 'button', label: 'ĐỔI PHÍM' },
    { id: 'back', kind: 'button', label: 'QUAY LẠI', primary: true },
  ];
  const { box, items } = itemList(defs.slice(0, -2), sc, ctx, 'menu grid');
  const backList = itemList(defs.slice(-2), sc, ctx, 'menu row');
  const all = [...items, ...backList.items];
  const byId = Object.fromEntries(all.map((i) => [i.def.id, i]));
  const description = el('div', 'note');
  const refresh = () => {
    const mode = difficulty(st.value('difficulty'));
    byId.difficulty.setValue(mode.label);
    description.textContent = `Ván mới · Đội nhận ${mode.damagePercent}% sát thương và hồi ${mode.heal} HP khi lên tầng.`;
    byId.volume.setValue(st.value('volume'));
    byId.muted.setValue(onOff(st.value('muted')));
    byId.shake.setValue(onOff(st.value('shake')));
    byId.scale.setValue(SCALE_LABEL[st.value('scale')]);
    byId.fps.setValue(onOff(st.value('fps')));
    byId.colorblind.setValue(onOff(st.value('colorblind')));
    byId.touch.setValue(TOUCH_LABEL[st.value('touch')]);
    byId.haptics.setValue(onOff(st.value('haptics')));
    byId.buttonSize.setValue(st.value('buttonSize') + '%');
    byId.buttonOffset.setValue('+' + st.value('buttonOffset') + ' PX');
    byId.sensitivity.setValue(st.value('sensitivity') + '%');
  };
  const SLIDE_STEP = 0.1;
  const adjust = (id, dir) => {
    if (id === 'volume') st.set('volume', Math.round((st.value('volume') + dir * SLIDE_STEP) * 10) / 10);
    else if (id === 'scale') st.set('scale', cycleChoice(SCALE_CHOICES, st.value('scale'), dir));
    else if (id === 'touch') st.set('touch', cycleChoice(TOUCH_CHOICES, st.value('touch'), dir));
    else if (id === 'buttonSize') st.set(id, cycleChoice([100, 110, 125], st.value(id), dir));
    else if (id === 'buttonOffset') st.set(id, cycleChoice([0, 24, 48], st.value(id), dir));
    else if (id === 'sensitivity') st.set(id, cycleChoice([70, 85, 100, 115, 130], st.value(id), dir));
    else if (id === 'difficulty') st.set(id, cycleChoice(difficulties, st.value(id), dir));
    else st.set(id, !st.value(id));
    refresh();
  };
  ctx.onSlide = (id, frac) => { st.set(id, frac); refresh(); };
  node.append(heading('CÀI ĐẶT', sc), box, description, backList.box);
  refresh();
  const back = () => ctx.go(ctx.from ?? 'title');
  return { node, items: all, activate: id => id === 'bindings' ? ctx.go(id, { from: ctx.from }) : back(), adjust, back, refresh };
}

function bindingsView(ctx) {
  const { sc, h: { settings } } = ctx;
  const node = el('div', 'scr dialog plate bindings');
  const hint = el('div', 'binding-hint');
  hint.setAttribute('role', 'status');
  const defs = Object.entries(ACTIONS).map(([id, label]) => ({ id, label, kind: 'button' }));
  const { box, items } = itemList(defs, sc, ctx, 'menu binding-grid');
  const footer = itemList([
    { id: 'reset', label: 'MẶC ĐỊNH', kind: 'button' },
    { id: 'back', label: 'QUAY LẠI', kind: 'button' },
  ], sc, ctx, 'menu row');
  node.append(heading('ĐỔI PHÍM', sc), hint, box, footer.box);
  let pending = null;
  const labels = items.map(item => {
    const label = el('kbd', 'binding-value');
    item.el.append(label);
    return label;
  });
  function refresh(message = 'Chọn thao tác rồi nhấn phím mới. Esc để hủy.') {
    hint.textContent = message;
    const keys = settings.value('bindings');
    items.forEach(({ def }, i) => {
      labels[i].textContent = pending === def.id ? '…' : keyName(keys[def.id]);
    });
  }
  const back = () => ctx.go('settings', { from: ctx.from });
  function activate(id) {
    if (id === 'back') return back();
    if (id === 'reset') {
      pending = null;
      settings.set('bindings', DEFAULT_KEYS);
      return refresh('Đã khôi phục phím mặc định.');
    }
    pending = id;
    refresh('Nhấn phím mới cho ' + ACTIONS[id] + '. Esc để hủy.');
  }
  function capture(key) {
    if (key !== 'escape') {
      if (!validKey(key)) return refresh('Dùng A–Z (trừ M, N, P), 0–9, Shift hoặc Space.');
      const keys = settings.value('bindings');
      const used = actionKey(keys, key);
      if (used && used !== pending) return refresh('Phím đã dùng cho ' + ACTIONS[used] + '. Chọn phím khác.');
      settings.set('bindings', { ...keys, [pending]: key });
    }
    pending = null;
    refresh();
  }
  refresh();
  return { node, items: [...items, ...footer.items], activate, back, adjust() {}, capture, capturing: () => !!pending };
}

function fullscreenItems() {
  if (!document.fullscreenEnabled && (navigator.standalone || matchMedia('(display-mode: standalone)').matches)) return [];
  return [{ id: 'fullscreen', kind: 'button', label: document.fullscreenElement ? 'THU NHỎ' : 'TOÀN MÀN HÌNH' }];
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    if (document.fullscreenEnabled) return await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // Browser policies may block fullscreen even when the API is available.
  }
  window.alert('Trình duyệt chưa cho phép bật toàn màn hình. Trên iPhone, chọn Chia sẻ → Thêm vào Màn hình chính. Bật “Mở dưới dạng ứng dụng web” nếu có, rồi mở C8bit từ biểu tượng mới.');
}

function pauseView(ctx) {
  const sc = ctx.sc;
  const node = el('div', 'scr dialog plate small');
  const defs = [
    { id: 'resume', kind: 'button', label: 'TIẾP TỤC', primary: true },
    { id: 'floor', kind: 'button', label: 'CHƠI LẠI TẦNG' },
    ...fullscreenItems(),
    { id: 'settings', kind: 'button', label: 'CÀI ĐẶT' },
    { id: 'menu', kind: 'button', label: 'VỀ MENU' },
  ];
  const { box, items } = itemList(defs, sc, ctx);
  const g = ctx.game;
  const info = g ? `TẦNG ${g.floorIndex + 1}/${g.floorsTotal} · ${formatTime(g.stats.timeSec)}` : '';
  node.append(heading('TẠM DỪNG', sc), note(info + ' · ' + difficulty(g?.difficulty).label, sc));
  if (g?.floor.file) node.append(note(g.collected ? 'ĐÃ LẤY HỒ SƠ' : 'ĐẾN CHẤM XANH LẤY HỒ SƠ', sc));
  node.append(box);
  const act = { resume: () => ctx.h.onResume(), floor: () => ctx.h.onRestartFloor(), settings: () => ctx.go('settings', { from: 'pause' }), menu: () => ctx.h.onMenu() };
  return { node, items, activate: (id) => id === 'fullscreen' ? toggleFullscreen() : act[id](), adjust: () => {}, back: () => ctx.h.onResume() };
}

function starsRow(n, sc) {
  const row = el('div', 'stars');
  for (let i = 0; i < 3; i++) row.append(iconEl('star', { scale: sc.head, color: i < n ? THEME.amber : THEME.track }));
  return row;
}

function statLine(k, v, sc, tone) {
  const r = el('div', 'srow');
  const col = tone === 'bad' ? THEME.danger : THEME.hudText;
  const a = el('span', 'sk');
  a.append(ptext(k, { scale: sc.body, color: THEME.muted }));
  const b = el('span', 'sv');
  b.append(ptext(v, { scale: sc.body, color: col }));
  r.append(a, b);
  return r;
}

function resultsView(ctx, victory) {
  const sc = ctx.sc;
  const g = ctx.game;
  const node = el('div', `scr dialog plate results ${victory ? 'good' : 'bad'}`);
  const head = heading(victory ? 'NHIỆM VỤ HOÀN THÀNH' : 'NHIỆM VỤ THẤT BẠI', sc, victory ? THEME.safe : THEME.danger);
  const cols = el('div', 'cols');
  const left = plate('col');
  for (const [k, v, tone] of resultRows(g, victory)) left.append(statLine(k, v, sc, tone));
  const right = plate('col');
  right.append(el('div', 'ch').appendChild(ptext('THỜI GIAN TỪNG TẦNG', { scale: sc.body, color: THEME.amber })).parentNode);
  for (const row of floorTimeRows(ctx.h.floorTimes(), g)) {
    right.append(statLine(`TẦNG ${row.floor}`, formatFloorTime(row), sc, row.state === 'current' && !victory ? 'bad' : null));
  }
  cols.append(left, right);
  node.append(head, note('ĐỘ KHÓ · ' + difficulty(g.difficulty).label, sc));
  if (!g.debugUsed && ctx.h.history.runs[0]?.newBadges.length) {
    const unlocked = el('div', 'note');
    unlocked.textContent = 'Thành tích mới · ' + ctx.h.history.runs[0].newBadges.map(k => badges[k]).join(' · ');
    node.append(unlocked);
  }
  if (g.debugUsed) {
    node.append(note('VÁN DEBUG — KHÔNG XẾP HẠNG', sc, THEME.amber));
  } else if (victory) {
    node.append(starsRow(starRating(g, true), sc));
    const crit = el('div', 'crit');
    for (const c of starCriteria(g, true)) {
      const r = el('div', 'tip');
      r.append(iconEl('star', { scale: 1, color: c.ok ? THEME.amber : THEME.track }), ptext(c.text, { scale: sc.body, color: c.ok ? THEME.hudText : THEME.muted }));
      crit.append(r);
    }
    node.append(crit);
  }
  node.append(cols);
  const defs = [
    { id: 'again', kind: 'button', label: 'CHƠI LẠI', primary: true },
    { id: 'menu', kind: 'button', label: 'VỀ MENU' },
  ];
  const { box, items } = itemList(defs, sc, ctx, 'menu row');
  node.append(box);
  return { node, items, activate: (id) => (id === 'again' ? ctx.h.onRestart() : ctx.h.onMenu()), adjust: () => {}, back: () => {} };
}

export const VIEWS = {
  profile(ctx) {
    const node = el('div', 'scr dialog plate');
    const { box, items } = itemList([{ id: 'back', kind: 'button', label: 'QUAY LẠI' }], ctx.sc, ctx, 'menu row');
    node.append(heading('HỒ SƠ', ctx.sc), box, profilePanel(ctx.h.history));
    const back = () => ctx.go('title');
    return { node, items, activate: back, back, adjust() {} };
  },
  title: titleView,
  help: helpView,
  settings: settingsView,
  bindings: bindingsView,
  pause: pauseView,
  gameOver: (ctx) => resultsView(ctx, false),
  victory: (ctx) => resultsView(ctx, true),
};

export { textScales };
