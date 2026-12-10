# Email/mobile login OTP parity

The active Flutter login calls OTPVerificationDialog from lib/pages/login_page.dart. That dialog calls EmailVerificationService and MobileVerificationService. The older OTPService.sendOTP method with sendTo=both is not called by this login dialog; otp_email_page.dart is commented-out legacy code.

Source files inspected in the original project:

- lib/pages/login_page.dart: password login opens the verification dialog and completes login only after its success callback.
- lib/widgets/otp_verification_dialog.dart: Email (initial tab) / Mobile selection, contact entry, six-digit OTP, automatic verification on completion, cancellation, and 300-second resend timer.
- lib/services/email_verfication_service.dart: the active email send/verify contracts.
- lib/services/mobile_verification_service.dart: the active mobile contracts and optional +91 normalization.
- lib/APIs/api_endpoints.dart: shared server paths. The email service uses verifyEmailBase + /verifyOTP; the separate userVerifyEmailOtp constant is not the path used by the active dialog.

## Request mapping

All requests use POST and the existing configured SmartCare base URL.

| Selection | Action      | Path                                     | JSON fields             |
| --------- | ----------- | ---------------------------------------- | ----------------------- |
| Email     | Send/resend | /master/ipd/notes/sendEmailOTP           | emailId, userId         |
| Email     | Verify      | /master/ipd/notes/sendEmailOTP/verifyOTP | email, userOtp, userId  |
| Mobile    | Send/resend | /master/ipd/notes/sendMobOTP             | mobile, userId          |
| Mobile    | Verify      | /master/ipd/notes/verifyMobOTP           | mobile, userOtp, userId |

The provisional login's user/clinic/branch/zone context is retained. A 403 fallback removes only Authorization, matching the existing Dart fallback without losing tenant identity.

## Resulting behavior

1. Password login opens the Email/Mobile selector. Opening the page does not send any OTP.
2. The user enters a valid email or Indian mobile number and sends to that selected contact only. Country code +91 and formatting are normalized for mobile requests.
3. The selected destination is shown with a six-digit input. Completing six digits verifies automatically; Verify & continue is also available.
4. Resend waits 300 seconds, sends to the same destination, and clears the old entered code after successful send. The timer uses a deadline so backgrounding does not extend the wait.
5. Switching channels or changing the contact clears the challenge, OTP and cooldown. The per-channel contact text is retained for editing. Cancel clears provisional sign-in.
6. Protected routes and token persistence remain gated until the selected endpoint confirms verification. Failed/unknown responses, stale challenges, duplicate requests, cancelled forms and late responses from another login cannot unlock a session.

No passwords, OTPs or provisional contact verification state are persisted. Profile contact verification shares the corrected endpoint mapping and keeps its authenticated-session requirement.

## Validation

- 54 contract/session/encryption/API tests passed, including selected-channel payloads, email verify path, HTTP/body acknowledgements, rejected OTPs, provisional-session gating, channel replacement, cancellation races, account changes, duplicate requests and resend failure recovery.
- TypeScript and Expo lint passed.
- Android, iOS and web production JavaScript exports passed; see [export log](otp-export.log). Native device execution and signed iOS compilation were not part of this check.
- Mocked browser checks passed for both Email and Mobile login, no automatic send, invalid contact and wrong-code rejection, switching channels, 300-second cooldown, resend clearing the previous code, protected routes and logout. Existing clinical, HR, password-reset and responsive-layout checks also passed. See [browser evidence](browser-smoke.json) and [browser log](otp-browser.log).
- The Email/Mobile selector exposes its selected and disabled states on native platforms and web.
- No real OTP was sent and no live authentication/backend writes were performed during these checks. Actual email/SMS delivery and account-specific server permissions still need a real test account.

Previews: [selection](otp-selection-preview.png), [email code](otp-email-preview.png), [mobile code](otp-mobile-preview.png).

These changes use existing JavaScript/native dependencies. The existing development APK loads the updated OTP flow from Metro; no native rebuild is required for this change. Standalone preview/release binaries must be rebuilt to include the updated JavaScript.
