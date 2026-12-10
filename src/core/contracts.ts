export type RecordData = Record<string, unknown>;
export interface Session {
  token: string;
  refreshToken: string;
  expiry: number;
  userId: string;
  clinicId: string;
  zoneId: string;
  branchId: string;
  subscriptionDays: number;
  verified: boolean;
  empId?: string;
  /** Staff identifier returned by a linked HR profile or roster. */
  staffId?: string;
  /** Stable employee code used to match a roster row when an ID is missing. */
  empCode?: string;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
}
export function record(value: unknown): RecordData {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordData)
    : {};
}
export function text(row: RecordData, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string") {
      const normalized = value.trim();
      if (normalized && !/^(null|undefined)$/i.test(normalized))
        return normalized;
    }
    if (typeof value === "number" && Number.isFinite(value))
      return String(value);
  }
  return "";
}
export function isInternalTechnicalId(key: string): boolean {
  const normalized = key.toLowerCase().replace(/_/g, "");
  if (
    normalized === "uhid" ||
    normalized === "ipdno" ||
    normalized === "ipdseqno" ||
    normalized === "ipdabrivationid" ||
    normalized === "claimid" ||
    normalized === "mlcno" ||
    normalized === "icd" ||
    normalized === "icd10" ||
    normalized === "barcode"
  ) {
    return false;
  }
  if (normalized === "id") return true;
  if (
    /^(patient|client|ward|bed|practitioner|doctor|speciali[sz]ation|speciality|clinic|branch|user|profileuser|nurseuser|admittedby|createdby|modifyby|modifiedby|referral|refral|thirdparty|tp|condition|package|plan|otplan|seendr|ratecategory)(id)?$/i.test(
      normalized,
    )
  ) {
    return true;
  }
  if (/(id|ids)$/i.test(normalized) && normalized.length > 2) {
    return true;
  }
  return false;
}
function isEmployeeUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
function employeeIdFrom(row: RecordData, fallback = ""): string {
  const candidates = [
    text(row, "empId", "employeeId", "employee_id", "emp_id"),
    text(row, "employeeUuid", "employeeUUID", "staffUuid", "staffUUID"),
    text(row, "staffId", "staff_id", "staffID"),
  ].filter(Boolean);
  return candidates.find(isEmployeeUuid) || candidates[0] || fallback;
}
export function unwrap(value: unknown): RecordData {
  const row = record(value);
  return row.data !== undefined ? record(row.data) : row;
}
export function rows(value: unknown, depth = 0): RecordData[] {
  if (value == null) return [];
  if (depth > 6) throw new Error("Server list response is too deeply nested.");
  if (Array.isArray(value))
    return value.flatMap((item) => {
      if (Array.isArray(item)) return rows(item, depth + 1);
      if (Object.keys(record(item)).length) return [record(item)];
      throw new Error(
        "Server returned an invalid list item. Please contact support.",
      );
    });
  const row = record(value);
  if (!Object.keys(row).length && typeof value === "object") return [];
  for (const key of [
    "data",
    "dataList",
    "content",
    "records",
    "items",
    "list",
    "obj",
    "result",
    "patients",
    "patientList",
    "attendanceList",
    "punchHistoryList",
    "leaveBalances",
    "leaveBalanceList",
    "leaveRequests",
    "leaveRequestList",
    "rosterList",
    "shiftList",
    "holidayList",
    "payrollList",
    "payrollSlips",
    "payrollSlipList",
    "paySlipList",
    "payslipList",
    "payslipDetails",
    "weeklyOffList",
    "packageList",
    "jobtitleList",
    "practitionerList",
    "investigationTypeList",
    "testTypeList",
    "templateList",
    "taskList",
    "tasks",
    "day_to_day_note_list",
  ]) {
    if (row[key] !== undefined) return rows(row[key], depth + 1);
  }
  throw new Error(
    "Server returned an unsupported list format. Please refresh or contact support.",
  );
}
function sessionExpiry(row: RecordData, previous?: Session): number {
  const raw =
    row.expirytime ?? row.expiryTime ?? row.expiresAt ?? row.expires_at;
  if (raw !== undefined && raw !== null && raw !== "") {
    const numeric = Number(raw);
    const parsed = Number.isFinite(numeric)
      ? numeric < 1e12
        ? numeric * 1000
        : numeric
      : Date.parse(String(raw).replace(" ", "T"));
    if (!Number.isFinite(parsed))
      throw new Error("Invalid token expiry returned by server.");
    return parsed;
  }
  const relative = row.expiresIn ?? row.expires_in;
  if (relative !== undefined) {
    const seconds = Number(relative);
    if (!Number.isFinite(seconds) || seconds < 0)
      throw new Error("Invalid token lifetime returned by server.");
    return Date.now() + seconds * 1000;
  }
  const token = text(row, "token", "accessToken").replace(
    /^(SmartCare|Bearer)\s+/i,
    "",
  );
  // Unspecified lifetime gets a conservative five-minute refresh interval.
  return previous && (!token || token === previous.token)
    ? previous.expiry
    : Date.now() + 300000;
}
export function normalizeSession(value: unknown, previous?: Session): Session {
  const root = record(value);
  // Auth and user-information endpoints have both returned these fields under
  // data/userInformation/profile over time. Merge the nested object so identity
  // is available globally regardless of the server response envelope.
  const dataRecord = record(root.data);
  const nested =
    [
      root.userInformation,
      root.user_information,
      root.profile,
      root.userDetails,
      root.data,
      dataRecord.userInformation,
      dataRecord.user_information,
      dataRecord.profile,
      dataRecord.userDetails,
    ]
      .map(record)
      .find((candidate) => Object.keys(candidate).length) || {};
  const row = { ...root };
  // Prefer non-empty root fields, but fill missing/blank values from nested data.
  for (const [key, nestedValue] of Object.entries(nested)) {
    if (!text(row, key)) row[key] = nestedValue;
  }
  const expiry = sessionExpiry(row, previous);
  const previousRow = record(previous);
  const previousToken = text(previousRow, "token", "accessToken");
  const previousRefreshToken = text(
    previousRow,
    "refreshToken",
    "refresh_token",
  );
  const previousUserId = text(
    previousRow,
    "userId",
    "UserId",
    "userid",
    "user_id",
  );
  const previousEmpId = employeeIdFrom(previousRow);
  const previousStaffId = text(previousRow, "staffId", "staff_id", "staffID");
  const previousEmpCode = text(
    previousRow,
    "empCode",
    "employeeCode",
    "employee_code",
    "code",
  );
  const previousFirstName = text(
    previousRow,
    "firstName",
    "first_name",
    "firstname",
  );
  const previousLastName = text(
    previousRow,
    "lastName",
    "last_name",
    "lastname",
  );
  const previousJobTitle = text(
    previousRow,
    "jobTitle",
    "jobtitle",
    "UserJobtitle",
  );
  return {
    token: (text(row, "token", "accessToken") || previousToken || "").replace(
      /^(SmartCare|Bearer)\s+/i,
      "",
    ),
    refreshToken:
      text(row, "refreshToken", "refresh_token") || previousRefreshToken || "",
    expiry,
    userId:
      text(row, "userId", "UserId", "userid", "user_id") ||
      previousUserId ||
      "",
    clinicId: text(row, "clinicid", "clinicId") || previous?.clinicId || "",
    zoneId: text(row, "zoneid", "ZONEID") || previous?.zoneId || "Asia/Kolkata",
    branchId: text(row, "branch_id", "branchId") || previous?.branchId || "1",
    subscriptionDays: Number(
      row.subscription_remaining_days ??
        row.subscriptionRemainingDays ??
        previous?.subscriptionDays ??
        0,
    ),
    verified: previous?.verified ?? false,
    empId: employeeIdFrom(row, previousEmpId),
    staffId: text(row, "staffId", "staff_id", "staffID") || previousStaffId,
    empCode:
      text(row, "empCode", "employeeCode", "employee_code", "code") ||
      previousEmpCode,
    firstName:
      text(row, "firstName", "first_name", "firstname") || previousFirstName,
    lastName:
      text(row, "lastName", "last_name", "lastname") || previousLastName,
    jobTitle:
      text(row, "jobTitle", "jobtitle", "UserJobtitle") || previousJobTitle,
  };
}
export function apiHeaders(
  session: Session | null,
  hr = false,
  patientId?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "*/*",
    "Access-Control-Allow-Origin": "*",
  };
  if (!session) return headers;
  headers.Authorization =
    (hr ? "Bearer " : "SmartCare ") +
    session.token.replace(/^(SmartCare|Bearer)\s+/i, "");
  const activeClinicId =
    hr && !session.clinicId.endsWith("_hrms")
      ? session.clinicId + "_hrms"
      : session.clinicId;
  headers.clinicid = activeClinicId;
  const activeBranchId = session.branchId || "1";
  headers.branchId = activeBranchId;
  const empId = text(
    record(session),
    "empId",
    "employeeId",
    "employee_id",
    "emp_id",
  );
  const employeeUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  // Staff-service requests are scoped exclusively by empId/query/body. Do not
  // let a login username such as DemoD1234 be interpreted as an employee ID.
  if (!hr) headers.userid = session.userId;
  headers.zoneid = session.zoneId;
  // staff-service parses empId as a UUID. Login usernames/codes such as
  // "DemoD1234" must not be sent as empid; staff-service requests are only
  // issued after the real employee UUID has been resolved.
  if (empId && (!hr || employeeUuid.test(empId))) headers.empid = empId;
  if (patientId) headers.patientid = patientId;
  return headers;
}
export function failureMessage(value: unknown, fallback: string): string {
  const row = record(value),
    error = record(row.error);
  return (
    text(error, "cause") ||
    text(row, "detail") ||
    text(row, "message") ||
    (typeof row.error === "string" ? row.error : "") ||
    fallback
  );
}
export class ResponseFailure extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export function assertSuccess(value: unknown, status = 200): void {
  const row = record(value);
  const code = Number(
    row.status_code ??
      row.statusCode ??
      (/^\d+$/.test(String(row.status)) ? row.status : status),
  );
  const isFalse = (flag: unknown) =>
    flag === false || flag === 0 || /^(false|0|no)$/i.test(String(flag).trim());
  const error = row.error;
  const hasError =
    typeof error === "string"
      ? !!error.trim() && !/^(false|0)$/i.test(error.trim())
      : Array.isArray(error)
        ? error.length > 0
        : Object.keys(record(error)).length > 0;
  if (
    isFalse(row.success) ||
    isFalse(row.status) ||
    code >= 400 ||
    /^(ERROR|FAILED|FAILURE|REJECTED)$/i.test(String(row.status)) ||
    hasError
  )
    throw new ResponseFailure(
      failureMessage(value, "Request failed. Please try again."),
      code >= 400 ? code : status,
    );
  if (row.data && !Array.isArray(row.data) && typeof row.data === "object") {
    const nested = record(row.data);
    if (
      /^(FALSE|ERROR|FAILED|FAILURE|REJECTED)$/i.test(String(nested.status)) ||
      ["success", "status_code", "statusCode", "error"].some(
        (key) => key in nested,
      )
    )
      assertSuccess(nested, status);
  }
}
export function localDate(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
