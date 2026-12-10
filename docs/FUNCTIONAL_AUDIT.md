# SmartBuddy Expo functionality audit

> Historical baseline before fixes. A01-A09 now have implemented fixes and regression coverage. Read [the current fix report](FIX_REPORT.md) for present status. Missing feature migrations and live/device acceptance are still pending.

Audit date: 2026-10-19.
Project: `E:\STAFF MATE 72026\SmartBuddyApp`.
Compared with: `E:\STAFF MATE APP\27072026\staff-app-2025`.

**Verdict: the migration is incomplete and should not yet replace the Flutter app in production.** The refreshed UI and existing happy paths pass their checks. Additional isolated probes reproduced account/session and integration defects that the existing tests do not cover.

This audit added reports and a reproduction script. Application source was not fixed in this audit.

## Evidence and limits

| Check                                    | Result                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| TypeScript                               | Passed                                                                                               |
| Expo lint                                | Passed, including the audit reproduction script                                                      |
| Existing encryption/header/session tests | 10/10 passed                                                                                         |
| Expo Doctor                              | 20/20 passed                                                                                         |
| Browser checks                           | Passed: login at 360/430/1280px, reduced motion, mocked login/OTP/logout, patient/HR/task navigation |
| Additional probes                        | Nine problematic behaviors reproduced with isolated mocked fetch/storage                             |
| Dependencies                             | 26 npm advisories: 19 high, 7 moderate                                                               |
| Real sign-in / OTP delivery              | Not tested                                                                                           |
| Live clinical/HR writes                  | Not tested; no backend mutations performed                                                           |
| Android/iOS installed app                | Not tested; adb reports no connected device/emulator                                                 |
| APK / iOS build                          | Not produced in this audit; JavaScript exports from the UI work do not prove native behavior         |

The existing 10 tests cover selected cases, including a late refresh after logout. They do not cover a late OTP result or a late unauthorized request across an account switch. Passing those tests is not evidence that every workflow is correct.

Run the new isolated probes:

```powershell
node scripts/audit-probes.cjs
```

In `docs/audit-probe-results.json`, **`reproduced: true` means a problem was demonstrated**, not that a feature passed. All fetch calls in these probes are mocked; no real account or patient data is accessed.

## Findings, in priority order

### P1 — A01: Late OTP result can replace a newer signed-in account

