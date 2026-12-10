# IPD care workflows

Updated: 2026-10-22. Current scope and evidence: [IPD parity report](IPD_PARITY.md).

Billing and discharge are excluded by the user's explicit instruction. No account/payment/refund/charges/packages, rate-card change, discharge summary/clearance/completion or discharged-patient/readmission screen is exposed. Assistant commands for excluded modules explain that they are unavailable.

Implemented care: search-only patient list; Add patient and duplicate/family handling; separate confirmed admission; admission history/contact editing and cancellation; bed transfer/cleaning; notes; server-master vitals/intake; nursing requests/plans/templates/schedules; Auto Care diagnosis/problems/intervention review and EMR insertion; visiting consultants; allergies/assessment; ward prescriptions/repeat/templates/administration; investigations; treatment history; OT/Panchakarma; documents; MRD; medicine returns; clinical reports.

Registration flow: IPD -> New IPD admission -> search existing patient or Add new patient -> review/confirm registration -> select returned identity -> choose ward/bed/consultant -> review/confirm admission. Failed saves retain drafts. Empty queries do not fetch/show patient lists; editing/clearing a query hides old results.

Open IPD assistant for English/Hindi speech or typed commands. Examples: "patient ka BP 120/80 aur pulse 72 bhar do", "fluid 500 ml urine 300 ml", "nursing care kholo", "Auto Care kholo". Proposals require Apply; saves require explicit confirmation. Expo Go uses typed fallback for missing native speech. A development client with the speech module is required for voice. See [assistant guide](ASSISTANT_FIXES.md).

Source masters, account permissions, admission/session scope and server acknowledgement are validated. Registration never turns a generic success flag into a fabricated patient ID. Auto Care maps source problem_id values rather than selection-row IDs. Shared admission clinical reads can use legacy discharge-named API paths without exposing discharge actions.

208 synthetic regressions, scoped typecheck/lint/bundles and mocked browser checks are described in [current verification](IPD_PARITY.md). Real hospital API/phone/iOS acceptance remains pending. Historical logs/APKs and older discharge/billing screenshots do not describe the current enabled UI. The current IPD work adds no native dependency; OPD native/dependency changes are managed separately.

Full specialty EMR/ophthalmology, declaration/hospital-print customization, the separate full 24-hour EMR input/output chart and external licensed integrations remain outside completed parity. Billing/discharge are intentionally excluded.
