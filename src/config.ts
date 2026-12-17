import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the Django backend lives.
 *
 * The old code hard-coded http://localhost:8000. On a phone, "localhost" is the
 * phone itself, so every request failed and the app silently showed fallback
 * data. Now, in order:
 *   1. EXPO_PUBLIC_API_URL from .env, if you set it
 *   2. On web: localhost
 *   3. On a device / emulator via Expo Go: the same computer that's running
 *      the Expo dev server (its LAN IP), port 8000
 *   4. Android emulator fallback: 10.0.2.2 (the emulator's alias for your PC)
 *
 * Run Django with:  python manage.py runserver 0.0.0.0:8000
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  if (Platform.OS === 'web') return 'http://localhost:8000/api';

  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.7:8081"
  const host = hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:8000/api`;
  }

  if (Platform.OS === 'android') return 'http://10.0.2.2:8000/api';
  return 'http://localhost:8000/api';
}

export const API_URL = resolveApiUrl();
