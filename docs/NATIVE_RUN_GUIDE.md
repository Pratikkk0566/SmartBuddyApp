# Run SmartBuddy on Android and iPhone

Use the actual project E:\STAFF MATE 72026\SmartBuddyApp. Install Node 22.13 or newer. The system Node 20 installation is below this project's requirement.

```powershell
cd 'E:\STAFF MATE 72026\SmartBuddyApp'
npm install
# Only if .env does not already exist:
Copy-Item .env.example .env
```

## Quick UI preview

```powershell
npm run start:go
```

Use an Expo Go release compatible with SDK 58. This previews bundled UI/modules; Expo Go does not apply this app's HTTP/plugin/Face ID configuration. Use the app's own development build to validate native behavior. [Development build reference](https://docs.expo.dev/develop/development-builds/introduction/).

## Native development builds

### Network inspector unavailable

If DevTools says **"Network inspection is unavailable"** because multiple React Native hosts are registered, request recording is disabled by the native debugger. This warning does not establish that an API request failed. Expo Go launcher compatibility is tracked in the [React Native discussion](https://github.com/react-native-community/discussions-and-proposals/discussions/954).

Use this project's own development build to avoid the Expo Go launcher:

1. Install [SmartBuddy-development-arm64.apk](../dist/builds/SmartBuddy-development-arm64.apk) on an ARM64 Android phone. If connected with USB debugging enabled, use `adb install -r dist/builds/SmartBuddy-development-arm64.apk`.
2. Stop the previous Metro terminal with Ctrl+C, close its DevTools window, and fully close Expo Go on the phone.
3. Connect the phone and computer to the same Wi-Fi and run `npm run start:network`. It uses Node 22, explicitly selects `--dev-client`, starts Metro over LAN, and clears Metro's cache. Install/open the **SmartBuddy development app** to connect; an Expo Go QR scanner is for `start:go` UI previews. If the build does not allow your current LAN IP, use USB debugging with `npm run start:local`, note its Metro port, run `adb reverse tcp:<port> tcp:<port>`, and enter `http://127.0.0.1:<port>` in the development app. For a rebuilt LAN development app, configure `SMARTBUDDY_DEV_HTTP_HOSTS` as described below.
4. Connect the SmartBuddy development app using the terminal QR or its launcher URL entry. Press `j` in that same Metro terminal to open DevTools for the connected app. Check that the debugger target is SmartBuddy rather than Expo Go.
5. Select **Expo Network**, enable recording, then repeat a screen action that makes an API call. Requests made before recording are not backfilled.

The development client and its Network tooling are already dependencies; no extra network library is needed. Clearing Metro's cache does not remove native hosts. If the warning persists in SmartBuddy's own development build, fully stop and reopen that app and reconnect DevTools. Continued warnings require checking/updating the compatible native development build, rather than changing backend URLs or bypassing the debugger's host check. See [Expo debugging tools](https://docs.expo.dev/debugging/tools/) and [SDK 58 DevClient](https://docs.expo.dev/versions/v58.0.0/sdk/dev-client/).

expo-dev-client is already installed. Sign in to your own Expo account and configure/link the EAS project when prompted:

```powershell
npx eas-cli@latest login
npx eas-cli@latest build:configure
npm run build:development:android
npm run build:development:ios
```

Android produces an installable development APK. For an iPhone EAS development build, enroll/sign in to the Apple Developer Program and register the test device with npx eas-cli@latest device:create before building. Apple provisioning/signing must match that device. [Official iPhone setup](https://docs.expo.dev/get-started/set-up-your-environment/?device=physical&mode=development-build&platform=ios).

After installing the development app:

```powershell
npm run start:device
```

Stop a pending/failed Metro command with Ctrl+C, then rerun npm run start:device. Startup scripts launch Expo through Node 22 using npx, even when the global node command is still Node 20. The mobile scripts explicitly select --tunnel ngrok and --port 0, so they avoid the signed Expo tunnel provider and select a free Metro port automatically. The ngrok helper is installed; internet/tunnel-service access is still required. The first Node 22 launch may need a runtime download.

Android debug builds include explicit localhost, 127.0.0.1 and emulator 10.0.2.2 exceptions. For a physical phone over LAN, explicitly supply the computer's LAN IP in SMARTBUDDY_DEV_HTTP_HOSTS before generating/building the development app. For an iOS LAN build, also use SMARTBUDDY_NATIVE_DEVELOPMENT=1. Put these variables in the EAS development profile/environment if building remotely; terminal variables are not automatically uploaded to cloud builds. Rebuild when the allowed host changes. Never add these development hosts to the preview/production profiles.

## Standalone preview

```powershell
npm run build:android
npm run build:ios
```

The Android preview profile requests an APK. iOS internal distribution requires Apple signing/provisioning for registered devices. Preview builds contain a bundled app and do not need Metro. These commands have been added; no cloud build or store submission was triggered by the fixes.

## Local builds

Close duplicate Metro terminals before compiling so sufficient memory is available. On this Windows machine, native CMake/Ninja failed when building inside the original long source path. Use the isolated short-path builder while keeping your source project in its existing folder:

```powershell
npm run build:android:local
```

Current machine toolchain paths (when JAVA_HOME/ANDROID_HOME are not already configured):

```powershell
$env:JAVA_HOME = 'C:\Users\User\tools\jdk-21.0.12.1+1'
$env:ANDROID_HOME = 'C:\Users\User\AppData\Local\Android\Sdk'
npx --yes node@22 scripts/build-android-local.cjs
```

It prepares a fresh E:\sb-* build workspace, generates Android with Expo, builds an ARM64 development APK with one Gradle worker, a 1 GB Gradle heap, a single C++ compile/link pool, line-table native debug information and shortened generated object paths, and copies it back to dist/builds/SmartBuddy-development-arm64.apk. It does not move/delete your source project. Native backtraces retain line numbers; native local-variable/type inspection is reduced to keep compiler memory bounded ([Clang option](https://clang.llvm.org/docs/CommandGuide/clang.html#code-generation-options)). The build workspace is retained for diagnosis. To resume a failed workspace printed by the helper, set SMARTBUDDY_BUILD_STAGE to that exact E:\sb-* directory and rerun the command; its source marker is verified before reuse. This APK targets ARM64 phones; use the EAS profiles for other architectures/distribution.

After installing the development APK/IPA, npm run android and npm run ios both start Metro through a tunnel so the installed app can scan the QR. These aliases do not compile a native binary.

For other environments with a suitable short project path:

```powershell
npx expo run:android
```

Local Android compilation needs the matching SDK/JDK/NDK/build tools. SDK 58 documents compile SDK 37; only android-36 was installed when this machine was inspected, Gradle has now installed platform 37 and build-tools 37 while compiling this project. Other machines still need the matching tooling. [SDK requirements](https://docs.expo.dev/versions/v58.0.0/).

Windows cannot compile the iOS native app locally. Use EAS from Windows, or run npx expo run:ios on a Mac with the required Xcode. The ios-simulator EAS profile produces a simulator build for a Mac, not an installable iPhone app.

## API configuration and testing

Existing HTTP API hosts remain authorized and scoped. Change EXPO_PUBLIC_* URLs in .env when HTTPS is available, then restart Metro and rebuild native configuration for changed HTTP exceptions. An HTTPS browser deployment cannot access HTTP APIs.

Development/release native settings can be checked with npm run verify:native. JavaScript bundles can be checked with npm run export:all. Neither replaces installing the signed app and testing real OTP, server data and device permissions.

Apple documents individual numeric IP exceptions on iOS 17 and newer; iOS 16 handles numeric addresses according to its older ATS defaults. The configured API IPs are included explicitly, and arbitrary loads remain disabled. Validate networking on each supported iPhone OS before release. [Apple ATS IP rules](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking).

## Verified Android artifact

The [ARM64 development APK](../dist/builds/SmartBuddy-development-arm64.apk) was rebuilt and inspected on 2026-10-22 (96,064,576 bytes), including speech/location and IPD document/file/print/share modules. Signature, ZIP alignment, camera/biometric/microphone and foreground location declarations, packaged modules and HTTP configuration passed. See [current verification metadata](ipd-apk-verification.json). No device was connected for installation testing.

Install this APK on an ARM64 Android phone. With Node 22 active, stop the old Metro terminal and run npm run start:device from the Expo project, then open the development app and connect using its QR code. If using the cached Node 22 on this machine:

```powershell
npx --yes node@22 node_modules/expo/bin/cli start --dev-client --tunnel ngrok --port 0
```

If Windows runs out of memory, close unnecessary development servers/apps before retrying. The retained stage can be resumed; the final core compiler recovery and packaging are recorded in android-core-standalone.log and android-build-final-packaging.log.

## Startup troubleshooting

If an old terminal shows a Node 20 warning or asks to use port 8082, cancel it with Ctrl+C and run npm run start:device -- --clear from this project for the first launch after switching Node versions. Later starts can use npm run start:device. The one-time cache reset avoids old Node 20 Metro cache-deserialization warnings. Port 8081 being occupied is not a build error. The new script selects an available port automatically. Bare --tunnel selects the SDK 58 Expo provider and requires an Expo login; the app selects ngrok explicitly instead. A tunnel makes the development server reachable over the internet. npm run start:local starts a localhost-only development server for local/USB testing; it does not provide a remote phone URL. For Expo Go on a physical iPhone, follow Expo?s account requirements separately ([CLI authentication](https://docs.expo.dev/more/expo-cli/#authentication)).

Startup was verified on 2026-10-19 using the exact npm mobile command with global Node 20: the spawned Expo process used Node 22.23.3, selected free port 8082 while 8081 remained occupied, and the explicit ngrok tunnel returned HTTP 200 for public HTTPS health and the Android development manifest without an Expo-login error. The temporary test tunnel was stopped. See [startup verification](startup-verification.json).

## Task dictation and location update (2026-10-21)

Task descriptions/comments now use expo-speech-recognition 58.0.0; optional comment location uses expo-location 58.0.18. Install the newly built development APK (or rebuild the iOS development client) before using these controls. Reloading JavaScript into the earlier binary does not add native modules. Expo Go is insufficient for task dictation.

Permissions are requested only after tapping the corresponding task control. Android microphone and foreground coarse/fine location permissions, plus iOS microphone/speech/When In Use descriptions, are configured. Background location is not enabled. Task text entry works when speech/location permissions are denied. No actual phone recording, location capture or physical-device test was run during migration verification. See [task evidence and remaining acceptance](TASK_MANAGEMENT.md).

## IPD and shared voice assistant update (2026-10-22)

Install the latest [Android ARM64 development APK](../dist/builds/SmartBuddy-development-arm64.apk). It contains the new document-picker, filesystem, print and sharing modules as well as speech/location. The earlier task APK cannot provide all expanded IPD native features.

Run **npm run start:device** from the Expo project and connect/reload the installed development app. This APK needs Metro. SDK 58 dependencies are aligned and Expo Doctor reports 20/20 checks. Current [APK verification](ipd-apk-verification.json) includes size, SHA-256, signature, ZIP alignment, HTTP hosts and native-module inspection.

iPhone requires a new iOS development client with the same modules and Apple signing. JavaScript export/native config checks do not replace signed native compilation or phone testing.

Open a patient, tap **Open IPD assistant**, speak/type a command, review and apply proposed values, then separately confirm Save. Individual IPD field microphones have been removed. Typed entry remains available. [Workflow coverage and acceptance limits](IPD_WORKFLOWS.md).

For a developer resuming the retained short-path Android stage after dependencies change, SMARTBUDDY_BUILD_REFRESH=1 refreshes its dependencies and runs Expo prebuild before compilation. The builder verifies that the stage belongs to this project. This is not needed to run the installed APK.

## Reported Expo Go voice error

If the debugger title says Expo Go, install the latest SmartBuddy APK and open SmartBuddy for native speech. npm start now explicitly selects the development client. Typed commands work in Expo Go; unavailable speech is guarded before the native library is imported. No JavaScript update can add this custom speech module to Expo Go. This assistant fix adds no native dependency, so the current inspected development APK can load it through Metro. [Fix details and verification](ASSISTANT_FIXES.md).
