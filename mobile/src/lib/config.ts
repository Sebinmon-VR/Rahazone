import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the Rahazone API lives. The default (the deployed web app) is set in app.json under
 * `extra.apiUrl`.
 *
 * To run the app against the server code on your own machine, use `npm run start:local`. It sets
 * EXPO_PUBLIC_API_URL to `dev-server`, which means "the address this app was loaded from": Expo
 * passes /api on to the local server (see metro.config.js), so it works on any network.
 *
 * EXPO_PUBLIC_API_URL can also be a plain address, e.g. `http://192.168.1.20:4000`, but then the
 * phone must be able to reach that address itself (`localhost` on a phone is the phone).
 */
const fromEnv = process.env.EXPO_PUBLIC_API_URL;
const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;

/** The address Expo is serving this app from, while developing. */
function devServer(): string | null {
  if (Platform.OS === 'web') return globalThis.location?.origin ?? null;
  // The address the app's code was downloaded from is one the phone can certainly reach.
  const bundle = Constants.manifest2?.launchAsset?.url ?? '';
  const origin = /^https?:\/\/[^/]+/.exec(bundle)?.[0];
  if (origin) return origin;
  const host = Constants.expoConfig?.hostUri;
  if (!host) return null;
  return `${Constants.experienceUrl?.startsWith('exps:') ? 'https' : 'http'}://${host}`;
}

export const API_URL = ((fromEnv === 'dev-server' ? devServer() : fromEnv) || fromConfig || 'http://localhost:4000').replace(/\/+$/, '');

/** The server's name without the "https://", for messages about reaching it. */
export const API_HOST = API_URL.replace(/^https?:\/\//, '');

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

export type TestLogin = { label: string; email: string; password: string };

/**
 * Logins offered as one-tap buttons on the sign-in screen while developing. They come from
 * EXPO_PUBLIC_TEST_LOGINS in `.env.local`, which is not committed, as `Label|email|password`
 * entries with ";" between them. A released app has none: the whole list is left out of it.
 */
export const TEST_LOGINS: TestLogin[] = __DEV__
  ? (process.env.EXPO_PUBLIC_TEST_LOGINS ?? '').split(';').flatMap(entry => {
    const [label, email, ...rest] = entry.split('|').map(part => part.trim());
    const password = rest.join('|');
    return label && email && password ? [{ label, email, password }] : [];
  })
  : [];
