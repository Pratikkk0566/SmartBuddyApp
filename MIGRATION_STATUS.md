# Migration status

Updated: 2026-10-22.
Flutter source: E:\STAFF MATE APP\27072026\staff-app-2025.
Expo destination: E:\STAFF MATE 72026\SmartBuddyApp.
IPD reference: E:\SMARTCARE_UI_16102026\smartcare2-ui (read only).

The application is a substantial partial migration. Implemented API contracts and automated checks do not establish full Flutter/SmartCare parity or real-device acceptance.

## Implemented

| Area                 | Included                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Login/OTP/reset      | Encrypted login, Email/Mobile channel selection, 6-digit OTP, 300-second resend, mandatory verification, password reset                          |
| Sessions             | Native secure storage, browser memory-only session, refresh/logout/restoration, account-switch and stale-response guards                         |
| Workspace            | Home, IPD, HR, Tasks, profile, events and scanner navigation                                                                                     |
| IPD board/admission  | Search-only results, registration/duplicate-family handling, admission, availability checks, editing/cancellation and bed transfer               |
| Clinical             | Notes create/edit/archive, server-backed vitals/intake and admission/date history, allergies, assessment                                         |
| Nursing/consultants  | Care requests/plans/templates, Auto Care, administration schedules, consultant request/edit/visited/cancel                                       |
| Orders               | Prescriptions/repeat/templates, dosage and pharmacy selection, investigations/parameters                                                         |
| Extended IPD         | OT/Panchakarma booking, document uploads, MRD filing, report print/PDF/share adapters                                                            |
| Common IPD assistant | One launcher, English/Hindi speech or typed commands, navigation/targeted fields, review/apply then confirmed save; no per-field IPD microphones |
| Tasks                | Create/edit, assignment/categories, recurrence/reminders, comments/location/dictation, complete/reopen, filters/starred/urgent/calendar/history  |
| HR                   | Linked employee resolution, profile/attendance/roster/leaves/balances/holidays/payroll reads and date/paging controls                            |
| Device/API           | Camera/device identity, foreground task location, existing host-scoped HTTP compatibility                                                        |

Detailed IPD coverage, endpoint/source mapping and explicit remaining gaps: [IPD workflow report](docs/IPD_WORKFLOWS.md). [Clinical voice guide](docs/CLINICAL_VOICE.md), [task report](docs/TASK_MANAGEMENT.md), [OTP source mapping](docs/OTP_MIGRATION.md).

## Verification

Latest IPD care update: 208 regressions, search-only lists, new registration, nursing templates and Auto Care. Billing and discharge were removed by explicit user request. [Current scope/evidence](docs/IPD_PARITY.md). Concurrent OPD is excluded from isolated validation; this does not claim a passing shared full-app build. Older assistant/APK records below are historical.

- 189/189 regressions: [log](docs/assistant-regression.log).
- TypeScript, Expo lint, Android/iOS/web JavaScript export, native configuration: [results](docs/assistant-check-results.json).
- Expo Doctor 20/20: [log](docs/ipd-expo-doctor.log).
- Mocked browser workflows and responsive layouts: [results](docs/browser-smoke.json), [log](docs/assistant-browser.log).
- Rebuilt Android ARM64 development APK: [artifact](dist/builds/SmartBuddy-development-arm64.apk), [signature/alignment/modules/HTTP inspection](docs/ipd-apk-verification.json).
- Real backend/OTP, microphone capture, physical phones and signed iOS compilation: pending.

Install the latest development APK and start **npm run start:device** from the Expo folder. A new iOS development client requires Apple signing. [Run/signing instructions](docs/NATIVE_RUN_GUIDE.md).

## Remaining migration

- Extended onboarding/identity-photo/external registration integrations, localization and translations.
- Bed-master management. Billing and discharge are excluded by request, not pending implementation.
- Hospital declaration/print customization, full specialty EMR/ophthalmology, separate 24-hour EMR Input_output chart, ABDM and licensed MIMS/AI integration.
- Face enrollment/liveness/attendance, biometric unlock/settings and OCR/TTS.
- Event creation/edit/deletion and categories.
- HR mutations/approvals, OD/swipe/shift requests, assets/documents/expenses/loans/policies/training/performance and notifications.
- Complete visual/accessibility parity, production identity/signing and store release.

Admission supports existing or newly registered patients; registration and admission are separate confirmed saves. Backend admission metadata follows the selected ward; billing/rate/discharge controls are not shown. Some read views are generic record cards. Stub/demo actions in the reference were not treated as persisted features.

## Acceptance and dependencies

Use a dedicated test tenant/patient to verify permissions, response schemas and admission-to-discharge save/readback, document/return flows and Android/iPhone hardware behavior. No authenticated clinical mutations were run during this implementation.

The last recorded dependency audit has 19 high advisories, including upstream braces/node-forge findings; incompatible force-fix downgrades were not applied. See [fix report](docs/FIX_REPORT.md). Historical source inventory: docs/source-screen-inventory.json.

Existing API hosts remain HTTP as authorized. Future HTTPS configuration requires native regeneration/rebuild when host exceptions change.

Current assistant simplification, Expo Go guard and IPD recheck: [assistant fixes](docs/ASSISTANT_FIXES.md).
