import mineflayer from 'mineflayer';

export function createMinecraftController({ config, onUpdate = () => {}, onChat = () => {}, log = () => {}, createBot = mineflayer.createBot }) {
  let bot = null;
  let retryTimer = null;
  let shouldRun = false;
  let retryCount = 0;
  let state = { status: 'offline', username: config.username, host: config.host, port: config.port, startedAt: null, lastError: null };

  function publish(status, details = {}) {
    state = { ...state, status, ...details };
    onUpdate({ ...state });
  }
  function scheduleRetry() {
    if (!shouldRun || retryTimer) return;
    retryCount += 1;
    publish('reconnecting', { retryCount });
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, config.reconnectMs);
  }
  function connect() {
    if (!shouldRun) return;
    const options = { host: config.host, port: config.port, username: config.username, auth: process.env.MC_AUTH || 'offline' };
    if (process.env.MC_VERSION) options.version = process.env.MC_VERSION;
    publish('connecting', { lastError: null, host: config.host, port: config.port, username: config.username });
    try {
      bot = createBot(options);
      bot.once('login', () => { retryCount = 0; log('minecraft', `Logged in to ${config.host}:${config.port} as ${config.username}.`); });
      bot.once('spawn', () => publish('online', { startedAt: new Date().toISOString(), lastError: null }));
      bot.on('message', message => { try { onChat(String(message?.toString?.() ?? message).slice(0, 400)); } catch (error) { log('minecraft', `Chat relay failed: ${error.message}`, 'error'); } });
      bot.on('kicked', reason => { const msg = typeof reason === 'string' ? reason : JSON.stringify(reason); publish('offline', { lastError: `Kicked: ${msg.slice(0, 250)}` }); log('minecraft', `Kicked: ${msg.slice(0, 250)}`, 'error'); });
      bot.on('error', error => { publish('offline', { lastError: error.message }); log('minecraft', error.message, 'error'); });
      bot.once('end', reason => {
        if (bot?.entity) bot = null;
        else bot = null;
        publish(shouldRun ? 'reconnecting' : 'offline', { startedAt: null, ...(reason ? { lastError: String(reason).slice(0, 250) } : {}) });
        if (shouldRun) scheduleRetry();
      });
    } catch (error) {
      bot = null; publish('offline', { lastError: error.message }); log('minecraft', error.message, 'error'); scheduleRetry();
    }
  }
  return {
    start() {
      if (shouldRun) return state;
      shouldRun = true; retryCount = 0;
      log('minecraft', `Connecting to ${config.host}:${config.port} as ${config.username}.`);
      connect(); return state;
    },
    stop() {
      shouldRun = false;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      const current = bot; bot = null;
      if (current) { current.removeAllListeners('end'); current.quit('Dashboard stop requested'); }
      publish('offline', { startedAt: null, lastError: null });
      log('minecraft', 'Bot stopped by dashboard.'); return state;
    },
    isRunning() { return shouldRun; },
    getState() {
      const players = bot?.players ? Object.keys(bot.players).filter(name => name !== config.username) : [];
      return { ...state, players, retryCount };
    },
    sendChat(message) {
      if (!bot || state.status !== 'online') throw new Error('Minecraft bot is not online.');
      const text = String(message).trim();
      if (!text || text.length > 200 || /[\r\n]/.test(text)) throw new Error('Chat message must be 1–200 characters on one line.');
      bot.chat(text);
    },
    shutdown() { this.stop(); }
  };
}
