import { endpoints } from "../config/api";
import {
  getSession,
  getSessionGeneration,
  assertSessionGeneration,
  rawRequest,
  ApiError,
} from "../core/client";
import { record, text } from "../core/contracts";
export type ContactChannel = "email" | "mobile";
export function normalizeMobile(mobile: string) {
  return mobile
    .trim()
    .replace(/[\s\-()]/g, "")
    .replace(/^(?:\+91|91)(?=\d{10}$)/, "");
}
export function normalizeContact(channel: ContactChannel, contact: string) {
  if (channel !== "email" && channel !== "mobile")
    throw new Error("Choose Email or Mobile.");
  const normalized =
    channel === "mobile" ? normalizeMobile(contact) : contact.trim();
  if (
    channel === "mobile"
      ? !/^[6-9]\d{9}$/.test(normalized)
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  )
    throw new Error(
      channel === "mobile"
        ? "Enter a valid 10-digit mobile number."
        : "Enter a valid email address.",
    );
  return normalized;
}
function assertAcknowledged(value: unknown, action: "send" | "verify") {
  for (const item of [value, record(value).data]) {
    const message =
      typeof item === "string" ? item : text(record(item), "message");
    if (
      /\b(?:invalid|incorrect|expired|failed|failure|error|not|unable|unsuccessful)\b/i.test(
        message,
      )
    )
      throw new Error(message);
  }
  const confirmed = (item: unknown): boolean => {
    if (item === true) return true;
    const row = record(item);
    const message = typeof item === "string" ? item : text(row, "message");
    if (
      /\b(?:invalid|incorrect|expired|failed|failure|error|not|unable|unsuccessful)\b/i.test(
        message,
      )
    )
      return false;
    return (
      row.success === true ||
      row.success === "true" ||
      [200, 201].includes(
        Number(row.status_code ?? row.statusCode ?? row.status),
      ) ||
      /^(SUCCESS|OK|VERIFIED|SENT)$/i.test(text(row, "status")) ||
      (action === "send"
        ? /\b(?:sent|success(?:ful(?:ly)?)?)\b/i
        : /\b(?:verified|validated|success(?:ful(?:ly)?)?)\b/i
      ).test(message)
    );
  };
  if (!confirmed(value) && !confirmed(record(value).data))
    throw new Error(
      "The server did not confirm OTP " +
        (action === "send"
          ? "delivery. Please try again."
          : "verification. Please check the code and try again."),
    );
}
export async function contactVerification(
  channel: ContactChannel,
  action: "send" | "verify",
  contact: string,
  otp = "",
  purpose: "profile" | "login" = "profile",
) {
  const generation = getSessionGeneration();
  const session = getSession();
  if (!session || (purpose === "profile" && !session.verified))
    throw new Error("Sign in to verify contact details.");
  if (purpose === "login" && session.verified)
    throw new Error("Sign-in is already verified.");
  const normalized = normalizeContact(channel, contact);
  if (action === "verify" && !/^\d{6}$/.test(otp))
    throw new Error("Enter the 6-digit OTP.");
  const url =
    channel === "mobile"
      ? action === "send"
        ? endpoints.mobileSend
        : endpoints.mobileVerify
      : action === "send"
        ? endpoints.emailSend
        : endpoints.emailVerify;
  const body = {
    userId: session.userId.trim(),
    ...(channel === "mobile"
      ? { mobile: normalized }
      : action === "send"
        ? { emailId: normalized }
        : { email: normalized }),
    ...(action === "verify" ? { userOtp: otp } : {}),
  };
  let result: unknown;
  try {
    result = await rawRequest(url, "POST", body, session);
    assertSessionGeneration(generation);
  } catch (error) {
    assertSessionGeneration(generation);
    // Dart retries only without Authorization; tenant and user context are retained.
    if (!(error instanceof ApiError) || error.status !== 403) throw error;
    result = await rawRequest(
      url,
      "POST",
      body,
      session,
      false,
      undefined,
      30000,
      true,
    );
    assertSessionGeneration(generation);
  }
  assertAcknowledged(result, action);
  return result;
}
