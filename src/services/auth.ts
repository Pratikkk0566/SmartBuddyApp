import {
  contactVerification,
  normalizeContact,
  type ContactChannel,
} from "./contact-verification";
import { confirmedMutation } from "../core/mutations";
import { endpoints, hosts } from "../config/api";
import {
  ApiError,
  assertSessionGeneration,
  getSession,
  getSessionGeneration,
  rawRequest,
  setSession,
  updateSession,
} from "../core/client";
import {
  normalizeSession,
  record,
  Session,
  text,
  unwrap,
} from "../core/contracts";
import { encryptCredential } from "../core/crypto";
import { resolveStaffEmployeeIdentity } from "./data";

// Temporary product switch: keep the Email/Mobile OTP implementation in the
// project, but skip this step while the current login flow is being tested.
// Set this to true to restore the normal OTP challenge screen.
export const LOGIN_OTP_REQUIRED = false;

/** Mark the already authenticated password session as verified for the
 * temporary direct-home flow. This does not remove the OTP implementation. */
export async function completeLoginWithoutOtp() {
  const session = getSession();
  if (!session) throw new Error("Sign-in session was lost. Please try again.");
  await updateSession(
    { ...session, verified: true },
    getSessionGeneration(),
  );
}

export async function login(userName: string, password: string) {
  const clearing = setSession(null);
  const generation = getSessionGeneration();
  await clearing;
  assertSessionGeneration(generation);
  const body = {
    userName: encryptCredential(userName.trim()),
    password: encryptCredential(password),
    forceLogin: false,
    remoteAddr: hosts.remoteAddr,
  };
  let result: unknown;
  try {
    result = await rawRequest(endpoints.login, "POST", body, null);
  } catch (error) {
    assertSessionGeneration(generation);
    if (
      !(error instanceof ApiError) ||
      error.status !== 409 ||
      !/active session|already logged|session.*active/i.test(error.message)
    )
      throw error;
    result = await rawRequest(
      endpoints.login,
      "POST",
      { ...body, forceLogin: true },
      null,
    );
  }
  assertSessionGeneration(generation);
  const session = normalizeSession(unwrap(result));
  if (!session.token || !session.userId || !session.clinicId)
    throw new Error("Incomplete login response. Please contact support.");
  if (session.subscriptionDays <= 0)
    throw new Error("Your subscription has expired. Please contact support.");
  await updateSession(session, generation);
  return session;
}
export type LoginOtpChallenge = Readonly<{
  channel: ContactChannel;
  contact: string;
}>;
let activeChallenge: { value: LoginOtpChallenge; generation: number } | null =
  null;
const pendingOtp = new Set<number>();
async function otpOperation<T>(generation: number, execute: () => Promise<T>) {
  if (pendingOtp.has(generation))
    throw new Error("An OTP request is already in progress.");
  pendingOtp.add(generation);
  try {
    return await execute();
  } finally {
    pendingOtp.delete(generation);
  }
}
export function invalidateOtpChallenge(challenge: LoginOtpChallenge | null) {
  if (challenge && activeChallenge?.value === challenge) activeChallenge = null;
}
export async function sendOtp(
  channel: ContactChannel,
  contact: string,
): Promise<LoginOtpChallenge> {
  const generation = getSessionGeneration();
  const session = getSession();
  if (!session || session.verified) throw new Error("Please sign in first.");
  const normalized = normalizeContact(channel, contact);
  return otpOperation(generation, async () => {
    await contactVerification(channel, "send", normalized, "", "login");
    assertSessionGeneration(generation);
    const challenge = Object.freeze({ channel, contact: normalized });
    activeChallenge = { value: challenge, generation };
    return challenge;
  });
}
export async function verifyOtp(otp: string, challenge: LoginOtpChallenge) {
  if (!/^\d{6}$/.test(otp)) throw new Error("Enter the 6-digit OTP.");
  const generation = getSessionGeneration();
  const session = getSession();
  if (!session || session.verified) throw new Error("Please sign in again.");
  const assertChallenge = () => {
    if (
      !challenge ||
      activeChallenge?.value !== challenge ||
      activeChallenge.generation !== generation
    )
      throw new Error(
        "Send a new OTP for the selected email or mobile number.",
      );
  };
  assertChallenge();
  return otpOperation(generation, async () => {
    await contactVerification(
      challenge.channel,
      "verify",
      challenge.contact,
      otp,
      "login",
    );
    assertSessionGeneration(generation);
    assertChallenge();
    activeChallenge = null;
    const verified: Session = { ...getSession()!, verified: true };
    await updateSession(verified, generation);
    // Identity resolution must not block a verified login; HR screens retry it if needed.
    void resolveStaffEmployeeIdentity().catch(() => {});
  });
}
export async function resetPassword(
  step: "sendEmailOTP" | "verifyOTP" | "updatePassword",
  body: unknown,
) {
  const user = text(record(body), "userId");
  return confirmedMutation("password:" + step + ":" + user, () =>
    rawRequest(endpoints.password + "/" + step, "POST", body, null),
  );
}
