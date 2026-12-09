# Deployment notes

## Single service deployment

This first implementation keeps the dashboard and both bot controllers in one Node process. It is intentionally suitable for a small always-on Node service; splitting bot and dashboard processes is a future scale-out step and needs authenticated service-to-service messaging. Do not expose bot ports publicly.

1. Deploy this existing repository to a Node 20+ service host.
2. Build/install command: `npm install`; start command: `npm start`.
3. Set all values from `.env.example` in the host's secret/environment settings. Require HTTPS in production.
4. Configure the host health check to `GET /health`.
5. Check service logs and dashboard status before starting either bot.

Free hosting may sleep, restart, have memory limits, or disallow outbound Minecraft traffic. A sleeping host cannot keep either bot online. GitHub Actions is CI, not a 24/7 host. No uptime promise is made.

## Verify locally

```sh
npm test
npm run check
npm start
curl -i http://localhost:3000/health
```

`/health` is intentionally public and reveals only a boolean health value and process uptime. All management endpoints and the live WebSocket require the authenticated dashboard session.
