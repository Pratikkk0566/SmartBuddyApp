# SmartBuddy fixes and platform verification

Current IPD scope supersedes older entries below: billing/discharge are excluded by request; registration, nursing templates and Auto Care are implemented. [Current scope and verification](IPD_PARITY.md).

Updated: 2026-10-22. Project: E:\STAFF MATE 72026\SmartBuddyApp.

The nine reproducible code defects in the original audit have been addressed. This fixes existing migrated workflows; it does not complete the remaining Flutter feature migrations.

## Fixes

| Finding                    | Implemented behavior                                                                                                               | Verification                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| A01 late OTP               | Login attempts have generations; cancelled/superseded login and OTP responses cannot replace the current account                   | OTP and login race regression tests                                        |
| A02 late 401               | Requests, refreshes and retries stay bound to the initiating account; stale successes are also rejected                            | Account-switch, stale success, refresh-flight and persistence-window tests |
| A03 contact retry          | Only Authorization is removed on the legacy 403 fallback; clinic/user/branch/time-zone stay intact                                 | All four mobile/email send/verify cases and account-switch test            |
| A04 HR employee resolution | Uses the profile's linked employee ID before roster lookup; fallback searches pages                                                | Direct-ID and page-two lookup tests                                        |
| A05 forced admin role      | Uses the real session/profile job title, with no invented admin fallback                                                           | Nurse, doctor, HR, admin and unspecified-role tests                        |
| A06 expiry                 | Supports expiresIn/expires_in and absolute expiry fields, with validation                                                          | Refresh followed by a read performs only one refresh                       |
| A07 business errors        | Rejects string false flags, nonempty errors and supported nested failure envelopes, including HTTP-200 revocation                  | Parser/reset/revocation tests                                              |
| A08 false empty lists      | Unsupported nonempty list schemas show a response-format error                                                                     | Invalid envelope/item and valid empty-list tests                           |
| A09 offline logout         | Transient refresh failure preserves credentials; protected startup has reconnect/retry UI; confirmed revocation clears credentials | Offline restoration/reconnection and revocation tests                      |

Additional changes:

- Leave balances resolve the current year cycle, including dated records and Indian April-March FY labels. Ambiguous cycles are surfaced instead of guessed.
- HR month/date filters and previous/next paging for leaves, payroll and roster; profile objects and list responses are handled separately.
- Clinical note day is explicit. Note saves validate the selected patient, admission and admission date at service level.
- Password-reset steps require explicit acknowledgement, and the form clears passwords after success.
- Notes, vitals and task updates reject concurrent duplicate submissions and require an explicit server save confirmation. An empty/unknown confirmation asks the user to refresh before retrying.
- Vital IDs and labels come from the server master. Numeric payloads, duplicate IDs and patient/tenant/date context have mocked coverage; clinical ranges are not certified.
- Camera denial offers Settings recovery. Camera stops when the screen/app loses focus and permission is checked after returning.
- Android keyboard resize and iOS automatic keyboard insets help keep forms accessible.
- SDK-compatible expo-dev-client and expo-system-ui installed. Android native files were generated with Expo prebuild, without manual native edits.
- Android release HTTP exceptions stay limited to existing API hosts; debug adds named loopback/development hosts. iOS development and release ATS configurations are verified separately. Future HTTPS URLs remove their exceptions on rebuild.
- A local Windows builder isolates native compilation in a short path and copies the APK back; the source folder is kept in place. A validated resume stage, one Gradle worker, a 1 GB heap, line-table native debug information, an explicit shared CMake compile/link pool and application object-path hashing address Windows path and native-compiler resource failures. Generated application object paths now stay at or below 238 characters. Sufficient free system memory is still required; the final remaining Expo core objects were compiled separately without Gradle after a system-wide out-of-memory failure.
- EAS development/preview/production and iOS simulator profiles, native verification and Android/iOS build/export commands are available.
- Compatible UUID overrides remove the vulnerable older versions from Xcode/tunnel tooling. Both CommonJS consumers were checked.

## Verification

| Check                                            | Result                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript and Expo lint                         | Passed                                                                                                                                                                                                                                                                                      |
| Encryption/session/API/clinical/task regressions | 189/189 passed                                                                                                                                                                                                                                                                              |
| Expo Doctor                                      | 20/20 passed                                                                                                                                                                                                                                                                                |
| Android, iOS and web JavaScript export           | Passed; dist/verified                                                                                                                                                                                                                                                                       |
| Browser                                          | Mocked encrypted login/OTP/logout, protected routes, patient/HR/task navigation, notes/vitals/intake save/readback, reviewed common assistant voice and invalid-number rejection, HR profile/date validation, complete password-reset stages, widths 360/430/1280 and reduced motion passed |
| Native configuration                             | Android/iOS development and release settings passed introspection; generated Android main/debug XML and merged Android permission declarations verified                                                                                                                                     |
| Android APK compilation                          | Passed: ARM64 development APK (about 92 MiB); signature, 16 KB ZIP alignment, packaged HTTP hosts and permissions verified. See android-build-result.json                                                                                                                                   |
| iOS native compilation and signed IPA            | Not performed; requires Xcode or an authenticated EAS/Apple signing setup                                                                                                                                                                                                                   |
| Physical devices                                 | Not tested; adb lists no device/emulator                                                                                                                                                                                                                                                    |
| Live backend/real OTP/clinical writes            | Not tested; API calls in regression/browser checks were mocked                                                                                                                                                                                                                              |

