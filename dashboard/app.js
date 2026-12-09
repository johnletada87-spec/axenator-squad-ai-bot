const $ = selector => document.querySelector(selector);
const loginView = $('#login-view');
const appView = $('#app');
let socket;
let latestState;
let toastTimer;
const titles = { overview: 'Overview', minecraft: 'Minecraft bot', discord: 'Discord bot', players: 'Players', assistant: 'AI assistant', settings: 'Settings' };

async function api(path, options = {}) {
  const response = await fetch(path, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (response.status === 401) { showLogin(); throw new Error(data.error || 'Please sign in again.'); }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
function showLogin() { appView.hidden = true; loginView.hidden = false; if (socket) socket.close(); }
function showApp() { loginView.hidden = true; appView.hidden = false; connectLive(); navigate(); }
function notify(message, error = false) { const box = $('#toast'); box.textContent = message; box.classList.toggle('error', error); box.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => box.hidden = true, 4500); }
function navigate() { const page = location.hash.slice(1) in titles ? location.hash.slice(1) : 'overview'; document.querySelectorAll('.page').forEach(section => section.hidden = section.dataset.view !== page); document.querySelectorAll('[data-page]').forEach(link => link.classList.toggle('active', link.dataset.page === page)); $('#page-title').textContent = titles[page]; $('.sidebar').classList.remove('open'); }
function fmtDuration(seconds = 0) { const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; }
function stateBadge(element, status) { element.textContent = status.replaceAll('_', ' ').toUpperCase(); element.className = `badge ${['online'].includes(status) ? 'online' : ['connecting','reconnecting'].includes(status) ? status : 'offline'}`; }
function render(state) {
  latestState = state;
  const mc = state.minecraft || {}, dc = state.discord || {}, config = state.config || {};
  $('#overview-mc').textContent = mc.status || 'offline'; $('#overview-mc-meta').textContent = `${mc.host || '—'}:${mc.port || '—'} · ${mc.username || '—'}`;
  $('#overview-discord').textContent = dc.status || 'offline'; $('#overview-discord-meta').textContent = dc.username || (config.discordConfigured ? 'Configured' : 'Not configured');
  $('#overview-players').textContent = (mc.players || []).length; $('#overview-uptime').textContent = fmtDuration(state.uptimeSeconds);
  $('#memory-rss').textContent = state.memory ? `${(state.memory.rssBytes / 1024 / 1024).toFixed(1)} MB` : '—'; $('#memory-heap').textContent = state.memory ? `${(state.memory.heapUsedBytes / 1024 / 1024).toFixed(1)} MB` : '—';
  $('#mc-host').value = config.minecraft?.host || ''; $('#mc-port').value = config.minecraft?.port || ''; $('#mc-username').value = config.minecraft?.username || ''; $('#mc-reconnect').value = config.minecraft?.reconnectMs || 10000;
  stateBadge($('#mc-badge'), mc.status || 'offline'); stateBadge($('#discord-badge'), dc.status || 'not_configured');
  $('#mc-detail').textContent = mc.lastError ? `Last error: ${mc.lastError}` : mc.status === 'online' ? `Connected as ${mc.username} to ${mc.host}:${mc.port}.` : `Bot is ${mc.status || 'offline'}. Reconnect attempts: ${mc.retryCount || 0}.`;
  $('#discord-detail').textContent = dc.lastError || (dc.status === 'online' ? `Connected as ${dc.username}.` : config.discordConfigured ? `Discord bot is ${dc.status}.` : 'Set DISCORD_TOKEN and DISCORD_CLIENT_ID on the server to enable Discord.');
  $('#settings-discord').textContent = config.discordConfigured ? 'Configured' : 'Not configured'; $('#settings-ai').textContent = config.aiConfigured ? 'Configured' : 'Not configured'; $('#settings-auth').textContent = 'Server environment';
  $('#ai-badge').textContent = config.aiConfigured ? 'READY' : 'NOT CONFIGURED'; $('#ai-badge').className = `badge ${config.aiConfigured ? 'online' : 'offline'}`;
  const players = mc.players || []; $('#player-count').textContent = `${players.length} PLAYER${players.length === 1 ? '' : 'S'}`; $('#player-count').className = `badge ${players.length ? 'online' : 'offline'}`;
  $('#players-list').replaceChildren();
  if (!players.length) { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = mc.status === 'online' ? 'No other players visible right now.' : 'Connect the Minecraft bot to see online players.'; $('#players-list').append(empty); }
  players.forEach(name => { const row = document.createElement('div'); row.className = 'player-row'; const avatar = document.createElement('span'); avatar.className = 'player-avatar'; avatar.textContent = name.slice(0, 1).toUpperCase(); const title = document.createElement('span'); title.className = 'player-name'; title.textContent = name; const online = document.createElement('span'); online.className = 'player-state'; online.textContent = '● Online'; row.append(avatar, title, online); $('#players-list').append(row); });
  renderLogs(state.logs || []);
  $('#last-updated').textContent = `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
}
function renderLogs(logs) {
  const activity = $('#activity-list'); activity.replaceChildren();
  const items = [...logs].reverse().slice(0, 12);
  if (!items.length) { const empty = document.createElement('p'); empty.className = 'muted small'; empty.textContent = 'No activity yet. Service events appear here.'; activity.append(empty); }
  items.forEach(item => { const row = document.createElement('div'); row.className = 'activity-item'; const dot = document.createElement('i'); dot.className = `activity-icon ${item.level === 'error' ? 'error' : ''}`; const text = document.createElement('span'); text.className = 'activity-text'; text.textContent = `[${item.source}] ${item.message}`; const time = document.createElement('time'); time.className = 'activity-time'; time.textContent = new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); row.append(dot, text, time); activity.append(row); });
  const mcLogs = $('#mc-logs'); mcLogs.replaceChildren();
  const filtered = logs.filter(item => ['minecraft','discord','ai','backend'].includes(item.source)).slice(-30).reverse();
  if (!filtered.length) { const empty = document.createElement('p'); empty.className = 'muted small'; empty.textContent = 'No bot logs yet.'; mcLogs.append(empty); }
  filtered.forEach(item => { const row = document.createElement('div'); row.className = `log-item ${item.level === 'error' ? 'error' : ''}`; const time = document.createElement('span'); time.className = 'log-time'; time.textContent = new Date(item.time).toLocaleTimeString(); const message = document.createElement('span'); message.className = 'log-message'; message.textContent = `[${item.source}] ${item.message}`; row.append(time, message); mcLogs.append(row); });
}
function connectLive() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${location.host}/live`);
  socket.onopen = () => { $('#connection-label').textContent = 'Connected'; $('#live-text').textContent = 'Live'; $('#live-indicator').className = 'status-dot online'; };
  socket.onmessage = event => { const message = JSON.parse(event.data); if (message.type === 'state') render(message.state); };
  socket.onclose = () => { $('#connection-label').textContent = 'Reconnecting'; $('#live-text').textContent = 'Reconnecting'; $('#live-indicator').className = 'status-dot offline'; setTimeout(() => { if (!appView.hidden) connectLive(); }, 2500); };
  socket.onerror = () => socket.close();
}
$('#login-form').addEventListener('submit', async event => { event.preventDefault(); $('#login-error').textContent = ''; try { await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('#password').value }) }); $('#password').value = ''; showApp(); await refresh(); } catch (error) { $('#login-error').textContent = error.message; } });
$('#logout').addEventListener('click', async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} showLogin(); });
$('#menu-toggle').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
window.addEventListener('hashchange', navigate);
document.querySelectorAll('[data-page]').forEach(link => link.addEventListener('click', () => { if (link.closest('.mobile-nav')) $('.sidebar').classList.remove('open'); }));
$('#mc-start').addEventListener('click', async () => { try { await api('/api/minecraft/start', { method: 'POST' }); notify('Minecraft connection started.'); } catch (e) { notify(e.message, true); } });
$('#mc-stop').addEventListener('click', async () => { try { await api('/api/minecraft/stop', { method: 'POST' }); notify('Minecraft bot stopped.'); } catch (e) { notify(e.message, true); } });
$('#mc-settings').addEventListener('submit', async event => { event.preventDefault(); try { await api('/api/minecraft/settings', { method: 'PUT', body: JSON.stringify({ host: $('#mc-host').value, port: $('#mc-port').value, username: $('#mc-username').value, reconnectMs: $('#mc-reconnect').value }) }); notify('Minecraft settings saved.'); await refresh(); } catch (e) { notify(e.message, true); } });
$('#discord-start').addEventListener('click', async () => { try { const result = await api('/api/discord/start', { method: 'POST' }); notify(`Discord bot: ${result.status}.`); } catch (e) { notify(e.message, true); } });
$('#discord-stop').addEventListener('click', async () => { try { await api('/api/discord/stop', { method: 'POST' }); notify('Discord bot disconnected.'); } catch (e) { notify(e.message, true); } });
$('#announce-form').addEventListener('submit', async event => { event.preventDefault(); try { await api('/api/discord/announce', { method: 'POST', body: JSON.stringify({ message: $('#announce-message').value }) }); $('#announce-message').value = ''; notify('Announcement sent.'); } catch (e) { notify(e.message, true); } });
$('#chat-form').addEventListener('submit', async event => {
  event.preventDefault(); const text = $('#chat-input').value.trim(); if (!text) return;
  const messages = $('#chat-messages'); const user = document.createElement('div'); user.className = 'chat-bubble user'; user.textContent = text; messages.append(user); $('#chat-input').value = '';
  const pending = document.createElement('div'); pending.className = 'chat-bubble assistant'; pending.textContent = 'Thinking…'; messages.append(pending); messages.scrollTop = messages.scrollHeight;
  try { const result = await api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message: text }) }); pending.textContent = result.answer; }
  catch (error) { pending.textContent = error.message; pending.classList.add('error'); }
  messages.scrollTop = messages.scrollHeight;
});
async function refresh() { try { render(await api('/api/state')); } catch {} }
async function bootstrap() { try { await refresh(); showApp(); await refresh(); } catch { showLogin(); } }
bootstrap();
