# UI refresh — 2026-10-19

The existing Expo screens now share a healthcare-focused design with indigo primary surfaces, teal accents, Poppins typography, consistent spacing and rounded controls.

## Updated screens

- Responsive login: compact phone form and desktop split layout, focus states, field icons and accessible password visibility.
- Welcome and OTP: consistent branding, typography and sign-in feedback.
- Home: personal greeting, workspace hero, quick-access tiles and account links.
- Patients: search, ward chips, patient initials, bed badge, identifiers and consultant details.
- HR: grouped attendance/leave/calendar links and employment details.
- Tasks: status filters, priority badges, due dates and completion action.
- Shared forms and record details: matching cards, controls, loading/error/empty states.
- Navigation: selected tab states and native screen transitions.

## Motion

Screen entries use a short fade/slide, quick-access tiles enter with a small stagger, and buttons use a spring press response. Animations use the native driver on Android/iOS and the web driver in the browser. System Reduce Motion disables decorative movement and native navigation animations.

No new native dependency was added for the redesign.

## Verification

- TypeScript and Expo lint passed.
- Existing 10 authentication/session/encryption tests passed.
- Web and Android production JavaScript exports passed.
- Login layout checked at 360px, 430px and 1280px viewport widths.
- Reduced-motion browser preference checked.
- Mocked encrypted login, OTP, dashboard, patient list, HR, tasks and logout checked.

Browser screenshots use synthetic test responses. Real account, native device and backend acceptance testing remain pending.

## Preview files

- [Phone login](login-preview.png)
- [Small phone login](login-small-preview.png)
- [Desktop login](login-desktop-preview.png)
- [Home](home-preview.png)
- [Patients](patients-preview.png)
- [HR](hr-preview.png)
- [Tasks](tasks-preview.png)

Feature coverage is recorded in [MIGRATION_STATUS.md](../MIGRATION_STATUS.md). Face attendance, OCR, billing/approvals and other listed workflows still need migration.
