# FLIX WEB PROJECT

A self-hostable management app for a Minecraft Java idle bot, Discord bot, optional AI helper, and responsive live dashboard. The dashboard reflects real service controller state; it does not claim an external connection until Mineflayer spawns or Discord emits `ready`.

## Setup

Requires Node.js 20+ and npm. Minecraft bot needs an accessible Java server. Discord and AI are optional.

```sh
git clone https://github.com/johnletada87-spec/axenator-squad-ai-bot.git
cd axenator-squad-ai-bot
cp .env.example .env
# Set a unique DASHBOARD_PASSWORD (12+ chars) and SESSION_SECRET (32+ random chars).
npm install
npm test
npm run check
npm start
```

Sign in at `http://localhost:3000`. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. `/health` is public for host probes; management API and WebSocket need an authenticated session.

## Minecraft

Set `MC_HOST`, `MC_PORT`, `MC_USERNAME`, optional `MC_VERSION`, and `MC_RECONNECT_MS`; use dashboard Start. Connection becomes **online only after spawn**, reports players visible to Mineflayer, and retries unexpected disconnects. Stop cancels retries. It does not move or perform gameplay actions. Default auth is `offline`; only use with a server configured to accept offline clients. Microsoft account authentication is not configured automatically. Follow server rules and do not use automation to evade restrictions.

## Discord

Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`; optionally `DISCORD_GUILD_ID` for quick guild command registration. Add the bot with `bot` and `applications.commands` scopes. Add `DISCORD_ANNOUNCEMENT_CHANNEL_ID` to enable startup/shutdown messages and two-way Minecraft chat relay. Enable Message Content Intent only if relay is wanted. Set `DISCORD_ADMIN_ROLE_ID` optionally; management commands require Discord Administrator permission or that role. Commands: `/server-status`, `/players`, `/bot-status`, `/uptime`, `/help`, `/announce`, `/minecraft-chat`. Never share tokens; server environment variables are not returned to the dashboard.

## AI

Optional OpenAI-compatible chat-completions endpoint: set `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`. Without a key, the assistant reports that AI is unavailable while other features continue. AI provides text only and has no command execution path. Do not send secrets to external providers.

## Security and operations

Use HTTPS for remote deployments, a unique password and random session secret. Login has an in-memory per-IP attempt limit; sessions are signed, HTTP-only and same-site; state-changing APIs and WebSocket upgrades validate origin. The app adds baseline browser security headers, bounds request/log sizes, redacts configured secrets from logs, checks host/port/username/reconnect inputs, and keeps audit events. There is no shell or unrestricted console API. Current logs/state are memory-only and reset on process restart.

## Hosting

Deploy as a long-running Node 20+ service with `npm install`, `npm start`, environment secrets and `GET /health` health checks. Free hosts may sleep, restart, restrict memory, or block outbound Minecraft TCP. They cannot promise 24/7 bot availability. GitHub Actions/Pages are not continuous bot hosting. Current dashboard and bot processes run together; split-process support is not implemented.

## Tests

`npm test` includes validation, fake Mineflayer lifecycle/reconnect, and a local integration test that spawns Express and exercises auth, protected state, invalid settings, and authenticated WebSocket. It cannot verify your live Minecraft server, Discord token/command registration, or external AI service without credentials and network access. Run `npm run check` for syntax checks.
