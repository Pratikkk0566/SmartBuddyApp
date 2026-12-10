import { observationContext } from "../features/clinical/model";
import { saveObservations } from "./observations";
import { confirmedMutation } from "../core/mutations";
import { endpoints, hosts } from "../config/api";
import {
  getSession,
  getSessionGeneration,
  assertSessionGeneration,
  request,
  updateSession,
  resultObject,
} from "../core/client";
import {
  ensureUserInformation,
  employeeProfileFromUserInformation,
  refreshUserInformation,
} from "../core/user-information";
import {
  isInternalTechnicalId,
  localDate,
  RecordData,
  record,
  rows,
  text,
} from "../core/contracts";
function cleanIdentity(value: unknown): string {
  const normalized = String(value ?? "").trim();
  return normalized && !/^(null|undefined)$/i.test(normalized)
    ? normalized
    : "";
}
function staffUuid(value: unknown): string {
  const normalized = cleanIdentity(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    normalized,
  )
    ? normalized
    : "";
}
function profileFields(value: RecordData): RecordData {
  const nested =
    [
      value.userInformation,
      value.user_information,
      value.profile,
      value.userDetails,
    ]
      .map(record)
      .find((candidate) => Object.keys(candidate).length) || {};
  const merged = { ...nested, ...value };
  // Empty root fields must not hide a populated nested user profile.
  for (const [key, nestedValue] of Object.entries(nested)) {
    if (!cleanIdentity(merged[key])) merged[key] = nestedValue;
  }
  return merged;
}
export { ensureUserInformation, refreshUserInformation };
export function profileFromUserInformation(
  information: RecordData | null,
): RecordData {
  return information ? profileFields(resultObject(information)) : {};
}
export async function loadProfile(refresh = false) {
  const information = refresh
    ? await refreshUserInformation()
    : await ensureUserInformation();
  return profileFromUserInformation(information);
}
export type StaffAttendanceSummary = {
  punchedIn: boolean;
  punchedOut: boolean;
  inTime: string;
  outTime: string;
  totalWorkingHours: string;
  status: string;
};
function responseObject(value: unknown): RecordData {
  let current = value;
  for (let depth = 0; depth < 6; depth++) {
    if (Array.isArray(current)) return record(current[0]);
    const root = record(current);
    const nested = [
      root.data,
      root.todayAttendance,
      root.todayStatus,
      root.attendance,
      root.attendanceStatus,
      root.punchDetails,
    ].find(
      (candidate) =>
        candidate !== null &&
        typeof candidate === "object" &&
        candidate !== current,
    );
    if (nested === undefined) return root;
    current = nested;
  }
  throw new Error("Staff attendance response is too deeply nested.");
}
function responseBoolean(row: RecordData, ...keys: string[]) {
  const raw = row[keys.find((key) => row[key] !== undefined) || ""];
  if (raw === true || raw === 1) return true;
  if (typeof raw === "string")
    return /^(true|1|yes|y|in|present|punched|checked.in)$/i.test(raw.trim());
  return false;
}
export function normalizeStaffAttendance(
  value: unknown,
): StaffAttendanceSummary {
  const row = responseObject(value);
  const status = text(row, "status", "attendanceStatus", "attendance_status");
  const inTime = text(
    row,
    "inTime",
    "checkInTime",
    "punchInTime",
    "check_in_time",
    "punch_in_time",
  );
  const outTime = text(
    row,
    "outTime",
    "checkOutTime",
    "punchOutTime",
    "check_out_time",
    "punch_out_time",
  );
  const normalizedStatus = status.toUpperCase().replace(/[\s-]+/g, "_");
  const punchedIn =
    responseBoolean(
      row,
      "isPunchedIn",
      "punchedIn",
      "is_punched_in",
      "checkedIn",
      "checked_in",
    ) ||
    !!inTime ||
    ["PRESENT", "PUNCHED_IN", "CHECKED_IN", "IN_PROGRESS"].includes(
      normalizedStatus,
    );
  const punchedOut =
    responseBoolean(
      row,
      "isPunchedOut",
      "punchedOut",
      "is_punched_out",
      "checkedOut",
      "checked_out",
    ) ||
    !!outTime ||
    ["PUNCHED_OUT", "CHECKED_OUT", "COMPLETED"].includes(normalizedStatus);
  return {
    punchedIn,
    punchedOut,
    inTime,
    outTime,
    totalWorkingHours: text(
      row,
      "totalWorkingHours",
      "workingHours",
      "total_working_hours",
      "hoursWorked",
      "duration",
    ),
    status:
      status ||
      (punchedOut ? "COMPLETED" : punchedIn ? "PRESENT" : "NOT_PUNCHED"),
  };
}
export function normalizeStaffProfile(value: unknown): RecordData {
  let current = value;
  for (let depth = 0; depth < 6; depth++) {
    const row = record(current);
    const profile = [
      row.profile,
      row.employeeProfile,
      row.staffProfile,
      row.employee,
      row.userInformation,
      row.user_information,
    ]
      .map(record)
      .find((candidate) => Object.keys(candidate).length);
    if (profile) return profileFields(profile);
    if (row.data === undefined || row.data === current)
      return profileFields(row);
    current = row.data;
  }
  throw new Error("Staff profile response is too deeply nested.");
}
export async function loadPatients() {
  const session = getSession()!;
  return rows(
    await request(endpoints.patients, {
      method: "POST",
      body: {
        branchid: Number(session.branchId) || 1,
        filterWardId: "0",
        searchText: "",
        patientFrom: 0,
        showTpPatient: false,
      },
    }),
  );
}
export type EmployeeIdentity = Readonly<{
  empId: string;
  staffId: string;
  empCode: string;
}>;
/**
 * Mirrors the Flutter bootstrap: resolve once, persist in the encrypted session,
 * then use this identity from every HR screen and request.
 */
