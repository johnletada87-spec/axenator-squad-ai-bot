# FLIX WEB PROJECT

A small, self-hostable management app for a Minecraft Java AFK bot, Discord bot, optional AI helper, and responsive live dashboard. The dashboard talks to real bot processes in this Node.js service; it does not display pretend connection states.

## Current stage

The initial working foundation includes password-protected dashboard APIs, signed HTTP-only sessions, live WebSocket updates, a Mineflayer connection controller with retry and idle-only behavior, Discord slash commands and optional chat relay, and optional AI help. Integrations stay offline until configured. The dashboard reports their actual states.

## Requirements and local setup

- Node.js 20 or newer and npm.
- A reachable Minecraft **Java Edition** server. Offline authentication is the default; only use it on a server configured to accept offline-mode clients. Do not use this AFK bot to evade a server's rules.
- A Discord application/bot only if you want Discord features. Enable the **Message Content Intent** in the Discord developer portal to use relay. Give the bot only the permissions it needs (view/send messages, use application commands).

```sh
 git clone https://github.com/johnletada87-spec/axenator-squad-ai-bot.git
 cd axenator-squad-ai-bot
 cp .env.example .env
 # Edit .env: set DASHBOARD_PASSWORD and a random SESSION_SECRET of at least 32 characters.
 npm install
 npm test
 npm start
```

Open `http://localhost:3000`, sign in with `DASHBOARD_PASSWORD`. To generate a session secret, use `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep `.env` private. The health endpoint is `GET /health`; it exposes only process health, not credentials. The app binds to `0.0.0.0` by default for container platforms.

## Minecraft bot

Set `MC_HOST`, `MC_PORT`, and `MC_USERNAME`; optionally set `MC_VERSION` and `MC_RECONNECT_MS`. Press **Start bot** in the dashboard. The bot makes no movement or gameplay actions and reconnects after disconnects while desired to be running. Stop disables retries. The bot uses the configured Minecraft authentication mode; `offline` does not work on online-mode servers. Microsoft authentication/account setup is not automated here. Never place account passwords or access tokens in the dashboard.

## Discord bot

Create a bot in the Discord Developer Portal, then set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. Set `DISCORD_GUILD_ID` for quick guild-scoped command registration (recommended during development); otherwise commands are registered globally and can take time to appear. Add the bot to your server with `bot` and `applications.commands` scopes. Optional settings: announcement channel and admin role IDs. Commands include `/server-status`, `/players`, `/bot-status`, `/uptime`, `/help`, `/announce`, and `/minecraft-chat`. Announcement and chat management are restricted to administrators or the configured admin role. Discord-to-Minecraft relay only accepts messages in the configured announcement/relay channel and forwards plain text; bot commands and other bots are ignored. Do not enable Message Content Intent unless relay is needed.

## AI assistant

AI is optional. Without `AI_API_KEY`, the assistant explains that it is unavailable and the rest of the app continues to work. To enable it, configure an OpenAI-compatible chat-completions API key, base URL and model. The assistant is instructed not to execute commands; its output is advice only. Treat external AI services as third parties and do not send secrets or private server data in prompts.

## Deployment and free-tier limits

Run this Node.js process on a host that supports long-running services and outbound TCP to your Minecraft server. Free tiers may sleep, restart, impose CPU/RAM/network limits, or block outbound game ports; continuous uptime is not guaranteed. GitHub Actions and GitHub Pages are not bot hosting. Configure the host's start command as `npm start`, supply environment variables through its secret manager, and point health checks to `/health`. Use HTTPS in production; the session cookie is marked Secure when `NODE_ENV=production`. Set a persistent volume only if future features require persistent data: current state/logs are in memory and disappear at restart. Graceful shutdown stops accepting work, closes WebSockets, and asks both bots to stop.

## Security notes

- Dashboard operations require a configured password and signed session cookie. No tokens or server secrets are returned by APIs or rendered in the browser.
- Use HTTPS for remote access, a unique strong password, a random session secret, and least-privilege Discord permissions.
- Do not expose this dashboard directly to the public internet without HTTPS and platform-level protection/rate limiting. No remote shell or unrestricted console endpoint exists.
- Bot logs are bounded and held in memory. Admin actions are recorded in the audit log.

## Project layout

- `dashboard/` responsive static dashboard and assistant interface
- `backend/` Express API, authentication, health and WebSocket monitoring
- `minecraft-bot/` Mineflayer lifecycle controller
- `discord-bot/` discord.js commands, permissions and relay
- `shared/` validation and safe runtime configuration
- `docs/` deployment notes

## Testing

`npm test` runs dependency-free unit tests for input validation and configuration masking. `npm run check` checks JavaScript syntax. A live Minecraft or Discord connection test requires credentials and reachable servers; no successful connection is claimed until the respective library emits `online`/`ready`.
