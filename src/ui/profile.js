import { badges } from '../services/history.js';
import { difficulties, difficulty } from '../core/difficulty.js';
import { formatTime } from './ui-math.js';

const maps = { classic: 'Cơ quan', archive: 'Kho dữ liệu' };
const errors = { 400: 'Kiểm tra tên, mật khẩu hoặc kết quả.', 401: 'Đăng nhập lại hoặc kiểm tra mật khẩu.', 403: 'Địa chỉ trang chưa được máy chủ cho phép.', 409: 'Tên đã được dùng.', 429: 'Hãy thử lại sau một phút.' };
async function request(path, data) {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : { cache: 'no-store' });
  if (!response.ok) throw new Error(errors[response.status] || 'Dịch vụ trực tuyến chưa sẵn sàng.');
  return response.json();
}

export function profilePanel(history) {
  const panel = document.createElement('section');
  panel.className = 'online';
  function add(parent, tag, text = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  const { wins, total, rescued, earned, runs } = history;
  add(panel, 'h3', 'Trên thiết bị này');
  add(panel, 'p', total + ' ván  ·  ' + wins + ' thắng  ·  ' + rescued + ' con tin đã cứu');
  const chips = add(panel, 'div');
  for (const [id, title] of Object.entries(badges)) {
    const badge = add(chips, 'span', (earned.includes(id) ? '★ ' : '☆ ') + title);
    if (earned.includes(id)) badge.className = 'earned';
  }
  const recent = add(panel, 'details');
  add(recent, 'summary', 'Lịch sử · ' + runs.length + ' ván gần nhất');
  for (const run of runs) {
    add(recent, 'p', [new Date(run.date).toLocaleString('vi-VN'), maps[run.campaign], difficulty(run.difficulty).label,
      run.win ? run.stars + ' ★' : 'Thua F' + run.floor, formatTime(run.seconds)].join(' · '));
  }
  add(panel, 'h3', 'Xếp hạng trực tuyến');
  add(panel, 'p', 'Top 20 theo sao rồi thời gian. Điểm do người chơi gửi, chưa xác minh. Chỉ gửi ván thắng khi bạn chọn đăng.');
  const filters = add(panel, 'div');
  function select(options, label) {
    const sel = add(filters, 'select');
    sel.setAttribute('aria-label', label);
    for (const [value, title] of Object.entries(options)) add(sel, 'option', title).value = value;
    sel.onchange = () => refresh();
    return sel;
  }
  const map = select(maps, 'Bản đồ');
  const mode = select(Object.fromEntries(difficulties.map(id => [id, difficulty(id).label])), 'Độ khó');
  mode.value = 'normal';
  const status = add(panel, 'p');
  status.setAttribute('role', 'status');
  const auth = add(panel, 'div');
  const ranking = add(panel, 'ol');
  let revision = 0;
  function button(parent, title, handler) {
    const b = add(parent, 'button', title);
    b.type = 'button';
    b.onclick = handler;
  }
  button(filters, 'Tải lại', () => refresh());
  async function refresh(path, data) {
    const current = ++revision;
    status.textContent = 'Đang kết nối…';
    ranking.replaceChildren();
    try {
      if (path) await request(path, data);
      const result = await request('board?campaign=' + map.value + '&mode=' + mode.value);
      if (current !== revision) return;
      auth.replaceChildren();
      if (result.user) {
        add(auth, 'strong', result.user);
        button(auth, 'Đăng xuất', () => refresh('logout', {}));
        const best = runs.filter(r => r.win && r.campaign === map.value && r.difficulty === mode.value)
          .sort((a,b) => b.stars - a.stars || a.seconds - b.seconds)[0];
        if (best) {
          button(auth, 'Đăng kỷ lục · ' + best.stars + ' ★ · ' + formatTime(best.seconds),
            () => refresh('score', { campaign: best.campaign, difficulty: best.difficulty, stars: best.stars, seconds: best.seconds, win: true, floor: best.floor }));
        } else add(auth, 'p', 'Chưa có ván thắng phù hợp trong lịch sử máy này.');
      } else {
        add(auth, 'p', 'Tên công khai 3–18 ký tự (A–Z, a–z, 0–9, _). Mật khẩu 10–128 ký tự.');
        const form = add(auth, 'form');
        const name = add(form, 'input');
        name.placeholder = 'Tên người chơi';
        name.autocomplete = 'username';
        name.maxLength = 18;
        const password = add(form, 'input');
        password.placeholder = 'Mật khẩu';
        password.type = 'password';
        password.autocomplete = 'current-password';
        password.maxLength = 128;
        const submit = route => refresh(route, { name: name.value.trim(), password: password.value });
        form.onsubmit = e => { e.preventDefault(); submit('login'); };
        add(form, 'button', 'Đăng nhập').type = 'submit';
        button(form, 'Đăng ký', () => submit('register'));
      }
      status.textContent = (path === 'score' ? 'Đã gửi kết quả. ' : '') + (result.rows.length ? '' : 'Chưa có điểm.');
      for (const row of result.rows) add(ranking, 'li', row.name + ' · ' + row.stars + ' ★ · ' + formatTime(row.seconds));
    } catch (err) {
      if (current === revision) status.textContent = err instanceof TypeError || err instanceof SyntaxError ? 'Ngoại tuyến hoặc chưa có dịch vụ xếp hạng.' : err.message;
    }
  }
  refresh();
  return panel;
}
