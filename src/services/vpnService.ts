import { NativeModules, Platform } from 'react-native';
import { RulesEngine } from '../../RulesEngine';
import { getInternetStatus } from './api';

const { KidGuardVpn } = NativeModules;
const isSupported = Platform.OS === 'android' && !!KidGuardVpn;

export async function requestVpnPermission(): Promise<boolean> {
  if (!isSupported) return false;
  try { return await KidGuardVpn.requestPermission(); } catch { return false; }
}

/**
 * Master enforcement function. Call this:
 *  - on app start
 *  - after rules/status sync
 *  - on INTERNET_CONTROL FCM push
 *
 * Decision order:
 *  1. Parent hard-blocked all internet  → blockAll
 *  2. Schedule says internet off today  → blockAll
 *  3. Some apps have schedule/block     → blockApps
 *  4. Nothing to block                  → stop VPN
 */
export async function enforceInternetControl(): Promise<void> {
  if (!isSupported) return;

  try {
    // 1. Check server-side hard block
    const status = await getInternetStatus();
    if (status.internetBlocked) {
      await KidGuardVpn.blockAllInternet();
      return;
    }
  } catch {
    // Can't reach server — fall through to local rules
  }

  // 2. Schedule-based full block
  if (!RulesEngine.isInternetAllowed()) {
    await KidGuardVpn.blockAllInternet();
    return;
  }

  // 3. Per-app blocking
  const blocked = RulesEngine.getBlockedPackages();
  if (blocked.length > 0) {
    await KidGuardVpn.startBlocking(blocked);
    return;
  }

  // 4. Nothing to block
  const running = await KidGuardVpn.isRunning();
  if (running) await KidGuardVpn.stopBlocking();
}

// Keep old name as alias so existing callers still work
export const enforceAppInternetRules = enforceInternetControl;

/** Instantly block ALL internet (called on INTERNET_CONTROL FCM push). */
export async function blockAllInternet(): Promise<void> {
  if (!isSupported) return;
  await KidGuardVpn.blockAllInternet();
}

/** Lift VPN entirely (called when override or unblock command received). */
export async function stopAllBlocking(): Promise<void> {
  if (!isSupported) return;
  await KidGuardVpn.stopBlocking();
}

export async function isBlockingAll(): Promise<boolean> {
  if (!isSupported) return false;
  return KidGuardVpn.isBlockingAll();
}
