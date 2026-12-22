import { Alert, Linking, Platform } from "react-native";

// Google Play in-app updates (https://developer.android.com/guide/playcore/in-app-updates).
// Only works for builds installed from the Play Store; elsewhere the check
// simply reports no update.

const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.osteos.homecare";

// Play Console "in-app update priority" at or above this forces the update.
const IMMEDIATE_PRIORITY = 4;

// Don't ask again more often than this when the app comes back to the foreground.
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let lastCheck = 0;
let checking = false;
// Store version the user said "Later" to in this session.
let dismissedVersion = null;

/** The native module, or null when this build doesn't include it yet. */
function loadModule() {
  if (Platform.OS !== "android") return null;
  try {
    // Required lazily so a build made before the module was added doesn't crash.
    return require("expo-in-app-updates");
  } catch {
    return null;
  }
}

function openPlayStore() {
  Linking.openURL(`market://details?id=com.osteos.homecare`).catch(() =>
    Linking.openURL(PLAY_STORE_URL).catch(() => {}),
  );
}

async function startUpdate(updates, immediate) {
  try {
    const started = await updates.startUpdate(immediate);
    if (!started) openPlayStore();
  } catch {
    openPlayStore();
  }
}

/**
 * Checks Google Play for a newer version and asks the user to update.
 * High-priority releases (Play Console priority 4-5) are installed straight
 * away with Play's full-screen update; others show a "Later / Update" prompt
 * and download in the background (the app restarts once it is downloaded).
 */
export async function checkForAppUpdate({ force = false } = {}) {
  const updates = loadModule();
  if (!updates || checking) return;
  if (!force && Date.now() - lastCheck < CHECK_INTERVAL_MS) return;

  checking = true;
  lastCheck = Date.now();
  try {
    const info = await updates.checkForUpdate();
    if (!info?.updateAvailable) return;

    // An interrupted forced update: resume it.
    if (info.updateInProgress) {
      await startUpdate(updates, true);
      return;
    }

    const mustUpdate =
      (info.serverPriority ?? 0) >= IMMEDIATE_PRIORITY && info.immediateAllowed;
    if (mustUpdate) {
      await startUpdate(updates, true);
      return;
    }

    if (!force && dismissedVersion === info.storeVersion) return;

    Alert.alert(
      "Update available",
      "A new version of Homecare is available on the Play Store. Update now to get the latest features and fixes.",
      [
        {
          text: "Later",
          style: "cancel",
          onPress: () => {
            dismissedVersion = info.storeVersion;
          },
        },
        {
          text: "Update",
          onPress: () =>
            startUpdate(updates, info.flexibleAllowed ? false : undefined),
        },
      ],
    );
  } catch {
    // No Play Store, offline, or a sideloaded build: nothing to do.
  } finally {
    checking = false;
  }
}
