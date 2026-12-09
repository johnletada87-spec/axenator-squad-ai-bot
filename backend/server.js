import 'dotenv/config';
import express from 'express';
import { createServer } from 'node:http';
import { timingSafeEqual, createHmac } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createMinecraftController } from '../minecraft-bot/index.js';
import { createDiscordController } from '../discord-bot/index.js';
import { validateMinecraftSettings, publicConfig } from '../shared/config.js';

const dirname = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(dirname, '..');
const password = process.env.DASHBOARD_PASSWORD || '';
const sessionSecret = process.env.SESSION_SECRET || '';
if (password.length < 12 || sessionSecret.length < 32) {
  console.error('Set DASHBOARD_PASSWORD (12+ characters) and SESSION_SECRET (32+ characters) in .env before starting.');
  process.exit(1);
}
const mcConfig = validateMinecraftSettings({ host: process.env.MC_HOST || 'localhost', port: process.env.MC_PORT || 25565, username: process.env.MC_USERNAME || 'FlixAfkBot', reconnectMs: process.env.MC_RECONNECT_MS || 10000 });
const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const logs = [];
const clients = new Set();
const loginAttempts = new Map();
let stopping = false;

function redact(value) {
  let text = String(value).slice(0, 500);
  for (const secret of [password, sessionSecret, process.env.DISCORD_TOKEN, process.env.AI_API_KEY]) {
    if (secret && secret.length > 5) text = text.split(secret).join('[REDACTED]');
  }
  return text;
}
function log(source, message, level = 'info') {
  const entry = { time: new Date().toISOString(), source, level, message: redact(message) };
  logs.push(entry); if (logs.length > 150) logs.shift();
  const packet = JSON.stringify({ type: 'log', entry });
  for (const ws of clients) if (ws.readyState === 1) ws.send(packet);
  console[level === 'error' ? 'error' : 'log'](`[${source}] ${entry.message}`);
}
const minecraft = createMinecraftController({ config: mcConfig, onUpdate: () => broadcast(), onChat: message => { void discord.relayMinecraftChat(message); }, log });
const discord = createDiscordController({ env: process.env, getMinecraft: () => minecraft.getState(), getUptime: () => process.uptime(), log, onUpdate: () => broadcast() });
function snapshot() {
  return {
    minecraft: minecraft.getState(), discord: discord.getState(), uptimeSeconds: Math.floor(process.uptime()),
    memory: { rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed },
    config: publicConfig(mcConfig, discord.isConfigured, Boolean(process.env.AI_API_KEY)), logs: logs.slice(-60)
  };
}
function signature(value) { return createHmac('sha256', sessionSecret).update(value).digest('hex'); }
function makeSession() { const expiry = String(Date.now() + 12 * 60 * 60 * 1000); return `${expiry}.${signature(expiry)}`; }
function authenticated(req) {
  const token = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('flix_session='))?.slice('flix_session='.length);
  if (!token) return false;
  const [expiry, sig] = token.split('.');
  if (!/^\d+$/.test(expiry || '') || Number(expiry) < Date.now() || !sig) return false;
  const expected = signature(expiry);
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
function requireAuth(req, res, next) { if (!authenticated(req)) return res.status(401).json({ error: 'Sign in required.' }); next(); }
function constantTimeEqual(a, b) { const aa = Buffer.from(a); const bb = Buffer.from(b); return aa.length === bb.length && timingSafeEqual(aa, bb); }
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (origin && origin !== `http${req.socket.encrypted ? 's' : ''}://${req.headers.host}`) return false;
  return req.headers['sec-fetch-site'] !== 'cross-site';
}
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
  next();
});
app.use(express.json({ limit: '8kb', strict: true }));
app.get('/health', (_req, res) => res.json({ ok: true, uptimeSeconds: Math.floor(process.uptime()) }));
app.post('/api/login', (req, res) => {
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (record && record.resetAt > now && record.count >= 10) return res.status(429).json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' });
  const candidate = typeof req.body?.password === 'string' ? req.body.password.slice(0, 256) : '';
  if (!constantTimeEqual(candidate, password)) {
    const next = !record || record.resetAt <= now ? { count: 1, resetAt: now + 15 * 60 * 1000 } : { ...record, count: record.count + 1 };
    loginAttempts.set(ip, next);
    if (loginAttempts.size > 1000) for (const [key, value] of loginAttempts) if (value.resetAt <= now) loginAttempts.delete(key);
    log('audit', 'Rejected dashboard sign-in.', 'error');
    return res.status(401).json({ error: 'Invalid password.' });
  }
  loginAttempts.delete(ip);
  res.cookie('flix_session', makeSession(), { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 12 * 60 * 60 * 1000 });
  log('audit', 'Dashboard sign-in succeeded.');
  res.json({ ok: true });
});
app.post('/api/logout', requireAuth, (req, res) => { res.clearCookie('flix_session', { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' }); log('audit', 'Dashboard signed out.'); res.json({ ok: true }); });
app.use('/api', requireAuth, (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request rejected.' });
  next();
});
app.get('/api/state', (_req, res) => res.json(snapshot()));
app.get('/api/logs', (_req, res) => res.json({ logs }));
app.post('/api/minecraft/start', (_req, res) => { log('audit', 'Minecraft bot start requested.'); res.json(minecraft.start()); });
app.post('/api/minecraft/stop', (_req, res) => { log('audit', 'Minecraft bot stop requested.'); res.json(minecraft.stop()); });
app.post('/api/discord/start', async (_req, res) => { log('audit', 'Discord bot start requested.'); res.json(await discord.start()); });
app.post('/api/discord/stop', async (_req, res) => { log('audit', 'Discord bot stop requested.'); await discord.stop(); res.json(discord.getState()); });
app.put('/api/minecraft/settings', (req, res) => {
  try {
    const next = validateMinecraftSettings(req.body);
    if (minecraft.isRunning()) return res.status(409).json({ error: 'Stop the Minecraft bot before changing connection settings.' });
    Object.assign(mcConfig, next);
    log('audit', 'Minecraft connection settings updated.');
    res.json({ minecraft: { ...mcConfig } });
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.post('/api/discord/announce', async (req, res) => {
  const text = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!text || text.length > 1500) return res.status(400).json({ error: 'Announcement must be 1–1500 characters.' });
  try { await discord.announce(text); log('audit', 'Discord announcement sent from dashboard.'); res.json({ ok: true }); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.post('/api/ai/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 2000) return res.status(400).json({ error: 'Message must be 1–2000 characters.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'AI is not configured. Add AI_API_KEY on the server; other app features work without it.' });
  try {
    const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const response = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.AI_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.AI_MODEL || 'gpt-4o-mini', messages: [{ role: 'system', content: 'You are the FLIX WEB PROJECT server operations helper. Explain Minecraft/Paper/Discord configuration and errors, draft announcements, and suggest commands as text only. Never claim to execute tools or commands, never ask for secrets, and never provide instructions that execute unrestricted console commands. Be clear when a recommendation needs human review.' }, { role: 'user', content: message }], max_tokens: 500 }), signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`AI provider returned HTTP ${response.status}.`);
    const data = await response.json();
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string') throw new Error('AI provider returned an invalid response.');
    res.json({ answer: answer.slice(0, 6000) });
  } catch (error) { log('ai', error.message, 'error'); res.status(502).json({ error: 'AI request failed. Check provider settings and server logs.' }); }
});
app.use(express.static(join(root, 'dashboard'), { index: 'index.html', maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.use((error, _req, res, _next) => { log('backend', error.message, 'error'); if (res.headersSent) return; res.status(error.status || 400).json({ error: error.status ? 'Invalid request.' : 'Invalid request.' }); });

server.on('upgrade', (req, socket, head) => {
  const expectedOrigin = `http${req.socket.encrypted ? 's' : ''}://${req.headers.host}`;
  if (req.url !== '/live' || !authenticated(req) || (req.headers.origin && req.headers.origin !== expectedOrigin)) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => {
    clients.add(ws); ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => clients.delete(ws));
    ws.send(JSON.stringify({ type: 'state', state: snapshot() }));
  });
});
function broadcast() {
  if (stopping) return;
  const message = JSON.stringify({ type: 'state', state: snapshot() });
  for (const ws of clients) {
    if (!ws.isAlive) { clients.delete(ws); ws.terminate(); continue; }
    ws.isAlive = false; ws.ping();
    if (ws.readyState === 1) ws.send(message);
  }
}
const heartbeat = setInterval(broadcast, 3000);
const port = Number(process.env.PORT || 3000);
server.listen(port, process.env.HOST || '0.0.0.0', () => {
  log('backend', `FLIX WEB PROJECT dashboard listening on port ${port}.`);
  if (discord.isConfigured) void discord.start();
});
async function shutdown(signal) {
  if (stopping) return;
  stopping = true; clearInterval(heartbeat); log('backend', `Graceful shutdown (${signal}).`);
  minecraft.shutdown(); await discord.shutdown();
  for (const ws of clients) ws.close(1001, 'Server shutting down');
  wss.close(); server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
