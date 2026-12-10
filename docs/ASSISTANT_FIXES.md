# Assistant fixes and IPD recheck

Current IPD scope supersedes older entries below: billing/discharge are excluded by request; registration, nursing templates and Auto Care are implemented. [Current scope and verification](IPD_PARITY.md).

Updated: 2026-10-22.

## Reported problem

The supplied phone screenshot shows Expo Go and "Cannot find native module ExpoSpeechRecognition". The speech package needs its native module in the installed app. Catching a failed dynamic import was insufficient because React Native/Metro could still report the module-initialization error.

The new runtime checks Expo Go and optional native-module availability **before** importing expo-speech-recognition. Expo Go and older development clients get a typed-command fallback and a clear message. They never evaluate the missing speech package. Normal npm start explicitly selects the development client.

For voice, install [SmartBuddy-development-arm64.apk](../dist/builds/SmartBuddy-development-arm64.apk) and open **SmartBuddy**, then run npm run start:device from E:\STAFF MATE 72026\SmartBuddyApp. Do not open this voice flow in Expo Go. The existing inspected APK already contains the native speech module; this fix changes JavaScript only. A new native build was not required or claimed. iPhone requires the matching signed development client.

Official references: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/expo/), [development builds and custom native modules](https://docs.expo.dev/develop/development-builds/introduction/).

## Simpler interaction

- The default assistant shows patient/form context, English/Hindi buttons, Speak and a text box. Form/field selectors are optional under Choose a specific field.
- Common Hindi/Hinglish requests infer vitals/intake and can open sections. Examples: "patient ka BP 120/80 aur pulse 72 bhar do", "fluid 500 ml aur urine 300 ml bhar do", "nursing care kholo".
- The assistant selects the best matching currently visible form, including a nursing assessment plan instead of a care request.
- Free text can go directly into a form with one narrative field. Multi-field ambiguity asks the user which field; mixed vitals/intake requests ask which section to handle first.
- Proposed values remain a review step. Apply fills the form and returns to it automatically. A save command requires one explicit save confirmation and never writes on recognition alone.
- Permission denial, missing recognition service, unsupported browser, session changes and a slow/unavailable form leave typed entry available. New speech clears the previous command; cancelling invalidates delayed results.
- Explicit patient-switch commands do not redirect clinical writes. The user must select another patient from the IPD list.

This is a deterministic command assistant with broader conversational matching, not an unrestricted LLM or a guarantee that every sentence will be understood. Unsupported/unclear requests ask for clarification. No external AI provider/key was added and no clinical judgment, medication choice or automatic final discharge is generated.

## Additional IPD fixes

- Admission rate category is selected by **name** from the same ward master used by the reference IpdAdmissionForm.js, replacing manual ID entry. The service validates the category against refreshed master data.
- Medicine returns require one exact current sale/product match. Ambiguous batches are rejected instead of silently picking the first product. Both legacy and modern inventory request contracts have regression coverage.
- Failed/unavailable vital masters disable assistant editing/submission. Manual clinical confirmation includes the selected patient/admission.

## Verification

- 189/189 regression tests: [log](assistant-regression.log), including 23 assistant/runtime and 56 IPD cases plus prior clinical/auth/task coverage.
- TypeScript, Expo lint, native Android/iOS config and Android/iOS/web JavaScript exports: [results](assistant-check-results.json).
- Expanded synthetic browser acceptance: [results](browser-smoke.json), [log](assistant-browser.log). Includes conversational auto-targeting, clarification, apply-and-return, confirmed assistant save, typed recovery, nursing/consultants/allergies/orders/charges/packages, transfer/assessment/admission edits, OT/documents/MRD/returns, discharge preservation/clearance and registered-patient admission.
- [Current APK inspection](ipd-apk-verification.json) remains valid for its native modules.
- [Assistant preview](assistant-conversation-preview.png).

No Android device was attached to adb during this recheck. The user's screenshot identifies the installed-runtime issue, but actual recording/OS speech services and physical Android/iPhone behavior were not tested here. Live authenticated hospital API reads/writes, actual OTP delivery and signed iOS compilation remain pending. Automated API/speech/file data was synthetic.

See [full IPD coverage and remaining gaps](IPD_WORKFLOWS.md). Full billing/payment/refund, readmission, all specialty discharge editors and other listed migrations are not represented as complete.
