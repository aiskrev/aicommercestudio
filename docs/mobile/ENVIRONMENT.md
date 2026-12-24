# Mobile app: environment

Checked on 2026-12-24. Exact package versions: `apps/mobile/package-lock.json`.

| Component | Version | Note |
|---|---|---|
| Node | 22.24.0 in tests and CI; 24 in the Android image | Expo SDK 58 needs 22.13 or later |
| npm | 10.9.9 | Installs only from the lock file |
| Expo SDK | 58.1.5 | |
| React Native / React | 0.88.2 / 19.3.0 | New Architecture, Hermes |
| Expo Router | 58.1.2 | |
| TypeScript | 6.0.3, strict | |
| Android | minSdk 24, targetSdk 36, compileSdk 37 | Google Play requires target 36 since 2026-08-31 |
| Build tools / NDK | 37.0.0 / 27.1.12297006 | 16 KB pages are checked on the built APK |
| Gradle / JDK | 9.4.1 / 17 | |
| iOS | 16.4 or later, iPhone only | Built on GitHub, `.github/workflows/mobile-ios.yml` |
| Xcode | 26.6 on the GitHub `macos-26` runner | Apple requires 26 or later; not available on Windows |

## On this computer

Windows 11, Docker Desktop, PowerShell 7. No Node or Python on Windows. All JavaScript work runs in a container. The Android SDK, emulator, JDK 17 and Maestro 2.14.0 are in `D:\Android` (about 6 GB). Only packages under the Android SDK License from the stable channel are used: platform-tools 37.0.3, emulator 37.3.10, system image Android 16 `google_apis` x86_64. Nothing is added to PATH.

The emulator needs `-gpu host`; with software drawing the system interface stops responding.

## Pinned packages

`react-native-worklets` 0.13.3, `react-native-reanimated` 4.7.1 and `react-native-gesture-handler` 3.3 are direct dependencies on purpose. Without them npm takes newer versions that do not compile with React Native 0.88. Change them only with `npx expo install --check`.

## Variants

| | development | preview | production |
|---|---|---|---|
| Name | AICS Dev | AICS Preview | A.I. Commerce Studio |
| Identifier | `com.aicommercestudio.mobile.dev` | `com.aicommercestudio.mobile.preview` | `com.aicommercestudio.mobile` |
| API | local, port 8400 | public site | public site |
| Requests | sent to the local API | text is copied, official form opens | sent in the app |
| Unencrypted HTTP | allowed | blocked | blocked |
| Signed with | public Android debug key | public Android debug key | nothing; the owner signs it with `sign-release.ps1` |
| New version row (Android) | yes | yes | yes; must be off for Google Play |

All values are public. No key or password belongs in the app. `BUILD_NUMBER` in `app.config.ts` goes up for every file that leaves the computer.

## Known vulnerabilities in packages

`npm audit` on 2026-12-24: 28 findings (6 high, 22 moderate, 0 critical).

- **Where they are:** `domutils`, `css-what`, `glob`, `minimatch` and `parse5`. They come with Expo, React Native SVG, Jest and their build tools.
- **In the app itself:** a search for known strings of `domutils` and `css-what` in the Android bundle found none. The app does not parse CSS or HTML from outside.
- **Why not fixed:** npm offers only a downgrade to Expo 52 or React Native SVG 10. Check again at the next Expo update.