Reference: [src/services/auth.ts](../src/services/auth.ts#L54).

Reproduction: begin OTP verification for account A, log out/change to account B, then deliver A's successful OTP response. The active session becomes verified account A again. The server OTP response is assumed valid for A; this is an incorrect account restoration, not proof of an OTP bypass.

Cause: `verifyOtp` captures the old session before awaiting the request and commits it without checking whether the current login attempt/session changed.

Required fix: bind OTP completion to a login/session generation; reject results after cancellation, logout or account change. Add this as an expected-behavior regression test.

### P1 — A02: Old request can be retried under a different account

Reference: [src/core/client.ts](../src/core/client.ts#L175).

Reproduction: account A starts a request; account B signs in; A's delayed HTTP 401 arrives. The client refreshes B's token and replays the original A request using B's user/clinic context. The probe observed request users `account-a`, then `account-b`.

Potential impact: an operation initiated under one account can be submitted under another account. Backend authorization may reject it, but the client must not rely on that to make this behavior correct. No real cross-tenant access or write was attempted.

Required fix: capture initiating identity/session generation in `request`, check it before refreshing/retrying, and avoid clearing a newer session on an older request's failure.

### P2 — A03: Contact OTP retry loses clinic/user headers

Reference: [src/services/contact-verification.ts](../src/services/contact-verification.ts#L49).

After HTTP 403, retrying with `session = null` removes `clinicid`, `userid`, `zoneid` and `branchId` along with Authorization. The Flutter equivalent removes only Authorization and keeps tenant context.

The probe observed seven header keys on the initial request and only Content-Type/Accept on retry.

Required fix: support omitting Authorization while retaining the original request's clinic/user/branch/time-zone headers. Test both mobile and email send/verify retries.

### P2 — A04: Valid HR profile can be blocked by roster permission/failure

Reference: [src/services/data.ts](../src/services/data.ts#L54).

Reproduction: `userinformation` provides an employee ID, but the roster endpoint returns 403. Opening Employee profile fails without ever calling the employee-profile endpoint.

Cause: `resolveEmployee` unconditionally fetches the roster before using the employee ID already returned by the profile.

Required fix: prefer a validated direct employee ID; use roster resolution only when necessary, and handle multiple pages and permission errors explicitly.

### P2 — A05: Roster sends admin role for every account

Reference: [src/services/data.ts](../src/services/data.ts#L50).

The submitted roster body always contains `jobTitle: "admin"`. The original Flutter service reads the actual stored `jobtitle` / `UserJobtitle` / `jobTitle`, with admin only as its fallback.

The probe supplied nurse context and observed admin in the outgoing body. Whether this changes returned data depends on backend rules; it is not proof of server authorization bypass.

Required fix: resolve the actual authenticated user's job title and verify roster behavior for nurse, doctor, HR and administrator accounts.

### P2 — A06: Relative refresh expiry is not understood

Reference: [src/core/contracts.ts](../src/core/contracts.ts#L61).

With an expired session and a successful refresh response containing a new token and `expiresIn: 3600`, the session retains its expired timestamp. The probe observed another refresh for the following read.

The source SessionManager supports `expiresIn`; the Expo normalizer currently reads only `expirytime` / `expiryTime`.

Required fix: agree the expiry contract with the backend, handle supported absolute/relative fields, and ensure a refreshed token receives an appropriate expiry. Verify JWT expiry handling if used by the backend.

### P2 — A07: Some business-error envelopes appear successful

Reference: [src/core/contracts.ts](../src/core/contracts.ts#L125).

A synthetic HTTP-200 response with `success: "false"`, `status: "FALSE"` and a non-empty error is accepted. The password-reset service returned normally, which allows its UI to advance to the success step.

This demonstrates a parser gap; it does not establish that the live password-reset endpoint uses that exact envelope.

Required fix: validate endpoint-specific success semantics and supported error envelopes, including non-empty error fields and string booleans when the backend returns them. Clinical writes need explicit confirmation before showing success.

### P2 — A09: Temporary offline startup deletes refresh credentials

Reference: [src/core/client.ts](../src/core/client.ts#L53).

Reproduction: restore a verified session whose access token expired, while refresh fails with a simulated network error. The app clears both memory and persisted session/refresh credentials.

Required fix: distinguish a temporary connection failure from a server-confirmed invalid/revoked refresh token. Keep protected data access gated while allowing a later refresh retry, according to the agreed session policy.

### P3 — A08: Unsupported response shape becomes a false empty state

Reference: [src/core/contracts.ts](../src/core/contracts.ts#L31).

An unrecognized non-empty list envelope is silently returned as `[]`. A user can see “No records” when the actual problem is incompatible API data. The original IPD parser reports an unexpected response format.

This is a defensive parsing gap, not evidence that the current live patient endpoint returns an unsupported shape.

Required fix: use endpoint-specific schemas and distinguish a genuine empty list from malformed/unsupported response data.

## Other source/config gaps needing acceptance checks

1. **Leave balance year cycle:** Flutter resolves the current year-cycle ID and sends `yearId` when available. Expo sends only `employeeId`. Verify multi-cycle tenants and match the original contract. Reference: [data.ts](../src/services/data.ts#L108), source `lib/my_hr/data/hr_api_service.dart` around `getLeaveBalances`.
2. **HR pagination/filters:** dashboard calls currently request the first 100 rows, employee resolution requests the first 1000, and the UI does not implement pagination/date/status controls equivalent to the source APIs.
3. **Native Metro access:** the Android network config denies cleartext by default and allows only API hosts. A Metro server at a LAN address is not in that list. This is a static development-build concern needing a debug-build/device test; Expo Go/browser success does not validate this plugin. Any change should preserve scoped release behavior. [Android network configuration reference](https://developer.android.com/privacy-and-security/security-config).
4. **Development tooling:** `expo-dev-client` is not installed although the development EAS profile requests a development client. It must be installed before using that profile. `npm run doctor` also references an executable not declared as a local dependency; the verified invocation was `npx ... expo-doctor`.
5. **Device permissions:** scanner does not provide a Settings recovery path when camera permission is permanently denied. Camera, biometric enrollment/denial, app background/resume and SecureStore failures need physical-device tests.
6. **Clinical acceptance:** verify vital master labels/units, allowed input formats, selected admission, note day/date, duplicate submission behavior, backend rejection, and save/readback against a dedicated test patient. No physiological ranges were certified by this code audit.
7. **Current source session policy:** the inspected Flutter SessionManager explicitly disables inactivity logout. A 15-minute inactivity timeout should not be counted as a missing active requirement or enabled by assumption.
8. **Native environment:** adb and Java exist; only Android platform 36 was locally installed when inspected. SDK 58's documented compile SDK is 37, so local build tooling may need an additional SDK download/setup. [Expo SDK reference](https://docs.expo.dev/versions/v58.0.0/).

## Feature coverage

| Feature group                         | Expo status                                               | What remains                                                                                    |
| ------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Login/OTP                             | Implemented and mocked happy path tested; defects A01/A02 | Session-generation fixes, negative/expiry delivery scenarios and real account tests             |
| Password reset                        | UI and API steps implemented                              | Full live reset, resend, expiry and rejection tests                                             |
| Native session persistence            | Implemented                                               | A06/A09 fixes and native restart/offline/storage acceptance                                     |
| Dashboard/navigation/UI               | Implemented; browser checked                              | Physical-device and accessibility acceptance                                                    |
| IPD list/search/ward/detail           | Implemented; list/navigation mocked                       | Real data schemas, permissions, full paging and admissions workflows                            |
| Notes/vitals                          | Read and create entry forms implemented                   | Live test-patient writes/readback, clinical validation and failure handling                     |
| Prescriptions/investigations          | Generic read views                                        | Ordering, medicine/dosage/frequency, repeat prescription, consultant/nursing/OPD workflows      |
| HR                                    | Seven read views                                          | A04/A05, year-cycle/paging handling, leave/OD/swipe apply/cancel/delete and richer HR workflows |
| Tasks                                 | Today/upcoming/completed list and mark completed          | Create/edit/assign/comments/history/categories/subcategories                                    |
| Events                                | List view                                                 | Event CRUD, categories and event tasks                                                          |
| Profile/contact verification          | Display and OTP UI                                        | A03, real verification and profile editing                                                      |
| Biometrics                            | Device identity check only                                | Login/lock gate, enrollment policy and face-attendance/liveness                                 |
| Barcode                               | Decode and show scanned value                             | Real device/permission acceptance and any intended patient-lookup integration                   |
| OCR/voice/TTS                         | Not migrated                                              | Native integrations and workflows                                                               |
| Billing/charges/packages/approvals    | Not migrated                                              | Full flows and authorization tests                                                              |
| Patient creation/bed transfer/nursing | Not migrated                                              | Full flows                                                                                      |
| Documents/treatment/PDF/printing      | Not migrated                                              | Full flows                                                                                      |
| Notifications/support/AI              | Not migrated                                              | Full flows                                                                                      |
| Remaining HR modules                  | Not migrated                                              | Assets, expenses, loans, training, policies, performance, approvals and documents               |
| Localization/onboarding               | Not migrated                                              | Languages, registration and remaining onboarding                                                |

Inventory artifacts contain 72 source screen-candidate Dart files, including possible legacy/copy files, and 14 Expo route files, including parameterized routes. **These counts are not a feature-completion percentage.**

## Recommended completion order

1. Fix A01 and A02; add regression tests proving old account work cannot affect a new session.
2. Fix contact retry headers, HR employee resolution/role, refresh expiry and transient-network behavior.
3. Validate real API response schemas and error handling; resolve year cycles and pagination.
4. Test existing read/write workflows with a dedicated test account and test patient in a non-production environment.
5. Migrate the missing workflows by module, with explicit Flutter-to-Expo acceptance criteria.
6. Build and test Android/iOS on devices, including Metro/network policy and permissions.
7. Review dependency advisories and production identity, then run release acceptance.

## Audit artifacts

- [Probe observations](audit-probe-results.json)
- [Reproduction script](../scripts/audit-probes.cjs)
- [Dependency audit](audit-dependencies.json)
- [Screen inventory](audit-screen-inventory.json)
- [Browser check results](browser-smoke.json)
- [Existing migration status](../MIGRATION_STATUS.md)
