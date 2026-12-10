# Current IPD care scope and source comparison

Updated: 2026-10-22. Expo: E:\STAFF MATE 72026\SmartBuddyApp.
Reference (read only): E:\SMARTCARE_UI_16102026\smartcare2-ui.

## User-selected scope

The user explicitly requested that **billing and discharge must not be included in the app**. They are excluded from IPD screens, navigation, assistant commands and the discharged-patient deep link. This supersedes earlier migration notes/screenshots/tests describing those features.

Removed UI: Charges, Packages, View account, Advance/refund, rate-card changes, applying ward standard charges, discharge summary/clearance/completion, discharged-patient history/readmission and discharge-specific prescription choices. The new financial adapters were removed. Admission cancellation remains a distinct guarded admission action. OPD is being developed independently and was not edited in this work.

The assistant answers billing/discharge commands with an explicit unavailable message; it does not navigate to a hidden panel or write the request into a clinical note. English/Hinglish and Hindi commands are covered. Clinical dictation with an explicitly selected narrative field remains available.

## Patient search and Add patient

1. IPD admitted-patient results start empty. Type a name, UHID or mobile to query the server. Clearing or changing the text immediately hides old results. Blank searches issue no patient-search request.
2. New IPD admission also starts with an empty patient list. Search for a registered patient or choose Add new patient. Explicit available/cleaning/all-bed views can load beds before a patient search; patients remain hidden until searched.
3. Registration contains names, DOB or completed age, gender, mobile, address, country/state/city, business location and source payer metadata. Completed age displays the derived DOB for review. Optional demographic, emergency, referral and MLC details are collapsed. Source mandatory flags are respected.
4. A matching existing mobile shows existing patients. Duplicate name/DOB registration is blocked; a different family member requires shared-mobile confirmation. Save rechecks the server and preserves source primary-patient linking.
5. Review and confirm registration. Errors retain the draft. A real returned patient ID selects the patient for admission. An acknowledgement without a unique patient identity offers lookup by mobile; it never invents an ID or automatically repeats the POST.
6. Registration and admission are separate writes. Choose the available ward/bed and consultant, review and confirm admission. Current availability, existing admission and required master IDs are rechecked. Backend admission rate metadata follows the selected ward master; there is no separate billing/rate editor.

Short name/contact inputs are compact; phone/email use matching keyboards. Address and clinical narratives retain multiline inputs. The common assistant can prepare drafts; there are no per-field IPD microphones.

## SmartCare contracts and retained care workflows

| Area             | Implemented behavior                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Ward board       | Search-only patient results, ward filter, admitted/available/cleaning/all-bed views, bed cleaning action             |
| Registration     | Active AddPatient.js savePatient contract, masters, duplicate/family checks, real identity acknowledgement           |
| Admission        | Existing/new patient admission, contact/history editing, guarded cancellation, transfer and fresh bed checks         |
| Clinical care    | Notes create/edit/archive, vitals/intake timewise masters/history, allergies, assessment chronology                  |
| Nursing          | Care requests, editable plans, diagnosis -> plan -> intervention templates, schedules/completion                     |
| Auto Care        | Admission diagnosis -> selected problems -> source intervention review -> confirmed EMR insertion, source permission |
| Consultants      | Request/edit/visited/cancel and source consultant masters                                                            |
| Medicines        | Ward prescriptions, repeat/template imports, prescribed dose/duration/quantity, pharmacy, administration/stop        |
| Investigations   | Test/parameter masters and configured server request payload                                                         |
| Treatment        | Date/type-filtered clinical sections and report actions                                                              |
| OT/Panchakarma   | Procedure/room/surgeon/slot masters, conflict recheck and booking                                                    |
| Documents / MRD  | Scoped upload, file/type/size validation and admission-linked filing                                                 |
| Medicine returns | Source inventory path and fresh returnable quantities                                                                |
| Reports          | Clinical/admission record print/PDF/share; admission report includes clinical fields only                            |

Auto Care follows components/ipd/AutoCare.js: /ipd/autocare/diagnosisids/{admission}, /problemnamelist/bydiagnosisids/{diagnosis}, /details/byproblemnameid/0/{selectionIds}, /details/save. Selectable row IDs are distinct from source problem_id values; EMR insertion uses the latter. Diagnoses/problems/interventions and permission ipd_autocare_sclyte are rechecked before saving. No diagnosis/intervention is invented.

Registration follows components/common/pages/AddPatient.js active savePatient, not its demo savePatientB. API: /smartcaremain/patient/register, /patient/findbymobile/{mobile}, clinic cityStateCountryList/initiallist, source location/referral/third-party masters. Root thirdpartytypelist/thirdpartylist and company third_party_id/company_name are normalized correctly. Source spelling and configured flags are preserved.

The existing admission clinical-history read uses a shared backend endpoint under /ipd/discharge/patientdata. That internal API name does not expose discharge actions. Required backend admission/payer fields and the invoice-existence check before cancellation remain source-compatible; there is no financial module or payment action in the IPD UI.

## Source audit and limits

The AST comparison finds **117/117 configured route literals match** the reference APIENDPOINTS.js, with no mismatch/unresolved value: [comparison](ipd-source-comparison.json). This includes retained shared/historical contract helpers; it is not a count of enabled screens or proof of complete source parity. The script does not execute the reference or read its credential-bearing apiHost.js. Run with Node 22: node scripts/compare-ipd-source.cjs.

Complete specialty EMR/ophthalmology, hospital declaration/print customization, the separate full 24-hour EMR Input_output chart, extended registration identity-photo/external ABDM/LMH flows and licensed MIMS/AI services are not complete. Billing and discharge are **excluded by request**, not pending modules to re-add. Some read views use generic record cards. Do not describe this as complete A-to-Z SmartCare parity.

Existing authorized HTTP hosts remain unchanged. No real credentials, hospital patient records, clinical/financial writes, uploads or microphone recordings were used for verification.

## Current verification

- 208/208 synthetic regressions: [log](ipd-care-regression.log). Includes Auto Care source IDs/permission/session checks, removed-route/assistant behavior, registration/family/failure handling and existing clinical/auth/tasks contracts. Retained historical backend-helper tests do not mean their billing/discharge UI is enabled.
- IPD-isolated TypeScript/lint and Android/iOS/web JavaScript exports: [results](ipd-care-check-results.json), [export log](ipd-care-export.log).
- Synthetic browser: [results](ipd-care-browser.json), [log](ipd-care-browser.log). Covers empty search/no initial patient fetch, registration rejection/retry, separate admission, nursing templates, Auto Care, common assistant and absence of billing/discharge actions. The fixture rejects forbidden financial/discharge endpoints.
- Registration/clinical layouts checked at 360, 430 and 1280 pixels. [Registration preview](new-patient-registration-preview.png), [empty search](ipd-search-empty-preview.png), [Auto Care preview](ipd-autocare-preview.png).
- OPD/scanner changes were independently in progress. A recorded shared snapshot failed those checks: [snapshot](registration-check-results.json). The user requested IPD-only work. Verification uses current IPD source with baseline Home/scanner and excludes concurrent OPD: [scope](ipd-validation-stage.json), [source hashes](ipd-care-source-scope.json). This does not certify the current shared full-app build.
- Prior native config/APK results are historical. No new native dependency was added for these changes. Android/iOS JavaScript export is not native compilation or real-phone acceptance.

Authenticated test-tenant save/readback, real OTP delivery/microphone capture, physical Android/iPhone and signed iOS acceptance remain unperformed. Use dedicated test patients/accounts for those checks before production.
