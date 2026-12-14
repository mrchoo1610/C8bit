import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../server/api.mjs';

test('account lifecycle and best score per campaign and mode', async t => {
  const origin = 'http://localhost';
  const server = api(':memory:', origin);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  let cookie = '';
  const post = async (path, data) => {
    const r = await fetch(base + path, { method: 'POST', headers: { origin, cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
    await r.text();
    return r.status;
  };
  const profile = { name: 'tester', password: 'sample-for-local-tests' };
  assert.equal(await post('register', profile), 200);
  assert.equal(await post('logout', {}), 200);
  assert.equal(await post('login', profile), 200);
  const score = { campaign: 'archive', difficulty: 'easy', seconds: 500, stars: 3, win: true, floor: 5 };
  assert.equal(await post('score', score), 200);
  assert.equal(await post('score', { ...score, stars: 1 }), 200);
  const board = async mode => (await fetch(base + 'board?campaign=archive&mode=' + mode)).json();
  assert.deepEqual((await board('easy')).rows, [{ name: 'tester', seconds: 500, stars: 3 }]);
  assert.deepEqual((await board('normal')).rows, []);
});
