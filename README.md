# SmartBuddy for Expo

React Native / Expo SDK 58 migration of the existing Flutter Staff Mate application.

**This is the first implemented migration, not full Flutter feature parity.** Login/OTP, the main workspace and selected clinical/HR workflows have been ported. See [MIGRATION_STATUS.md](MIGRATION_STATUS.md) for the remaining work. Backend sign-in and writes require verification with a real test account.

## Run

Install Node **22.13 or newer** for installs, validation and builds. Startup scripts automatically launch Expo with Node 22 through npx, including when the global Node is still 20. Mobile startup selects ngrok explicitly and chooses a free port automatically.

```powershell
cd 'E:\STAFF MATE 72026\SmartBuddyApp'
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run start:go
```

Scan the terminal QR using an Expo Go version compatible with SDK 58 for an initial UI preview. For HTTP configuration, native permissions and complete device behavior, use a development build; Expo Go does not use this project's native config plugins.

For Network inspection, install [SmartBuddy's development APK](dist/builds/SmartBuddy-development-arm64.apk) on your ARM64 Android phone, close the old DevTools window and Expo Go, then run `npm run start:network`. Open the QR in the **SmartBuddy development app**, press `j` in the Metro terminal, select **Expo Network**, start recording, and repeat the action that sends a request. The command explicitly selects the development client and clears Metro's cache. Expo Go can trigger the [multiple React Native hosts limitation](https://github.com/react-native-community/discussions-and-proposals/discussions/954), which disables inspection before requests can be recorded. Cache clearing alone does not fix that native-host limitation. See [Network troubleshooting](docs/NATIVE_RUN_GUIDE.md#network-inspector-unavailable).

```powershell
npm run build:android:local
```

This uses an isolated short build path on this Windows machine and needs the Android SDK/JDK installed. Install the development APK, then use npm run start:device. Windows cannot build iOS locally. To build through EAS after connecting your own Expo account:

```powershell
npx eas-cli@latest build --profile preview --platform android
```

The preview profile produces an Android APK. The SDK-compatible development client is already installed. For Android/iPhone development builds, signing requirements and native run commands, see [the native run guide](docs/NATIVE_RUN_GUIDE.md). No cloud build was uploaded or published.

## API configuration

Edit `.env` using `.env.example`. Defaults match the currently active Flutter servers:

| Setting                        | Current server              |
| ------------------------------ | --------------------------- |
| EXPO_PUBLIC_SMARTCARE_BASE_URL | http://103.159.239.222:80   |
| EXPO_PUBLIC_HR_BASE_URL        | http://103.177.84.241:9099  |
| EXPO_PUBLIC_SAM_BASE_URL       | http://103.159.239.222:9091 |
| EXPO_PUBLIC_REMOTE_ADDR        | 103.159.239.222             |

The published HR host `http://103.177.84.241:9099` currently rejects browser CORS preflight (403), so development uses the active LAN gateway above. Keep the computer and phone on the same Wi-Fi and replace the address with the computer's LAN IP when it changes. The local config plugin permits cleartext only for the configured API hosts on Android and adds per-host ATS exceptions on iOS; it does not enable unrestricted HTTP. Restart Metro after changing environment variables. Rebuild the native app when changing HTTP hosts.

When HTTPS is available, change these URLs to `https://...`. The plugin automatically omits exceptions for HTTPS servers during the next native build. Browser previews also depend on backend CORS configuration; an HTTPS web deployment cannot call HTTP APIs.

## Existing behavior preserved

- AES-256-CBC credential encryption with CryptoJS/OpenSSL-compatible salted envelope and the Flutter server's existing passphrase.
- Main APIs use `SmartCare` tokens; HR APIs use `Bearer` and the `_hrms` clinic suffix.
- Password sign-in remains provisional until the selected Email/Mobile OTP verification succeeds. Login now follows the active Dart verification dialog: manual contact selection, channel-specific APIs and 300-second resend. See [OTP source analysis](docs/OTP_MIGRATION.md).
- Provisional sessions and plaintext passwords are never persisted.
- Native verified tokens use SecureStore. Web sessions are deliberately memory-only.
- Refresh calls share a request per login attempt. Late login, OTP, request and refresh responses cannot cross account changes. Offline refresh failure preserves credentials and offers protected retry.
- API errors are shown with retry controls. No fabricated patient or HR data.
- Existing brand colors, welcome artwork and Poppins heading font.

## Current audit fixes

A01-A09, selected-channel OTP, task management and clinical voice/intake flows have implemented fixes with 189 regression tests. HR year-cycle resolution and date/paging controls, native camera recovery and clinical save confirmation/duplicate guards were also added. See [fixes, evidence and remaining limits](docs/FIX_REPORT.md). The remaining Flutter modules are still migrations.

## Validation

```powershell
npm run typecheck
npm run lint
npm test
npm run export:web
npm run export:android
npm run export:ios
npm run verify:native
npx expo-doctor
```

Native JavaScript export validates bundling; it is not an APK build or device test.

## Project structure

- `src/app/`: Expo Router screens and protected navigation.
- `src/core/`: session lifecycle, encryption, request client and data contracts.
- `src/config/api.ts`: main/HR/SAM hosts and endpoint registry.
- `src/services/`: existing backend integrations.
- `src/components/`: shared UI, records, contact verification and vitals form.
- `plugins/with-api-http.js`: host-scoped HTTP compatibility configuration.
- `tests/`: encryption, tenant headers and session regression tests.

Flutter source remains in its original directory. Native identifiers use `com.pranam.smartbuddy.expo` so this version can be tested alongside Flutter. Decide the production store identity before release.

After changing API protocols/hosts, regenerate native configuration before a local build with `npx expo prebuild --clean`. This regenerates the ignored native folders from app config.

## Verified Android development APK

[SmartBuddy-development-arm64.apk](dist/builds/SmartBuddy-development-arm64.apk) is built (about 92 MiB) and its signature, ZIP alignment, network configuration and permissions have been checked. Install it on an ARM64 Android phone and start Metro with Node 22 using npm run start:device. See [complete run/signing instructions](docs/NATIVE_RUN_GUIDE.md). Real-device/live-API testing and the signed iOS build remain pending.

## Task management

The Flutter task module now includes creation/editing, assignment, category/subcategory creation, repeat/reminder fields, comments with optional dictation/location, complete/reopen, starred/urgent/filter views and calendar/history. See [task management verification](docs/TASK_MANAGEMENT.md). Task dictation requires the new development build; Expo Go and the previous APK cannot provide that native module. Other Flutter modules remain partial.

## IPD and common assistant

The IPD workspace includes search-only patient results, registration/admission/transfer, nursing templates/Auto Care, consultants, prescriptions/investigations, OT, documents, MRD and medicine returns. Billing and discharge are excluded by explicit request. [Implemented flows, API mapping and remaining limits](docs/IPD_WORKFLOWS.md).

Tap **Open IPD assistant** on a patient to speak/type commands, inspect a proposal and **Apply assistant values**. Save remains a separate confirmed action. IPD fields have no individual mic icons. Example: "Open intake fluid five hundred ml urine three hundred ml". [Voice guide](docs/CLINICAL_VOICE.md).

Install the rebuilt development APK for document/file/print/share modules; the old task APK is insufficient. Run **npm run start:device** from this folder. Expo Go cannot supply speech recognition. Physical Android/iPhone acceptance, live hospital API verification and a signed iOS build remain pending.

Current assistant simplification, Expo Go guard and IPD recheck: [assistant fixes](docs/ASSISTANT_FIXES.md).
#   S m a r t B u d d y A p p  
 