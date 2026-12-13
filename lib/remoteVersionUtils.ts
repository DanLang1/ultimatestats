import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { APP_STORE_URL, LATEST_VERSION_JSON_URL, PLAY_STORE_URL } from './constants';
import { reportError } from './sentry';

export const LAST_DISMISSED_REMOTE_VERSION_KEY = 'ultimatestats_last_dismissed_remote_version';

/** The published `latest-version.json`. `minimumVersion` is absent until a build is retired. */
interface PublishedVersions {
  latestVersion: string;
  minimumVersion?: string;
}

export interface RemoteVersionStatus {
  hasUpdate: boolean;
  latestVersion: string | null;
  /** The installed build is older than the published minimum, so new games and sharing are off. */
  isUpdateRequired: boolean;
}

function getCurrentVersion(): string {
  const version = Constants.expoConfig?.version;
  if (!version) throw new Error('App config has no version');
  return version;
}

/** Compares dotted numeric versions such as `2.10.0` and `2.9.1`. */
function isNewerVersion(candidate: string, current: string): boolean {
  const candidateParts = candidate.split('.').map(Number);
  const currentParts = current.split('.').map(Number);
  const length = Math.max(candidateParts.length, currentParts.length);

  for (let index = 0; index < length; index++) {
    const difference = (candidateParts[index] ?? 0) - (currentParts[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

async function fetchPublishedVersions(): Promise<PublishedVersions | null> {
  try {
    const response = await fetch(LATEST_VERSION_JSON_URL, {
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function getLastDismissedRemoteVersion(): Promise<string | null> {
  return AsyncStorage.getItem(LAST_DISMISSED_REMOTE_VERSION_KEY);
}

export async function setLastDismissedRemoteVersion(version: string): Promise<void> {
  await AsyncStorage.setItem(LAST_DISMISSED_REMOTE_VERSION_KEY, version);
}

/** Opens U-Stat's store page. A failure to open is reported rather than thrown. */
export async function openStoreListing(): Promise<void> {
  try {
    await Linking.openURL(Platform.OS === 'ios' ? APP_STORE_URL : PLAY_STORE_URL);
  } catch (error) {
    reportError('remote-update-open', error);
  }
}

export async function checkRemoteVersion(): Promise<RemoteVersionStatus> {
  const [published, lastDismissed] = await Promise.all([
    fetchPublishedVersions(),
    getLastDismissedRemoteVersion(),
  ]);

  // Without the published versions (offline at a field, say) nothing is offered or required.
  if (!published?.latestVersion) {
    return { hasUpdate: false, latestVersion: null, isUpdateRequired: false };
  }

  const { latestVersion, minimumVersion } = published;
  const currentVersion = getCurrentVersion();
  // A build ahead of the published version (e.g. during App Review) must not prompt an update.
  const hasUpdate =
    isNewerVersion(latestVersion, currentVersion) && lastDismissed !== latestVersion;
  const isUpdateRequired =
    minimumVersion !== undefined && isNewerVersion(minimumVersion, currentVersion);
  return { hasUpdate, latestVersion, isUpdateRequired };
}
