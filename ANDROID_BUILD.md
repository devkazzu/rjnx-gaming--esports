# Android build & release — RJNX GAMING ESPORTS

Application name **RJNX GAMING ESPORTS** · package **`com.rjnxgamingesports.app`** ·
scheme **`rjnxesports://`** · version **1.0.0 (versionCode 1)**.

Source: [`mobile/`](mobile/) — a real React Native + Expo (TypeScript) application, not a WebView.

## 1 · Prerequisites

```bash
node -v            # >= 20
cd mobile && npm install
cp .env.example .env
# EXPO_PUBLIC_API_URL=https://api.your-domain.com/api   (never a localhost URL in a release build)
npx expo login     # for EAS builds
npx eas init       # creates the projectId written into app.json / eas.json
```

For local Gradle builds you additionally need JDK 17 and the Android SDK (`npx expo prebuild -p android`).

## 2 · Run in development

```bash
npx expo start --android      # Expo Go / dev client
npx expo run:android          # native build on device or emulator
```

The `development` EAS profile points `EXPO_PUBLIC_API_URL` at `http://10.0.2.2:3000/api`
(the Android emulator's alias for the host machine).

## 3 · Build release artifacts

```bash
npx eas build -p android --profile preview      # APK  — directly installable, internal testing
npx eas build -p android --profile production   # AAB  — Play Store, autoIncrement versionCode
```

Local (no EAS) alternative:

```bash
npx expo prebuild -p android --clean
cd android
./gradlew assembleRelease     # app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease       # app/build/outputs/bundle/release/app-release.aab
```

Build outputs, logs and the download links are listed by `npx eas build:list`.

## 4 · Signing

**EAS managed credentials (recommended):**

```bash
npx eas credentials            # generate or import an upload keystore
```

`eas.json → production` uses `"credentialsSource": "remote"` and `"autoIncrement": true`, so each
production build bumps the versionCode. Keep the keystore password in your CI secret store — never in
the repository.

**Self-managed keystore:**

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore rjnx-upload.p12 \
  -alias rjnx-upload -keyalg RSA -keysize 2048 -validity 10000
```

Reference it from `eas.json`:

```json
"production": {
  "buildType": "app-bundle",
  "autoIncrement": true,
  "credentialsSource": "local",
  "android": { "keystore": "keystore.json" }
}
```

`keystore.json` (git-ignored) holds `keystorePath`, `keystorePassword`, `keyAlias` and `keyPassword`.

Play App Signing: upload the AAB, let Google hold the app signing key, and keep the **upload** key
locally. Record both SHA-1 and SHA-256 fingerprints — FCM and App Links verification need them.

## 5 · Push notifications (Expo Push → FCM)

1. Create/attach an FCM project in the Expo dashboard (or `eas credentials`) and upload the FCM
   server key.
2. Set `EXPO_ANDROID_SENDER_ID` in the mobile env and, server side, `EXPO_PUSH_ENABLED=true`
   (optionally `EXPO_PUSH_ACCESS_TOKEN` for authenticated receipts).
3. At runtime the app requests `POST_NOTIFICATIONS`, creates the `rjnx-default` channel, obtains an
   Expo push token and registers it with `POST /api/notifications/devices`.
4. The server dispatches through `https://exp.host/--/api/v2/push/send`. When a user has no token the
   notification is stored with `pushStatus = "skipped"` — delivery is never simulated.
5. Verify: **Settings → Notifications → Enable push** in the app, then publish an announcement from
   **Admin → Announcements & push**.

Notification triggers: registration confirmation/approval/waitlist, match reminders, room releases,
result submission/verification/publication/rejection, dispute updates, team invitations, winner and
tournament completion announcements, achievement unlocks, account/security notices.

## 6 · Deep links & back navigation

`app.json` registers `rjnxesports://` plus verified HTTPS App Links for
`https://rjnxgamingesports.com/tournaments*`. Expo Router maps them to native screens:
`/tournament/[slug]`, `/match/[id]`, `/team/[id]`, `/notifications`, `/support`.
Push payloads carry `data.link`, which `routeForNotification()` converts into a screen route.

Hardware back is handled by the native stack: it pops the current route and exits from the root tab
navigator — no WebView history quirks.

## 7 · Assets

`mobile/assets/` contains `icon.png` (1024²), `adaptive-icon.png`, `notification-icon.png` and
`splash.png`, all wired through `app.json` (`expo.android.adaptiveIcon`, `expo-notifications.icon`).
Regenerate them from the brand mark and keep the background `#0a0714`.

## 8 · Pre-release checklist

* [ ] `npm run typecheck` green in `mobile/`
* [ ] `EXPO_PUBLIC_API_URL` points at production HTTPS; no localhost references (`grep -rn "10.0.2.2" mobile/src mobile/app`)
* [ ] No secret in any `EXPO_PUBLIC_*` value
* [ ] versionCode incremented (EAS `autoIncrement` or manual `app.json → android.versionCode`)
* [ ] Upload key fingerprints added to FCM and App Links verification
* [ ] Physical device test: onboarding → register → verify email → tournament register → room reveal →
      result submission with photo evidence → notifications → support ticket → sign out
* [ ] Android back button verified on every stack level
* [ ] Offline behaviour verified (skeletons, error states, pull-to-refresh recovery)
* [ ] Privacy policy URL + Play Console Data safety form completed
* [ ] Internal testing track → closed testing → production rollout

## 9 · CI sketch (GitHub Actions)

```yaml
- run: cd mobile && npm ci
- run: cd mobile && npm run typecheck
- run: cd mobile && npx eas build -p android --profile production --non-interactive
  env:
    EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
    EXPO_PUBLIC_API_URL: ${{ secrets.PROD_API_URL }}
```