Run checks with Node 22.13+:

```powershell
npm run typecheck
npm run lint
npm test
npm run doctor
npm run verify:native
npm run export:all
```

## Remaining dependency findings

The baseline had 26 advisories; installing the optional tunnel helper briefly made it 27. After the compatible UUID overrides, npm audit reports 19 high and zero moderate advisories. These are remaining dependency-tree findings, not 19 independently demonstrated attacks on this app.

The two underlying unpatched packages in this graph are braces and node-forge. Their published advisories list no patched version: [braces advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm), [node-forge advisory](https://github.com/advisories/GHSA-86w9-cpqp-85rv). They remain open for upstream remediation/review. Incompatible Expo/React Native downgrades suggested by force-fix were not applied. See dependencies-after-fixes.json.

## Work still required

Face attendance/liveness, OCR/TTS, unrestricted conversational AI, full invoice/payment/refund/approval processing, patient registration, all specialty discharge editors, event CRUD, remaining HR mutations, localization and notifications remain migrations. Admission/transfer, orders and IPD upload/print/share code is now implemented; live acceptance remains pending. See [the full coverage inventory](../MIGRATION_STATUS.md).

Before release, verify real tenant permissions, supported API schemas, OTP delivery and save/readback with a dedicated test account/patient; test Android and iPhone keychain, permissions, camera, biometrics, network changes and background/resume. Choose the production store identity; the current .expo identifiers intentionally allow side-by-side testing with Flutter.

See [Android/iPhone run instructions](NATIVE_RUN_GUIDE.md), [native verification](native-verification.json), [browser evidence](browser-smoke.json) and [the original audit baseline](FUNCTIONAL_AUDIT.md).

## Android artifact

[ARM64 development APK](../dist/builds/SmartBuddy-development-arm64.apk) (96,064,576 bytes), rebuilt successfully on 2026-10-22 with speech/location and document/file/print/share modules. This development APK needs Metro. [Build metadata](android-build-result.json), [Gradle log](ipd-android-build.log), [packaged module/permission/signature/alignment verification](ipd-apk-verification.json). ZIP page alignment does not establish every native ELF/device compatibility condition. Physical Android/iPhone testing and signed iOS compilation remain pending.

## Selected-channel OTP correction

The login OTP screen now uses the active Dart email/mobile dialog contracts, including the email verification URL sendEmailOTP/verifyOTP. The previous automatic both-channel request has been removed from login. [Source analysis, API mapping and behavior](OTP_MIGRATION.md). This is a JavaScript-only update; the verified development APK loads it through Metro. Live delivery/device acceptance remains pending.

## Task management completion (2026-10-21)

The active Flutter task module has been migrated: create/edit, category/subcategory creation, username assignment, all repeat options, reminder/end dates, search/filters, favorites, urgent/assigned/calendar views, dated history, comments with optional dictation/location and completion/reopening. Validation includes 76 regressions, Android/iOS/web JavaScript exports, native configuration checks and a complete mocked browser workflow with responsive task layouts. See [task parity and limits](TASK_MANAGEMENT.md). Speech/location are new native modules and require the updated development app. Live backend and physical-device acceptance remain pending.

## Expanded IPD and shared assistant (2026-10-22)

SmartCare source contracts now cover admission/transfer, nursing, consultant/allergy/assessment, prescriptions/repeats/templates, investigations, charges/discount request fields, packages, discharge summary/clearance, OT, documents, MRD and medicine returns. A single assistant replaces IPD per-field microphones. Final speech results create reviewed proposals; Apply and Save are separate.

Discharge only sends edited clinical fields on top of fresh server data, preserving untouched booleans, rich text and medication arrays. Aliased source fields and nested checkbox values remain synchronized. Transfer/consultant/allergy source time formats are normalized. Account-bound workflow writes, explicit server acknowledgement and permission checks remain enforced.

189 regressions, TypeScript/lint, all-platform JavaScript bundles, native configuration and expanded synthetic browser checks are recorded in [current results](assistant-check-results.json) and [browser report](browser-smoke.json). The Android development APK was rebuilt and inspected with all added native modules. Physical devices, live APIs and signed iOS compilation remain pending. [Full workflow coverage and explicit gaps](IPD_WORKFLOWS.md).

Current assistant simplification, Expo Go guard and IPD recheck: [assistant fixes](ASSISTANT_FIXES.md).
