import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createMinecraftController } from './index.js';

function fakeBot() {
  const bot = new EventEmitter();
  bot.players = { FlixBot: {}, Alex: {}, Steve: {} };
  bot.chat = message => { bot.lastChat = message; };
  bot.quit = () => bot.emit('end', 'closed');
  return bot;
}

test('Mineflayer controller reports online only after spawn and exposes live players', () => {
  const bot = fakeBot();
  const states = [];
  const controller = createMinecraftController({ config: { host: 'localhost', port: 25565, username: 'FlixBot', reconnectMs: 3000 }, createBot: () => bot, onUpdate: state => states.push(state) });
  controller.start();
  assert.equal(controller.getState().status, 'connecting');
  bot.emit('spawn');
  assert.equal(controller.getState().status, 'online');
  assert.deepEqual(controller.getState().players, ['Alex', 'Steve']);
  controller.sendChat('hello');
  assert.equal(bot.lastChat, 'hello');
  assert.throws(() => controller.sendChat('bad\nmessage'));
  controller.stop();
  assert.equal(controller.getState().status, 'offline');
  assert.ok(states.some(state => state.status === 'online'));
});

test('unexpected disconnect retries, while stop cancels future retry attempts', async () => {
  const bots = [];
  const controller = createMinecraftController({ config: { host: 'localhost', port: 25565, username: 'FlixBot', reconnectMs: 10 }, createBot: () => { const bot = fakeBot(); bots.push(bot); return bot; } });
  controller.start();
  bots[0].emit('end', 'network closed');
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(bots.length, 2);
  assert.equal(controller.getState().status, 'connecting');
  controller.stop();
  const count = bots.length;
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(bots.length, count);
});

test('chat relay forwards server messages only through supplied callback', () => {
  const bot = fakeBot(); let received = '';
  const controller = createMinecraftController({ config: { host: 'localhost', port: 25565, username: 'FlixBot', reconnectMs: 3000 }, createBot: () => bot, onChat: text => { received = text; } });
  controller.start(); bot.emit('message', { toString: () => 'A player said hello' });
  assert.equal(received, 'A player said hello');
  controller.stop();
});
