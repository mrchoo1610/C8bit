import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const derive = promisify(scrypt);
const token = () => randomBytes(32).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
const sessionLife = 604800;
const modes = ['easy', 'normal', 'hard'];
const campaigns = ['classic', 'archive'];

export function api(file, origin) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY COLLATE NOCASE, salt TEXT, digest BLOB); CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, name TEXT, expiry INTEGER); CREATE TABLE IF NOT EXISTS scores(name TEXT COLLATE NOCASE, campaign TEXT, mode TEXT, stars INTEGER, seconds INTEGER, PRIMARY KEY(name,campaign,mode));');
  const limits = new Map();
  const timer = setInterval(() => {
    limits.clear();
    db.prepare('DELETE FROM sessions WHERE expiry<=?').run(Date.now());
  }, 60000);
  const server = createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(req.url, origin);
      const sid = hash(req.headers.cookie?.match(/(?:^|;\s*)c8id=([a-f0-9]{64})(?:;|$)/)?.[1] ?? '');
      const user = db.prepare('SELECT name FROM sessions WHERE id=? AND expiry>?').get(sid, Date.now());
      if (req.method === 'GET' && url.pathname === '/api/board') {
        const rows = db.prepare('SELECT name,stars,seconds FROM scores WHERE campaign=? AND mode=? ORDER BY stars DESC,seconds,name LIMIT 20')
          .all(url.searchParams.get('campaign'), url.searchParams.get('mode'));
        return send(200, { user: user?.name, rows });
      }
      if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, {});
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return send(413, {});
      }
      const data = JSON.parse(body);
      if (url.pathname === '/api/score') {
        if (!user) return send(401, {});
        const { campaign, difficulty, stars, seconds, win, floor } = data;
        if (win !== true || floor !== 5 || !campaigns.includes(campaign) || !modes.includes(difficulty) ||
            ![1,2,3].includes(stars) || !Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400) return send(400, {});
        db.prepare('INSERT INTO scores VALUES(?,?,?,?,?) ON CONFLICT DO UPDATE SET stars=excluded.stars,seconds=excluded.seconds WHERE excluded.stars>stars OR (excluded.stars=stars AND excluded.seconds<seconds)')
          .run(user.name, campaign, difficulty, stars, seconds);
        return send(200, {});
      }
      const cookie = (value, age) => res.setHeader('Set-Cookie', 'c8id=' + value + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + age + (origin.startsWith('https:') ? '; Secure' : ''));
      if (url.pathname === '/api/logout') {
        db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
        cookie('', 0);
        return send(200, {});
      }
      if (!['/api/register', '/api/login'].includes(url.pathname)) return send(404, {});
      const { name, password } = data;
      if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,18}$/.test(name) || typeof password !== 'string' || password.length < 10 || password.length > 128) return send(400, {});
      const client = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
      limits.set(client, (limits.get(client) ?? 0) + 1);
      if (limits.get(client) > 12) return send(429, {});
      const account = db.prepare('SELECT * FROM users WHERE name=?').get(name);
      const salt = account?.salt ?? token();
      const digest = await derive(password, salt, 64);
      if (url.pathname === '/api/register') {
        if (!db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?)').run(name, salt, digest).changes) return send(409, {});
      } else if (!account || !timingSafeEqual(account.digest, digest)) return send(401, {});
      const id = token();
      db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(id), account?.name ?? name, Date.now() + sessionLife * 1000);
      cookie(id, sessionLife);
      send(200, {});
    } catch (err) {
      send(err instanceof SyntaxError ? 400 : 500, {});
    }
  });
  server.on('close', () => { clearInterval(timer); db.close(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  api('/data/c8bit.sqlite', process.env.PUBLIC_ORIGIN || 'https://c8bit.mimehub.top').listen(3000);
}
