import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import WebSocket from 'ws';

async function freePort() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const { port } = server.address(); await new Promise(resolve => server.close(resolve)); return port;
}

test('Express health, auth, settings validation, session logout and authenticated WebSocket', { timeout: 20000 }, async t => {
  const port = await freePort();
  const child = spawn(process.execPath, ['backend/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DASHBOARD_PASSWORD: 'integration-test-password', SESSION_SECRET: 'integration-test-session-secret-0123456789' },
    stdio: 'ignore'
  });
  t.after(() => { child.kill('SIGTERM'); });
  const base = `http://127.0.0.1:${port}`;
  let health;
  for (let i = 0; i < 80; i++) {
    try { health = await fetch(`${base}/health`); if (health.ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(health?.ok, 'backend should start');
  assert.deepEqual(await health.json().then(data => data.ok), true);
  assert.equal((await fetch(`${base}/api/state`)).status, 401);
  const badLogin = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'wrong-password' }) });
  assert.equal(badLogin.status, 401);
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'integration-test-password' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const stateResponse = await fetch(`${base}/api/state`, { headers: { cookie } });
  assert.equal(stateResponse.status, 200);
  const state = await stateResponse.json();
  assert.equal(state.minecraft.status, 'offline');
  assert.equal(state.config.discordConfigured, false);
  const invalid = await fetch(`${base}/api/minecraft/settings`, { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ host: 'bad host', port: 25565, username: 'bot', reconnectMs: 10000 }) });
  assert.equal(invalid.status, 400);
  const ws = new WebSocket(`ws://127.0.0.1:${port}/live`, { headers: { Cookie: cookie, Origin: base } });
  const [raw] = await once(ws, 'message');
  assert.equal(JSON.parse(raw.toString()).type, 'state');
  ws.close();
  const logout = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie } });
  assert.equal(logout.status, 200);
  assert.equal((await fetch(`${base}/api/state`, { headers: { cookie } })).status, 401);
});
