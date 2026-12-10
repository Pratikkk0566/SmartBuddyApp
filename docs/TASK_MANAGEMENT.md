# Task management parity with Flutter

Date: 2026-10-21. Source: E:\STAFF MATE APP\27072026\staff-app-2025. Expo target: E:\STAFF MATE 72026\SmartBuddyApp.

## Source analysis

The active implementation is lib/pages/mytasks.dart and lib/services/my_tasks_service.dart. The task page includes today/upcoming/completed lists, assigned tasks, local starred IDs, urgent tasks, category/subcategory filters, search, a calendar with date-specific history, task creation/editing, user assignment, priority, recurrence, reminder/end dates, completion/reopening, comments, dictation and optional comment location. Assignment submits the selected username. The description JSON field is spelled discription in the active Dart write service.

The source exposes no task delete endpoint/UI. Deletion has not been invented. Events/event tasks use a different screen/service and remain outside this migration. The Flutter _scheduleNotification implementation only prints a debug message; it does not schedule an OS notification. Reminder date persistence is migrated, but OS reminder delivery is not claimed.

## API mapping

All calls use the existing SmartCare base URL and verified-session SmartCare authorization, clinic/user/branch/zone headers. Existing HTTP configuration is retained.

| Feature                  | Method | Path                                                 | Contract                                                                                                                    |
| ------------------------ | ------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Status lists             | GET    | /master/task/master/fetch/TODAY, UPCOMING, COMPLETED | Nested Dart list/content/data envelopes supported                                                                           |
| Assigned to me           | GET    | /master/task/master/myTasks                          | Deduplicated with other lists using the real task ID                                                                        |
| Categories               | GET    | /master/category/master/getAll                       | Active/inactive categories and nested subcategories                                                                         |
| Subcategories            | GET    | /master/subcategory/master/getAll                    | categoryId, category_id and masterCategoryId response aliases                                                               |
| Assignees                | GET    | /smartcaremain/clinic/userlist                       | Supports data[0].userlist; assignment submits username                                                                      |
| Create category          | POST   | /master/category/master/save                         | name, description, code, isActive                                                                                           |
| Create subcategory       | POST   | /master/subcategory/master/save                      | subCategoryName, categoryId, masterCategoryId, category_id                                                                  |
| Create task              | POST   | /master/task/master/save                             | roleGroupName, taskCategoryId, optional taskSubCategoryId, taskName, discription, status, priority, dates/repeat/assignment |
| Edit / complete / reopen | PUT    | /master/task/master/update                           | Real task id; completion preserves description, assignment, category and recurrence metadata                                |
| Add comment              | PUT    | /master/task/master/update                           | Current task fields plus comment, optional locationName, latitude/longitude                                                 |
| Task/date history        | GET    | /master/task/master/history/{taskId}/{dd-MM-yyyy}    | Calendar history requests use at most four concurrent requests                                                              |

## Behavior and safeguards

- Protected create/edit/detail routes, refreshed list after save and refreshed detail after editing. A response arriving after leaving a form cannot navigate another screen.
- Search, category/subcategory filter sheet, assigned/starred/urgent/calendar views, summary counts, pull-to-refresh and retry. Partial list/lookup permission failures are visible.
- Missing task IDs cannot be substituted with category IDs. Invalid IDs and malformed list responses fail visibly.
- High/medium/low priority. Never/daily/weekly/monthly/quarterly/half-yearly/yearly/custom-day recurrence with matching Dart intervals/units.
- Calendar and time entry use local wall-clock timestamps without adding UTC offsets. Impossible dates, malformed times, invalid custom intervals and inconsistent reminder/end dates are blocked before writes.
- Editing can remove an optional reminder, assignee, subcategory or recurrence by explicitly sending null/NEVER. Real backend acceptance of these clearing semantics remains part of the live-account check.
- Recurring comments are available only on an active scheduled date and before the recurrence ends; completed tasks must be reopened first. This also applies the schedule check to custom/quarterly/half-yearly repeats that Flutter did not fully check.
- Stars persist in native secure storage, keyed separately by clinic/branch/user; web follows the app's existing memory-only storage policy. Only IDs are stored (maximum 200), not task descriptions.
- Duplicate writes for the same task are rejected, unknown/failed save acknowledgements do not claim success, and late responses cannot cross a session/account boundary. Create responses with status 201 are accepted.
- Dictation is user initiated, defaults to en-IN, supports interim text, uses the operating system's configured recognition provider (which may use its network service) and never persists an audio recording. Recognition stops when leaving the route or backgrounding. Permission denial/unavailable services leave typed entry available.
- Current location is optional and requested only after pressing Use current location. A location name can also be typed manually. There is no background tracking.

## Validation

- 76 regression tests passed, covering the existing authentication/clinical suite plus task API contracts, nested responses, date validation, all recurrence mappings, clear/update payloads, comment eligibility, duplicate mutation prevention, partial failures, stale-account responses, provisional sessions and favorites isolation. See [regression log](tasks-regression.log).
- TypeScript and Expo lint checks passed.
- Android/iOS/web production JavaScript exports passed. See [export log](tasks-export.log).
- Mocked browser checks exercised create/edit, rejected save with retained draft, category/subcategory creation, username assignment, star/search/filters/assigned views, complete/reopen, history/calendar, synthetic speech results and synthetic location attachment. See [browser evidence](browser-smoke.json).
- Native configuration verification passed for Android/iOS development/release permissions and existing scoped HTTP settings. See [native configuration](native-verification.json).

Previews: [task list](tasks-preview.png), [create](task-create-preview.png), [details/comments](task-detail-preview.png), [calendar](task-calendar-preview.png).

## Build and acceptance

- Updated Android ARM64 development APK built successfully (95,981,644 bytes). Signature v2, 16 KB ZIP alignment, packaged speech/location classes, microphone/foreground location permissions, and scoped HTTP defaults verified. [historical task APK](../dist/builds/SmartBuddy-development-tasks-arm64.apk), [verification](tasks-apk-verification.json), [build log](tasks-android-build.log).

Native modules added: expo-location ~58.0.18 and expo-speech-recognition ^58.0.0. The older development APK must be replaced to enable these two controls. The source configuration uses only foreground location and user-initiated microphone/speech access. See [native run guide](NATIVE_RUN_GUIDE.md). Primary module references: [Expo SDK 58 location](https://docs.expo.dev/versions/v58.0.0/sdk/location/) and [speech-recognition maintainer documentation](https://github.com/jamsch/expo-speech-recognition).

No live task, category or comment was created during validation. Real tenant permissions, backend clearing semantics, recurrence/history behavior, Android/iPhone speech/location behavior and denied-permission/background/resume scenarios still require a dedicated test account and physical devices. Signed iOS compilation is pending; JavaScript export/config checks do not establish device acceptance.

The current expanded IPD development APK adds document/print/share modules. Install the [latest build](../dist/builds/SmartBuddy-development-arm64.apk); see [current inspection](ipd-apk-verification.json).
