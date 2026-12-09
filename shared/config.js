const HOST_RE = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/;
const USER_RE = /^[a-zA-Z0-9_]{1,16}$/;

export function validateMinecraftSettings(input = {}) {
  const host = String(input.host ?? '').trim();
  const port = Number(input.port);
  const username = String(input.username ?? '').trim();
  const reconnectMs = Number(input.reconnectMs);
  if (!HOST_RE.test(host)) throw new Error('Enter a valid Minecraft server hostname or IPv4 address.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port must be from 1 to 65535.');
  if (!USER_RE.test(username)) throw new Error('Minecraft username must be 1–16 letters, numbers, or underscores.');
  if (!Number.isInteger(reconnectMs) || reconnectMs < 3000 || reconnectMs > 300000) throw new Error('Reconnect delay must be from 3000 to 300000 milliseconds.');
  return { host, port, username, reconnectMs };
}

export function publicConfig(mc, discordConfigured, aiConfigured) {
  return { minecraft: { host: mc.host, port: mc.port, username: mc.username, reconnectMs: mc.reconnectMs }, discordConfigured: Boolean(discordConfigured), aiConfigured: Boolean(aiConfigured) };
}
