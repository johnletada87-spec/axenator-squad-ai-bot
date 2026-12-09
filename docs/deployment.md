# Deployment notes

## Single service deployment

This version runs dashboard, Express API, WebSocket monitoring, and both bot clients in one Node process. Separating processes requires authenticated service-to-service messaging; do not expose bot ports publicly.

1. Deploy this existing repository to a Node 20+ service host.
2. Install command: `npm install`; start command: `npm start`.
3. Set values from `.env.example` in the host's secret/environment settings. Require HTTPS in production; never commit `.env`.
4. Configure the host health check to `GET /health`.
5. Set optional Discord channel, role and application identifiers before enabling the Discord bot. Check dashboard status before starting Minecraft.

Free hosting may sleep, restart, impose memory limits, or block outbound Minecraft traffic. A sleeping host cannot keep either bot online. GitHub Actions and static Pages are not bot hosting; continuous uptime is not guaranteed.

## Verify locally

```sh
npm test
npm run check
npm start
curl -i http://localhost:3000/health
```

Tests exercise Minecraft lifecycle with a fake Mineflayer transport, plus the real Express auth/API and authenticated WebSocket using a locally spawned backend. They do not prove external Minecraft or Discord credentials/network access; those require your configured server and bot account. `/health` is public and reveals only process health and uptime. All management endpoints and live WebSockets require a signed session.