export async function resolveEmployeeIdentity(): Promise<EmployeeIdentity> {
  return resolveStaffEmployeeIdentity();
}
export async function resolveEmployee() {
  return (await resolveStaffEmployeeIdentity()).empId;
}

/** Staff-service-only roster compatibility helper for existing callers. */
export async function roster(_all = false, _page = 1, filters: HrFilters = {}) {
  const [year, month] = (filters.month || localDate())
    .slice(0, 7)
    .split("-")
    .map(Number);
  return loadStaffMonthlyRoster(year, month);
}

/** Resolve and persist the employee UUID supplied by user-information. */
export async function resolveStaffEmployeeIdentity(): Promise<EmployeeIdentity> {
  const generation = getSessionGeneration();
  const session = getSession();
  if (!session?.verified)
    throw new Error("Please finish sign-in verification.");
  const information = await ensureUserInformation();
  assertSessionGeneration(generation);
  const profile = employeeProfileFromUserInformation(information);
  const empId =
    staffUuid(text(profile, "empId", "employeeId", "employee_id", "emp_id")) ||
    staffUuid(session.empId) ||
    staffUuid(session.staffId);
  if (!empId)
    throw new Error(
      "Your user information does not include a valid employee ID. Please ask your administrator to link your employee account.",
    );
  const identity = {
    empId,
    staffId:
      cleanIdentity(text(profile, "staffId", "staff_id", "staffID")) || empId,
    empCode: cleanIdentity(text(profile, "empCode", "employeeCode", "code")),
  };
  const latestSession = getSession();
  if (!latestSession?.verified)
    throw new Error("Please sign in again to continue.");
  if (
    latestSession.empId !== identity.empId ||
    latestSession.staffId !== identity.staffId ||
    latestSession.empCode !== identity.empCode
  )
    await updateSession({ ...latestSession, ...identity }, generation);
  return identity;
}

export async function resolveStaffEmployee() {
  return (await resolveStaffEmployeeIdentity()).empId;
}

