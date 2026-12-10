import { endpoints, hosts } from "../config/api";
import {
  apiHeaders,
  assertSuccess,
  failureMessage,
  normalizeSession,
  record,
  text,
  Session,
  RecordData,
  ResponseFailure,
  unwrap,
} from "./contracts";
import { readSecure, writeSecure } from "./storage";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
let current: Session | null = null;
let revision = 0;
let generation = 0;
let activeRequests = 0;
let storageFlight: Promise<void> = Promise.resolve();
let userInformationStorageFlight: Promise<void> = Promise.resolve();
let userInformationRevision = 0;
let userInformationChunkSequence = 0;
let userInformation: RecordData | null = null;
let refreshFlight: { generation: number; promise: Promise<Session> } | null =
  null;
const listeners = new Set<(session: Session | null) => void>();
const userInformationListeners = new Set<
  (value: RecordData | null) => void
>();
export const getSession = () => current;
export const getUserInformation = () => userInformation;
export function subscribeUserInformation(
  listener: (value: RecordData | null) => void,
) {
  userInformationListeners.add(listener);
  return () => {
    userInformationListeners.delete(listener);
  };
}
const userInformationManifestKey = "smartbuddy_user_information_manifest";
const userInformationChunkSize = 500;
const userInformationChunkKey = (id: string, index: number) =>
  "smartbuddy_user_information_" + id + "_" + index;
