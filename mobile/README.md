# RJNX GAMING ESPORTS — Android application

Native Android client for the RJNX GAMING ESPORTS platform.
**PLAY. COMPETE. CONQUER. — BE SAVAGE. NOT AVERAGE.**

This is a real native application (React Native + Expo + TypeScript), *not* a WebView
wrapper. It talks to the same hardened PostgreSQL-backed API as the website, stores its
session token in Expo SecureStore (Android Keystore) and receives Android push through
the Expo Push Service (FCM underneath).

| Property | Value |
| --- | --- |
| Application name | RJNX GAMING ESPORTS |
| Package name | `com.rjnxgamingesports.app` |
| Deep link scheme | `rjnxesports://` |
| Version | 1.0.0 (versionCode 1, EAS `autoIncrement` on production) |
| Min Android | API 24 (Expo SDK 52 default) |
| Deliverables | release **APK** (preview profile) and **AAB** (production profile) |
| Design tokens | midnight `#0A0714`, purple surfaces `#120B20/#1A0F2E/#2A1648`, violet `#9B55FF`, magenta `#FF79C6`, success `#47D7AC`, danger `#FF4D6D` |
| Type check | `npm install && npm run typecheck` — clean |

## Project layout

```
mobile/
├── app/                      # Expo Router file-based native navigation
│   ├── _layout.tsx           # root stack, auth gate, splash, push registration, deep links
│   ├── (auth)/               # onboarding carousel · login · register · forgot/reset password
│   ├── (tabs)/               # premium bottom navigation
│   │   ├── _layout.tsx       # 6 tabs: Home · Events · Matches · Teams · Board · Profile
│   │   ├── index.tsx         # Home: welcome, profile summary, featured events, fixtures,
│   │   │                     #       live status, announcements, news, board preview, quick actions
│   │   ├── tournaments.tsx   # filterable tournament list with live registration state
│   │   ├── matches.tsx       # My Matches: upcoming / ongoing / completed
│   │   ├── teams.tsx         # invitations, roster creation, team directory
│   │   ├── leaderboard.tsx   # global / weekly / monthly, players & teams, per game
│   │   ├── profile.tsx       # identity, stats, achievements, edit profile, push, sign out
│   │   └── settings.tsx      # API/system health, push, deep links, session, about, sign out
│   ├── tournament/[slug].tsx # details, rules, prizes, schedule, roster, register/cancel
│   ├── match/[id].tsx        # countdown, PRIVATE room reveal, check-in, result
│   │                         # submission with photo evidence, disputes
│   ├── team/[id].tsx         # roster management, invites, statistics, history
│   ├── notifications.tsx     # feed, read/unread, deep link routing
│   └── support.tsx           # support tickets: open, thread, reply
├── src/
│   ├── api.ts                # fetch client: bearer auth, API envelope, ApiError
│   ├── auth.tsx              # AuthProvider: session persistence, sign in/up/out, reset
│   ├── notifications.ts      # expo-notifications: channel, token registration, deep links
│   ├── theme.ts              # midnight violet tokens shared with the web design system
│   └── ui.tsx                # Screen (pull-to-refresh), Card, Button, Badge, Field,
│                             # Input, StatTile, Avatar, Skeleton, Empty/Error states
├── assets/                   # icon, adaptive icon, notification icon, splash
├── app.json                  # package, scheme, permissions, plugins, intent filters
├── eas.json                  # development / preview (APK) / production (AAB) profiles
└── babel.config.js
```

## Configuration

```bash
cd mobile
cp .env.example .env       # EXPO_PUBLIC_API_URL=https://api.your-domain.com/api
npm install
```

`EXPO_PUBLIC_*` values are inlined into the client bundle — never place secrets there.
All secrets (database URL, session secret, email/push provider keys) stay on the server.

## Run

```bash
npx expo start --android          # Expo Go / dev client
npx expo run:android              # native build on a device or emulator
```

## Build release artifacts

```bash
# installable APK (internal testing)
npx eas build -p android --profile preview

# Play Store App Bundle
npx eas build -p android --profile production

# local Gradle alternative (no EAS)
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease bundleRelease
```

Signing, upload keys, Play Console listing steps and the pre-release checklist are
documented in [`/ANDROID_BUILD.md`](../ANDROID_BUILD.md) and mirrored in-app at
`/android/build` on the website.

## Push notifications

1. `requestPermissions()` asks for `POST_NOTIFICATIONS` (Android 13+).
2. `ensureAndroidChannel()` creates the `rjnx-default` channel (high importance, red light, vibration).
3. `syncDeviceToken()` obtains the Expo push token and registers it with
   `POST /api/notifications/devices` for the signed-in account.
4. The server dispatches through `https://exp.host/--/api/v2/push/send`. If a user has no
   registered token the notification is stored with `pushStatus = "skipped"` — delivery is
   never faked.
5. `addNotificationResponseReceivedListener` maps the payload/link to a native screen
   (`match/[id]`, `tournament/[slug]`, `team/[id]`, tabs).

Production FCM setup (SHA fingerprints, server key upload, `EXPO_ANDROID_SENDER_ID`) is
covered in `/DEPLOYMENT.md`.

## Behaviour guarantees

- Hardware **back button**: handled by the native stack — pops routes, exits from root tabs.
- **Offline / loading**: skeleton loaders, pull-to-refresh on every list, explicit empty and
  error states with retry, and a network error message when the API is unreachable.
- **Haptics**: success/error feedback on registration, sign in and result submission.
- **Session**: restored from SecureStore at boot; 401/403 clears the token and returns to login.
- **Suspended accounts**: the API rejects them at `/auth/login` and `/auth/me`; the app shows
  the server message rather than silently failing.
- **Theming**: dark by default (`userInterfaceStyle: automatic`, dark tokens), consistent with
  the web design system.

## Type checking

```bash
npm run typecheck     # tsc --noEmit against mobile/tsconfig.json
```