export type HrFilters = {
  month?: string;
  fromDate?: string;
  toDate?: string;
};
export function currentYearCycle(
  cycles: RecordData[],
  date = new Date(),
): number | undefined {
  const day = localDate(date);
  const bounds = (cycle: RecordData): [string, string] | undefined => {
    const start = text(cycle, "fromDate", "startDate").slice(0, 10);
    const end = text(cycle, "toDate", "endDate").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end))
      return [start, end];
    const match =
      /^(?:FY|Financial\s+Year)\s*(\d{4})\s*[-\u2013/]\s*(\d{2}|\d{4})$/i.exec(
        text(cycle, "name"),
      );
    if (!match) return;
    const first = Number(match[1]);
    const last =
      match[2].length === 2
        ? Math.floor(first / 100) * 100 + Number(match[2])
        : Number(match[2]);
    return last === first + 1 ? [first + "-04-01", last + "-03-31"] : undefined;
  };
  const id = (cycle: RecordData) =>
    Number(cycle.id ?? cycle.yearId ?? cycle.cycleId);
  const valid = cycles.filter(
    (cycle) => Number.isInteger(id(cycle)) && id(cycle) > 0,
  );
  const matches = valid.filter((cycle) => {
    const range = bounds(cycle);
    return !!range && day >= range[0] && day <= range[1];
  });
  if (matches.length === 1) return id(matches[0]);
  if (matches.length > 1)
    throw new Error(
      "Multiple leave year cycles match. Ask HR to correct the current cycle.",
    );
  const active = valid.filter(
    (cycle) =>
      !bounds(cycle) && text(cycle, "status").toUpperCase() === "ACTIVE",
  );
  if (active.length === 1) return id(active[0]);
  if (valid.length === 1) return id(valid[0]);
  if (valid.length)
    throw new Error(
      "The current leave year cycle could not be determined. Please contact HR.",
    );
}

// Screens keep ISO dates internally so native date inputs remain predictable.
// The checked-in staff-service currently parses DateHelper's input format
// (dd-MM-yyyy) for punch history and leave applications, so convert only at
// this API boundary. (The Postman collection says dd/MM/yyyy; the backend
// parser is authoritative until that inconsistency is fixed server-side.)
function staffDate(value?: string): string | null {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const display = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(value.trim());
  return display ? `${display[1]}-${display[2]}-${display[3]}` : value.trim();
}

