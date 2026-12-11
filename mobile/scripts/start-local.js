/**
 * npm run start:local
 *
 * Runs the app against the code on this computer instead of the deployed site:
 *   1. starts the API from ../server, unless one is already answering;
 *   2. starts Expo with the app told to reach the API through Expo's own address
 *      (metro.config.js passes /api on to the local server).
 *
 * A tunnel is used unless you say otherwise, so the phone does not have to be on the same Wi-Fi:
 *   npm run start:local              phone on any network
 *   npm run start:lan                phone on the same Wi-Fi (faster)
 */
/* global __dirname */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const api = (process.env.RZ_LOCAL_API || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const serverDir = path.join(__dirname, '..', '..', 'server');
const args = process.argv.slice(2);

/** Any answer at all, even "not signed in", means the API is up. */
const answering = () => fetch(`${api}/api/auth/me`, { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);

async function main() {
  let server = null;
  if (await answering()) {
    console.log(`Using the Rahazone server already running at ${api}`);
  } else {
    const env = { ...process.env, PORT: new URL(api).port || '80' };
    // The address Expo gives out is public while it runs, so the server must not sign logins with
    // the placeholder secret from the code.
    let saved = '';
    try { saved = fs.readFileSync(path.join(serverDir, '.env'), 'utf8'); } catch { /* no .env file */ }
    if (!env.JWT_SECRET && !/^JWT_SECRET=\S/m.test(saved)) {
      env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
      console.log('No JWT_SECRET in server/.env: using a new one for this run, so you will sign in again after each restart.');
    }
    console.log('Starting the Rahazone server (the database can take a minute to wake)…');
    server = spawn(process.execPath, ['src/index.js'], { cwd: serverDir, env, stdio: ['ignore', 'ignore', 'inherit'] });
    let gone = false;
    server.on('exit', () => { gone = true; });
    const deadline = Date.now() + 120_000;
    while (!await answering()) {
      if (gone) throw new Error('The Rahazone server stopped while starting. Run "npm run dev:server" in the project folder to see why.');
      if (Date.now() > deadline) { server.kill(); throw new Error(`The Rahazone server did not answer at ${api} within two minutes.`); }
      await new Promise(r => setTimeout(r, 1000));
    }
    console.log(`Rahazone server ready at ${api}`);
  }

  const how = args.some(a => ['--tunnel', '--lan', '--localhost', '--offline'].includes(a)) ? [] : ['--tunnel'];
  const expo = spawn(process.execPath, [require.resolve('expo/bin/cli'), 'start', ...how, ...args], {
    cwd: path.join(__dirname, '..'), stdio: 'inherit',
    env: { ...process.env, RZ_LOCAL_API: api, EXPO_PUBLIC_API_URL: 'dev-server' },
  });
  const stop = () => { if (server) server.kill(); };
  process.on('SIGINT', () => {}); // Ctrl+C reaches Expo directly; we leave when it does
  process.on('exit', stop);
  expo.on('exit', (code) => { stop(); process.exit(code ?? 0); });
}

main().catch((e) => { console.error(e.message); process.exit(1); });