function splitUserInformation(value: string) {
  const chunks: string[] = [];
  let chunk = "";
  for (const character of value) {
    if (chunk.length + character.length > userInformationChunkSize) {
      chunks.push(chunk);
      chunk = "";
    }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}
async function readUserInformationStorage(): Promise<string | null> {
  await userInformationStorageFlight;
  const manifestValue = await readSecure(userInformationManifestKey);
  if (!manifestValue) return null;
  let manifest: { id: string; chunks: number };
  try {
    manifest = JSON.parse(manifestValue);
  } catch {
    throw new Error("Saved user information is unreadable. Please sign in again.");
  }
  if (
    !manifest ||
    typeof manifest.id !== "string" ||
    !/^[a-z0-9-]+$/.test(manifest.id) ||
    !Number.isSafeInteger(manifest.chunks) ||
    manifest.chunks < 1
  )
    throw new Error("Saved user information is incomplete. Please sign in again.");
  let value = "";
  for (let index = 0; index < manifest.chunks; index++) {
    const chunk = await readSecure(userInformationChunkKey(manifest.id, index));
    if (chunk === null)
      throw new Error("Saved user information is incomplete. Please sign in again.");
    value += chunk;
  }
  return value;
}
async function writeUserInformationStorage(value: string | null) {
  const previous = await readSecure(userInformationManifestKey);
  let previousManifest: { id: string; chunks: number } | null = null;
  if (previous) {
    try {
      const parsed = JSON.parse(previous);
      if (
        parsed &&
        typeof parsed.id === "string" &&
        /^[a-z0-9-]+$/.test(parsed.id) &&
        Number.isSafeInteger(parsed.chunks) &&
        parsed.chunks > 0
      )
        previousManifest = parsed;
    } catch {
      previousManifest = null;
    }
  }
  if (value === null) {
    await writeSecure(userInformationManifestKey, null);
    if (previousManifest)
      for (let index = 0; index < previousManifest.chunks; index++)
        await writeSecure(userInformationChunkKey(previousManifest.id, index), null);
    return;
  }
  const chunks = splitUserInformation(value);
  const id =
    Date.now().toString(36) +
    "-" +
    (++userInformationChunkSequence).toString(36);
  for (let index = 0; index < chunks.length; index++)
    await writeSecure(userInformationChunkKey(id, index), chunks[index]);
  await writeSecure(
    userInformationManifestKey,
    JSON.stringify({ id, chunks: chunks.length }),
  );
  if (previousManifest)
    for (let index = 0; index < previousManifest.chunks; index++)
      await writeSecure(userInformationChunkKey(previousManifest.id, index), null);
}
function persistUserInformation(
  value: RecordData | null,
  expected: number,
): Promise<void> {
  assertSessionGeneration(expected);
  const writeRevision = ++userInformationRevision;
  const write = userInformationStorageFlight
    .catch(() => {})
    .then(() =>
      writeUserInformationStorage(
        value === null ? null : JSON.stringify(value),
      ),
    );
  userInformationStorageFlight = write;
  return write.then(() => {
    assertSessionGeneration(expected);
    if (userInformationRevision !== writeRevision)
      throw new Error("Session changed. Please retry.");
    userInformation = value;
    userInformationListeners.forEach((listener) => listener(value));
  });
}
export function setUserInformation(
  value: RecordData | null,
  expected = generation,
) {
  return persistUserInformation(value, expected);
}
/** Single global staff identity. Use this instead of screen-level storage. */
export function getEmployeeIdentity() {
  const session = record(current);
  const empId = text(session, "empId", "employeeId", "employee_id", "emp_id");
  const staffId = text(session, "staffId", "staff_id", "staffID") || empId;
  const empCode = text(session, "empCode", "employeeCode", "employee_code", "code");
  return { empId, staffId, empCode };
}
export const getSessionGeneration = () => generation;
export function assertSessionGeneration(expected: number) {
  if (generation !== expected)
    throw new Error("Session changed. Please retry from your current account.");
}
export function subscribeSession(listener: (session: Session | null) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
async function persistSession(session: Session | null, expected: number) {
  assertSessionGeneration(expected);
  const writeRevision = ++revision;
  if (session === null) {
    current = null;
    listeners.forEach((listener) => listener(null));
  }
  const write = storageFlight
    .catch(() => {})
    .then(() =>
      writeSecure(
        "smartbuddy_session",
        session?.verified ? JSON.stringify(session) : null,
      ),
    );
  storageFlight = write;
  await write;
  assertSessionGeneration(expected);
  if (revision !== writeRevision)
    throw new Error("Session changed. Please retry.");
  current = session;
  listeners.forEach((listener) => listener(session));
}
// A new login/logout invalidates work belonging to the previous attempt.
export function setSession(session: Session | null) {
  const next = ++generation;
  current = null;
  userInformation = null;
  listeners.forEach((listener) => listener(null));
  userInformationListeners.forEach((listener) => listener(null));
  return Promise.all([
    persistSession(session, next),
    persistUserInformation(null, next),
  ]).then(() => {});
}
// Refresh and metadata updates preserve the identity generation.
export function updateSession(session: Session, expected: number) {
  return persistSession(session, expected);
}
const isInvalidRefresh = (error: unknown) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403);
export async function restoreSession(): Promise<void> {
  const expected = generation;
  await storageFlight;
  assertSessionGeneration(expected);
  if (current && !current.verified) return;
  const stored = await readSecure("smartbuddy_session");
  assertSessionGeneration(expected);
  if (!stored) return;
  let candidate: Session;
  try {
    const parsed = JSON.parse(stored) as Session;
    candidate = normalizeSession(parsed, parsed);
    if (
      !candidate?.verified ||
      !candidate.token ||
      !candidate.userId ||
      !candidate.clinicId ||
      !Number.isFinite(candidate.expiry)
    )
      throw new Error("Invalid stored session");
  } catch {
    await setSession(null);
    return;
  }
  current = current ?? candidate;
  try {
    const storedInformation = await readUserInformationStorage();
    assertSessionGeneration(expected);
    if (storedInformation) {
      const parsed = JSON.parse(storedInformation);
      if (!Object.keys(record(parsed)).length)
        throw new Error("Saved user information is incomplete.");
      userInformation = record(parsed);
      userInformationListeners.forEach((listener) =>
        listener(userInformation),
      );
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      await setUserInformation(null, expected);
    } else {
      throw error;
    }
  }
  if (current.expiry <= Date.now() + 30000) {
    try {
      await refreshSession();
    } catch (error) {
      assertSessionGeneration(expected);
      if (isInvalidRefresh(error)) await setSession(null);
      else throw error; // Keep credentials for retry; the auth UI gates access.
    }
  } else listeners.forEach((listener) => listener(current));
}
export async function rawRequest(
  url: string,
  method: string,
  body?: unknown,
  session: Session | null = current,
  hr = false,
  patientId?: string,
  timeout = 30000,
  omitAuthorization = false,
  transactionId?: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = apiHeaders(session, hr, patientId);
  if (omitAuthorization) delete headers.Authorization;
  if (transactionId) headers.txnId = transactionId;
  activeRequests++;
  try {
    const response = await fetch(url, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    });
    const responseText = await response.text();
    let data: unknown;
    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new ApiError(
        "Server returned an unreadable response.",
        response.status,
      );
    }
    if (!response.ok) {
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.warn(
          `[API ERROR ${response.status}] ${method} ${url}:`,
          responseText,
        );
      }
      throw new ApiError(
        failureMessage(data, "Request failed (" + response.status + ")."),
        response.status,
      );
    }
    assertSuccess(data, response.status);
    return data;
  } catch (error) {
    if (error instanceof ResponseFailure)
      throw new ApiError(error.message, error.status);
    if (error instanceof ApiError) throw error;
    if (
      (error instanceof Error && error.name === "AbortError") ||
      (error instanceof Error && /cancel/i.test(error.message))
    )
      throw new Error("Request timed out or was interrupted. Please retry.");
    if (error instanceof TypeError)
      throw new Error(
        "Cannot connect to the server. Check your internet and server address.",
      );
    throw error;
  } finally {
    activeRequests--;
    clearTimeout(timer);
  }
}
export function refreshSession(): Promise<Session> {
  const expected = generation;
  if (refreshFlight?.generation === expected) return refreshFlight.promise;
  const original = current;
  if (!original?.verified || !original.refreshToken)
    return Promise.reject(new ApiError("Please sign in again.", 401));
  const promise = (async () => {
    const result = await rawRequest(
      endpoints.refresh,
      "POST",
      { refreshToken: original.refreshToken, remoteAddr: hosts.remoteAddr },
      null,
    );
    assertSessionGeneration(expected);
    const data = unwrap(result);
    if (!data.token && !data.accessToken)
      throw new Error(
        "Incomplete refresh response. Please retry or sign in again.",
      );
    const next = normalizeSession(data, current ?? original);
    await updateSession(next, expected);
    assertSessionGeneration(expected);
    return next;
  })();
  refreshFlight = { generation: expected, promise };
  void promise
    .finally(() => {
      if (refreshFlight?.promise === promise) refreshFlight = null;
    })
    .catch(() => {});
  return promise;
}
export async function request(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    hr?: boolean;
    patientId?: string;
    transactionId?: string;
  } = {},
) {
  const expected = generation;
  if (!current?.verified)
    throw new Error("Please finish sign-in verification.");
  const refresh = async () => {
    assertSessionGeneration(expected);
    try {
      return await refreshSession();
    } catch (error) {
      assertSessionGeneration(expected);
      if (isInvalidRefresh(error)) await setSession(null);
      throw error;
    }
  };
  if (current.expiry <= Date.now() + 30000) await refresh();
  assertSessionGeneration(expected);
  const sent = current!;
  const perform = (session: Session) =>
    rawRequest(
      url,
      options.method ?? "GET",
      options.body,
      session,
      options.hr,
      options.patientId,
      30000,
      false,
      options.transactionId,
    );
  try {
    const result = await perform(sent);
    assertSessionGeneration(expected);
    return result;
  } catch (error) {
    assertSessionGeneration(expected);
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (current?.token === sent.token) await refresh();
    assertSessionGeneration(expected);
    try {
      const result = await perform(current!);
      assertSessionGeneration(expected);
      return result;
    } catch (retryError) {
      assertSessionGeneration(expected);
      if (retryError instanceof ApiError && retryError.status === 401)
        await setSession(null);
      throw retryError;
    }
  }
}
export async function logout() {
  const session = current;
  await setSession(null);
  if (!session?.token || !session.userId || activeRequests > 0) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  void fetch(endpoints.logout, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "SmartCare " + session.token,
      user: session.userId,
      userid: session.userId,
    },
    body: JSON.stringify({ userName: session.userId }),
    signal: controller.signal,
  })
    .catch((error) => console.warn("Backend logout warning:", error))
    .finally(() => clearTimeout(timer));
}
export function resultObject(value: unknown) {
  return record(record(value).data ?? value);
}