function inclusiveDays(fromDate: string, toDate: string): number {
  const parse = (value: string) => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T12:00:00`);
    const display = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(value.trim());
    return display
      ? new Date(`${display[3]}-${display[2]}-${display[1]}T12:00:00`)
      : new Date("invalid");
  };
  const from = parse(fromDate);
  const to = parse(toDate);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 1;
  return Math.max(
    1,
    Math.round((to.getTime() - from.getTime()) / 86400000) + 1,
  );
}

function leaveDays(
  input: StaffLeaveApplyInput,
  fromType: string,
  toType: string,
): number {
  if (Number.isFinite(input.totalDays) && (input.totalDays || 0) > 0)
    return Number(input.totalDays);
  const days = inclusiveDays(input.fromDate, input.toDate);
  if (days === 1 && fromType !== "FULL_DAY") return 0.5;
  let total = days;
  if (days > 1 && fromType !== "FULL_DAY") total -= 0.5;
  if (days > 1 && toType !== "FULL_DAY") total -= 0.5;
  return Math.max(0.5, total);
}

export async function loadHr(section: string, filters: HrFilters = {}) {
  const generation = getSessionGeneration();
  const now = new Date(),
    monthYear = filters.month || localDate(now).slice(0, 7);
  const id = await resolveStaffEmployee();
  assertSessionGeneration(generation);
  const query = "?empId=" + encodeURIComponent(id);
  if (section === "profile")
    return request(endpoints.staffProfile + query, { hr: true });
  if (section === "attendance") {
    const date = filters.fromDate || localDate(now);
    return request(
      endpoints.staffPunchHistory +
        query +
        "&date=" +
        encodeURIComponent(staffDate(date) || date),
      { hr: true },
    );
  }
  if (section === "shifts") {
    const [year, month] = monthYear.split("-").map(Number);
    return request(
      endpoints.staffMonthlyRoster +
        query +
        (Number.isFinite(year) ? "&year=" + year : "") +
        (Number.isFinite(month) ? "&month=" + month : ""),
      { hr: true },
    );
  }
  if (section === "balance")
    return request(endpoints.staffLeaveBalance + query, { hr: true });
  if (section === "leaves")
    return request(endpoints.staffMyLeaves + query, { hr: true });
  if (section === "holidays")
    return request(endpoints.staffHolidays + query, { hr: true });
  if (section === "payroll")
    return request(endpoints.staffPayrollSlips + query, { hr: true });
  throw new Error("Unknown HR section.");
}

export interface StaffPunchInput {
  direction: "IN" | "OUT";
  latitude?: number;
  longitude?: number;
  locationAddress?: string;
  faceImageBase64?: string;
  isRemotePunch?: boolean;
  deviceInfo?: string;
}

export interface StaffLeaveApplyInput {
  /** Backend field is leaveNameId; leaveTypeId remains as a compatibility alias. */
  leaveNameId?: number;
  leaveTypeId?: number;
  leaveTypeCode?: string;
  fromDate: string;
  toDate: string;
  fromDateType?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
  toDateType?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
  totalDays?: number;
  halfDay?: boolean;
  halfDayType?: "FIRST_HALF" | "SECOND_HALF";
  reason?: string;
  contactDetails?: string;
}

export async function submitPunch(input: StaffPunchInput) {
  const empId = await resolveStaffEmployee();
  const endpoint =
    input.direction === "OUT"
      ? endpoints.staffCheckOut
      : endpoints.staffCheckIn;
  return request(endpoint, {
    method: "POST",
    hr: true,
    body: {
      empId,
      punchDirection: input.direction,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      locationAddress: input.locationAddress ?? "",
      faceImageBase64: input.faceImageBase64 ?? "",
      isRemotePunch: !!input.isRemotePunch,
      deviceInfo: input.deviceInfo ?? "SmartBuddy Mobile App",
    },
  });
}

export async function submitLeaveApplication(input: StaffLeaveApplyInput) {
  const empId = await resolveStaffEmployee();
  const leaveNameId = input.leaveNameId ?? input.leaveTypeId;
  if (!Number.isFinite(leaveNameId) || Number(leaveNameId) <= 0)
    throw new Error("Select a valid leave type.");
  const fromDateType =
    input.fromDateType ||
    (input.halfDay ? input.halfDayType || "FIRST_HALF" : "FULL_DAY");
  const toDateType =
    input.toDateType ||
    (input.halfDay ? input.halfDayType || "FIRST_HALF" : "FULL_DAY");
  return request(endpoints.staffApplyLeave, {
    method: "POST",
    hr: true,
    body: {
      empId,
      leaveNameId: Number(leaveNameId),
      fromDate: staffDate(input.fromDate),
      fromDateType,
      toDate: staffDate(input.toDate),
      toDateType,
      totalDays: leaveDays(input, fromDateType, toDateType),
      reason: input.reason || "",
      contactDetails: input.contactDetails?.trim() || "",
    },
  });
}

export async function loadStaffDashboard(_month?: string) {
  const empId = await resolveStaffEmployee();
  const url = endpoints.staffDashboard + "?empId=" + encodeURIComponent(empId);
  return request(url, { hr: true });
}

export async function loadTodayAttendance() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffTodayAttendance + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadStaffPunchHistory(month?: string) {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffPunchHistory +
      "?empId=" +
      encodeURIComponent(empId) +
      (month ? "&date=" + encodeURIComponent(staffDate(month) || month) : ""),
    { hr: true },
  );
}

export async function loadStaffLeaveBalances() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffLeaveBalance + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadStaffLeaveRequests() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffMyLeaves + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadStaffMonthlyRoster(year?: number, month?: number) {
  const empId = await resolveStaffEmployee();
  let url =
    endpoints.staffMonthlyRoster + "?empId=" + encodeURIComponent(empId);
  if (year) url += "&year=" + year;
  if (month) url += "&month=" + month;
  return request(url, { hr: true });
}

export async function loadStaffAssignedHolidays() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffHolidays + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadStaffWeeklyOff() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffWeeklyOff + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadStaffPayrollSlips() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffPayrollSlips + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export async function loadPayslipDetails(monthYear: string) {
  const period = monthYear.trim();
  if (!period) throw new Error("Choose a payslip month before loading details.");
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffPayrollSlipDetails +
      "?empId=" +
      encodeURIComponent(empId) +
      "&monthYear=" +
      encodeURIComponent(period),
    { hr: true },
  );
}

export async function loadStaffProfile() {
  const empId = await resolveStaffEmployee();
  return request(
    endpoints.staffProfile + "?empId=" + encodeURIComponent(empId),
    { hr: true },
  );
}

export const loadEvents = async () => rows(await request(endpoints.events));
export async function loadPatient(patientId: string) {
  const response = await request(
    hosts.main +
      "/smartcaremain/patient/information/" +
      encodeURIComponent(patientId),
    { patientId },
  );
  const body = record(record(response).data ?? response),
    nested = body.patient_information ?? body.patientInformation;
  let profile = body;
  if (Array.isArray(nested)) {
    const matched = nested
      .map(record)
      .filter(
        (row) =>
          text(row, "patientid", "patientId", "clientid", "clientId") ===
          patientId,
      );
    if (matched.length === 1) profile = matched[0];
    else if (nested.length === 1) profile = record(nested[0]);
    else
      throw new Error(
        "Patient information could not be matched to the selected patient.",
      );
  } else if (nested !== undefined) profile = record(nested);
  if (
    !Object.keys(profile).length ||
    !text(
      profile,
      "patientid",
      "patientId",
      "clientid",
      "clientId",
      "patient_name",
      "patientName",
      "name",
      "firstName",
    )
  )
    throw new Error("The server did not return patient information.");
  const returnedId = text(
    profile,
    "patientid",
    "patientId",
    "clientid",
    "clientId",
  );
  if (returnedId && returnedId !== patientId)
    throw new Error(
      "Patient information does not match the selected patient. Refresh the patient list.",
    );
  return profile;
}
export async function loadPatientRecords(
  kind: string,
  patient: RecordData,
  options?: { userDepartmentName?: string },
) {
  const context = observationContext(patient),
    admission = encodeURIComponent(context.admissionId),
    id = context.patientId;
  if (!["notes", "prescriptions", "investigations"].includes(kind))
    throw new Error(
      "Use admission-scoped observation history for vital and intake records.",
    );
  if (kind === "notes")
    return rows(
      await request(endpoints.notes, {
        method: "POST",
        patientId: id,
        body: {
          admissiondate: text(patient, "admissiondate"),
          ipdid: Number(admission) || admission,
          userDepartmentName: options?.userDepartmentName ?? "",
        },
      }),
    );
  const path =
    kind === "prescriptions"
      ? "/ipd/patient/getNotification/priscription/" + admission
      : kind === "investigations"
        ? "/ipd/patient/getNotification/investigation/" + admission
        : "";
  return rows(await request(hosts.main + path, { patientId: id }));
}
export async function saveNote(
  patient: RecordData,
  notes: string,
  day: number,
) {
  const patientId = text(patient, "patientid", "clientid"),
    admission = Number(text(patient, "admissionid")),
    admissionDate = text(patient, "admissiondate");
  if (
    !patientId ||
    !Number.isInteger(admission) ||
    admission <= 0 ||
    !admissionDate
  )
    throw new Error("Patient, admission and admission date are required.");
  if (!notes.trim() || !Number.isInteger(day) || day < 1)
    throw new Error("Enter a note and a valid admission day.");
  const session = getSession();
  if (!session?.verified) throw new Error("Please sign in again.");
  return confirmedMutation("note:" + patientId + ":" + admission, () =>
    request(endpoints.saveNotes, {
      method: "POST",
      patientId,
      body: {
        admissiondate: admissionDate,
        ipdid: admission,
        notes: notes.trim(),
        day,
        id: 0,
        createdByUserId: session.userId,
        status: 1,
      },
    }),
  );
}
export async function saveVitals(
  patient: RecordData,
  masters: RecordData[],
  values: Record<string, string>,
  now = new Date(),
) {
  return saveObservations(
    patient,
    masters,
    values,
    localDate(now),
    String(now.getHours()).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0"),
  );
}
function formatReadableValue(val: unknown): string {
  const str = String(val);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const dtMatch = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(
    str,
  );
  if (dtMatch) {
    return `${dtMatch[3]}/${dtMatch[2]}/${dtMatch[1]} ${dtMatch[4]}`;
  }
  return str;
}

export function readableEntries(value: unknown): [string, string][] {
  return Object.entries(record(value))
    .filter(
      ([key, val]) =>
        !/token|password|secret|accessinfo|configuration/i.test(key) &&
        !isInternalTechnicalId(key) &&
        val !== null &&
        typeof val !== "object",
    )
    .map(([key, val]) => [
      key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "),
      formatReadableValue(val),
    ]);
}
