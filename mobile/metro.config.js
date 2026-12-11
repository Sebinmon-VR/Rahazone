// https://docs.expo.dev/guides/customizing-metro/
const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * `npm run start:local` (scripts/start-local.js) sets RZ_LOCAL_API to the API running on this
 * computer. Expo's own server then passes every /api request on to it, so the app talks to one
 * address only: the one it was loaded from. That works on any network, through `--tunnel` too,
 * with no firewall rule and no "local network" question from the browser.
 */
const localApi = process.env.RZ_LOCAL_API;
if (localApi) {
  const { hostname, port } = new URL(localApi);
  const before = config.server.enhanceMiddleware;
  config.server.enhanceMiddleware = (metro, server) => {
    const rest = before ? before(metro, server) : metro;
    return (req, res, next) => {
      if (!req.url.startsWith('/api/')) return rest(req, res, next);
      const upstream = http.request(
        { hostname, port, path: req.url, method: req.method, headers: { ...req.headers, host: `${hostname}:${port}` } },
        (answer) => { res.writeHead(answer.statusCode, answer.headers); answer.pipe(res); });
      upstream.on('error', () => {
        if (res.headersSent) return res.end();
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'The Rahazone server on this computer is not running. Start it and try again.' }));
      });
      req.pipe(upstream);
    };
  };
}

/**
 * Fault-finding only: with RZ_LOG_REQUESTS set to a file, every request that reaches Expo's server
 * is noted there (time, caller, address asked for, the asking app). It shows whether a phone is
 * getting through at all, which Expo itself does not print.
 */
if (process.env.RZ_LOG_REQUESTS) {
  const fs = require('node:fs');
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (event, req, ...rest) {
    if (event === 'request' && req && req.url) {
      const line = [new Date().toISOString().slice(11, 19), req.socket.remoteAddress, req.headers['x-forwarded-for'] || '-',
        req.method, req.url.slice(0, 90), `UA=${(req.headers['user-agent'] || '').slice(0, 60)}`].join(' ');
      try { fs.appendFileSync(process.env.RZ_LOG_REQUESTS, `${line}\n`); } catch { /* the log is a convenience only */ }
    }
    return emit.call(this, event, req, ...rest);
  };
}

module.exports = config;
