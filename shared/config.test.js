import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMinecraftSettings, publicConfig } from './config.js';

test('valid Minecraft settings are normalized', () => {
  assert.deepEqual(validateMinecraftSettings({ host: ' play.example.net ', port: '25565', username: 'Flix_Bot', reconnectMs: '12000' }), {
    host: 'play.example.net', port: 25565, username: 'Flix_Bot', reconnectMs: 12000
  });
});

test('rejects unsafe/invalid host, port, username, and reconnect delay', () => {
  for (const data of [
    { host: 'example.net;rm', port: 25565, username: 'bot', reconnectMs: 10000 },
    { host: 'host', port: 70000, username: 'bot', reconnectMs: 10000 },
    { host: 'host', port: 25565, username: 'bad name', reconnectMs: 10000 },
    { host: 'host', port: 25565, username: 'bot', reconnectMs: 100 }
  ]) assert.throws(() => validateMinecraftSettings(data));
});

test('public config contains no credentials', () => {
  const result = publicConfig({ host: 'mc.example.net', port: 25565, username: 'Bot', reconnectMs: 10000 }, true, true);
  assert.deepEqual(result, { minecraft: { host: 'mc.example.net', port: 25565, username: 'Bot', reconnectMs: 10000 }, discordConfigured: true, aiConfigured: true });
  assert.equal(JSON.stringify(result).includes('token'), false);
});
