# KidGuard — Parental Controls

A full-stack parental control system: **Next.js parent dashboard** + **Node.js backend** + **React Native (Expo Bare) mobile app**.

---

## Architecture

```
dashboard/          Next.js 14 parent web app
backend/            Node.js + Express + Prisma API
mobile/             React Native (Expo Bare) child app
```

---

## Quick Start

### 1 — Backend

```bash
cd backend
cp .env.example .env          # fill in JWT_SECRET, FIREBASE_SERVICE_ACCOUNT
npm install
npx prisma migrate dev --name init
npx prisma generate
npm run dev                   # runs on :4000
```

### 2 — Dashboard

```bash
cd dashboard
# create .env.local:
#   NEXT_PUBLIC_API_URL=http://localhost:4000/api
npm install
npm run dev                   # runs on :3000
```

### 3 — Mobile App

```bash
cd mobile
npm install
npx expo prebuild             # generates android/ and ios/ folders

# Android
npx expo run:android

# iOS
npx expo run:ios
```

Set `EXPO_PUBLIC_API_URL` in a `.env` file pointing at your backend.

---

## Firebase Setup (required for push notifications)

1. Create a Firebase project at https://console.firebase.google.com
2. Add **Android** and **iOS** apps to the project
3. Download `google-services.json` → place in `mobile/android/app/`
4. Download `GoogleService-Info.plist` → place in `mobile/ios/`
5. In Firebase console → Project Settings → Service accounts → Generate new private key
6. Paste the JSON as `FIREBASE_SERVICE_ACCOUNT` in `backend/.env`

---

## Android Native Module — Required Kotlin Files

You must write these native modules in `mobile/android/app/src/main/java/com/kidguard/`:

### `UsageModule.kt`
Wraps `UsageStatsManager` to return per-app daily usage.
- Expose `hasUsagePermission()`, `openUsageSettings()`, `getDailyUsage(date)`
- Register in `MainApplication.kt`

### `VpnModule.kt`
Extends `VpnService`. Creates a local TUN interface.
Intercepts DNS queries (UDP port 53) and returns NXDOMAIN for blocked domains.
- Expose `isRunning()`, `start(blockedDomains)`, `stop()`, `updateBlocklist(domains)`

### `AppBlockerModule.kt`
Extends `AccessibilityService`. Watches `TYPE_WINDOW_STATE_CHANGED` events.
When a blocked app comes to foreground, calls `performGlobalAction(GLOBAL_ACTION_HOME)`.
- Expose `isAccessibilityEnabled()`, `openAccessibilitySettings()`, `setBlockedApps(list)`

### Required `AndroidManifest.xml` additions:
```xml
<uses-permission android:name="android.permission.PACKAGE_USAGE_STATS"
    tools:ignore="ProtectedPermissions"/>
<uses-permission android:name="android.permission.BIND_VPN_SERVICE"/>
<uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>

<service android:name=".KidGuardVpnService"
    android:permission="android.permission.BIND_VPN_SERVICE">
  <intent-filter><action android:name="android.net.VpnService"/></intent-filter>
</service>

<service android:name=".KidGuardAccessibilityService"
    android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
  <intent-filter>
    <action android:name="android.accessibilityservice.AccessibilityService"/>
  </intent-filter>
  <meta-data android:name="android.accessibilityservice"
      android:resource="@xml/accessibility_service_config"/>
</service>
```

---

## iOS Native Module — Required Swift Files

### FamilyControls entitlement
Add to `mobile/ios/KidGuard.entitlements`:
```xml
<key>com.apple.developer.family-controls</key>
<true/>
```

### Required Swift files in `mobile/ios/KidGuard/`:

**`FamilyControlsModule.swift`** — RCTBridgeModule wrapping:
- `AuthorizationCenter.shared.requestAuthorization(for:)` → requestAuthorization
- `ManagedSettingsStore` → setBlockedApps, setAppTimeLimit, setAllowedAppsOnly
- `DeviceActivityCenter` → setDailySchedule

**`NetworkExtModule.swift`** — RCTBridgeModule that manages:
- `NETunnelProviderManager` (DNS proxy configuration)
- Start/stop the DNS proxy extension

**DNS Proxy Extension** (separate Xcode target):
- New target → Network Extension → DNS Proxy Provider
- Implement `NEDNSProxyProvider`
- Blocked domains → respond with NXDOMAIN
- Shares blocked domains via `UserDefaults(suiteName: "group.com.kidguard")`

### App Groups (required for extension data sharing):
In Xcode → Signing & Capabilities → + Capability → App Groups
Add group: `group.com.kidguard` to both the main app target and the DNS extension target.

---

## Data Flow

```
Parent opens dashboard
  → Creates device slot → gets 6-char pairing code
  
Child installs mobile app
  → Enters pairing code → app gets device JWT token
  
Parent sets rules in dashboard
  → PUT /api/rules/:deviceId
  → Backend pushes FCM message to child device
  → Child app receives rules in background → enforces immediately
  
Child app (every 15 min)
  → Reads UsageStats (Android) / DeviceActivityReport (iOS)
  → POST /api/usage/log
  → Parent sees updated charts in dashboard
```

---

## Environment Variables

### backend/.env
```
DATABASE_URL="file:./dev.db"
JWT_SECRET="your-long-random-secret-here"
PORT=4000
DASHBOARD_URL="http://localhost:3000"
FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'
```

### dashboard/.env.local
```
NEXT_PUBLIC_API_URL=http://localhost:4000/api
```

### mobile/.env
```
EXPO_PUBLIC_API_URL=http://localhost:4000/api
```

---

## Security Notes

- The device JWT is long-lived (1 year) and stored in `expo-secure-store` (device keychain).
- The parent JWT expires in 7 days and is stored in cookies (httpOnly in production).
- The VPN never routes traffic off-device — it's a local loopback DNS filter only.
- Uninstalling the app on Android requires disabling Device Administrator first (add `DeviceAdminReceiver` to prevent casual uninstall by children).

---

## Production Checklist

- [ ] Set `JWT_SECRET` to a 64+ char random string
- [ ] Use PostgreSQL instead of SQLite (`DATABASE_URL="postgresql://..."`)
- [ ] Deploy backend behind HTTPS (reverse proxy: nginx / Caddy)
- [ ] Set `DASHBOARD_URL` to your actual domain in backend
- [ ] Enable `httpOnly` and `secure` flags on JWT cookie
- [ ] Submit for Apple "Family Controls" entitlement approval (required before App Store)
- [ ] Add Android `DeviceAdminReceiver` to prevent uninstall
- [ ] Set up rate limiting on `/api/auth/login` (prevent brute force)
