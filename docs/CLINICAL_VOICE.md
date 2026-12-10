# Vitals, intake/output and common IPD assistant

Updated: 2026-10-22. This document supersedes the earlier per-field/guided microphone UI.

Vitals and Intake / output use the SmartCare reference project's real masters, save and history APIs. The Flutter intake Save was a placeholder; Expo now uses the source-backed persistence contract.

## Sources and contracts

Read-only sources: Flutter lib/pages/vitals_page.dart and lib/api/ipd_service.dart; SmartCare src/components/ipd/PatientTreatmentRecordsNew.js, VitalStatistics.js and src/Services/APIENDPOINTS.js.

| Operation             | Contract                                                                  |
| --------------------- | ------------------------------------------------------------------------- |
| Vital masters         | GET /ipd/common/get/vitals                                                |
| Intake/output masters | GET /ipd/common/get/vitals/2                                              |
| Save either           | POST /ipd/common/save/timewise/vitals, array of measurement rows          |
| History               | POST /ipd/patient/get/treatmentGivenSheet; recordType 8 vitals / 9 intake |

Rows contain patientId, addmissionId, date, time, finding, vitalMasterId, userId, branchId and clinicId. Collection dates use YYYY-MM-DD and times HH:mm. Labels/units/master IDs come from the server; custom configured measurements are rendered. No intake IDs or clinical ranges are invented.

History reads patientVitalsDTO or patientIntakeOutput and preserves patientVitalsHeader/findings order and units. Mismatched columns and cross-patient/admission records produce errors. No patient-wide OPD-vitals fallback is used.

## Voice entry

1. Open the admitted patient, then **Open IPD assistant**.
2. Choose English (India) or Hindi. Speak or type a command; select a form/field target for ambiguous or narrative input.
3. Inspect the proposal, tap **Apply assistant values**, then edit the form if necessary.
4. Tap Save and review/confirm the clinical action. Check admission-specific history.

Example: "Open vitals temperature ninety eight point six BP one twenty over eighty pulse seventy two oxygen ninety eight percent."

Intake example: "Open intake fluid five hundred ml feed two hundred ml urine three hundred ml."

Date/time example: "Collection date 22 October 2026 collection time nine oh five am."

The same assistant serves notes, nursing, consultants, orders, discharge and other registered IPD forms. Input fields have no separate microphone icons. Task dictation retains its existing task controls and shares the single speech owner.

Only final results create candidates. Ambiguous numbers, incompatible units and repeated/conflicting readings are withheld. Numeric zero is preserved. Supported English/common Hindi number phrases and Devanagari digits are parsed deterministically; arbitrary conversation and clinical interpretation are not supported. No automatic clinical submission occurs.

Capture is cancelled on route/tab/account changes or app backgrounding. Typed entry remains available after permission denial. The OS recognition provider may require networking; the app does not store audio recordings.

## Evidence and native requirements

Current IPD coverage, test results, source mapping and limits are in [IPD_WORKFLOWS.md](IPD_WORKFLOWS.md). The combined suite has 189 tests. [Check results](assistant-check-results.json), [browser results](browser-smoke.json), [regression log](assistant-regression.log).

Install the latest [Android development APK](../dist/builds/SmartBuddy-development-arm64.apk), then run **npm run start:device** from E:\STAFF MATE 72026\SmartBuddyApp. The expanded IPD workspace adds native document/file/print/share modules, so the earlier task APK is insufficient. Expo Go cannot supply the speech module. iPhone requires a new signed development client; signed iOS compilation and physical-device tests remain pending. [Run guide](NATIVE_RUN_GUIDE.md).

All automated backend/speech responses were synthetic. No real patient mutation, microphone recording or authenticated live acceptance was performed. The separate 24-hour EMR chart and diagnostic interpretation remain outside these forms.

Current assistant simplification, Expo Go guard and IPD recheck: [assistant fixes](ASSISTANT_FIXES.md).
