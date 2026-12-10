import { endpoints } from "../config/api";
import { request } from "../core/client";
import { record, rows, text, type RecordData } from "../core/contracts";
import { resolveStaffEmployee } from "./data";

export type StaffBirthday = {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  initial: string;
  dob: string;
  department: string;
  designation: string;
  mobile: string;
  email: string;
  age: string;
  isToday: boolean;
};

export type WorkplaceEvent = {
  id: string | number;
  title: string;
  description: string;
  date: string;
  time?: string;
  location?: string;
  category: string;
  status?: string;
  raw?: RecordData;
};

export type HolidayItem = {
  id: string | number;
  name: string;
  date: string;
  day: string;
  isOptional: boolean;
  type?: string;
};

export function formatDobForApi(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

export function parseStaffBirthday(item: unknown): StaffBirthday {
  const row = record(item);
  const staff = row.staff && typeof row.staff === "object" ? record(row.staff) : row;

  const firstName = text(staff, "firstName", "firstname");
  const lastName = text(staff, "lastName", "lastname");
  const initial = text(staff, "initial", "userInitial");
  let fullName = [initial, firstName, lastName].filter(Boolean).join(" ").trim();
  if (!fullName) {
    fullName = text(staff, "fullName", "staffName", "name", "username") || "Staff Member";
  }

  const dob = text(staff, "dob", "dateOfBirth", "dateofbirth", "birthDate");
  const department = text(staff, "department", "dept", "deptName", "departmentName");
  const designation = text(staff, "designation", "jobTitle", "role", "roleName");
  const mobile = text(staff, "mobile", "mobileNo", "phone", "contactNo");
  const email = text(staff, "email", "emailId");
  const age = text(staff, "age", "years");
  const id = text(staff, "staffId", "employeeId", "id", "userId") || String(Math.random());

  return {
    id,
    fullName,
    firstName,
    lastName,
    initial,
    dob,
    department,
    designation,
    mobile,
    email,
    age,
    isToday: true,
  };
}

export async function fetchTodayBirthdays(date = new Date()): Promise<StaffBirthday[]> {
  const dobParam = formatDobForApi(date);
  try {
    const response = await request(endpoints.staffDob + "/" + dobParam);
    const rec = record(response);
    const rawList = Array.isArray(rec.data)
      ? rec.data
      : Array.isArray(response)
        ? response
        : [];

    return rawList.map(parseStaffBirthday).filter((s) => Boolean(s.fullName));
  } catch {
    // 404 or empty list returns no birthdays
    return [];
  }
}
export const fetchStaffBirthdays = fetchTodayBirthdays;

export function parseWorkplaceEvent(item: unknown, index: number): WorkplaceEvent {
  const row = record(item);
  const id = text(row, "id", "eventId", "event_id") || String(index + 1);
  const title =
    text(row, "eventName", "title", "eventTitle", "name", "subject") ||
    `Workplace Event #${id}`;
  const description =
    text(row, "discription", "description", "details", "note", "notes") || "";
  const date =
    text(row, "eventDate", "date", "startDate", "createdDate", "created_at") ||
    "";
  const time = text(row, "time", "eventTime", "startTime");
  const location = text(row, "location", "venue", "place", "ward");
  const category =
    text(row, "eventType", "category", "categoryName", "type") || "General";
  const status = text(row, "status", "state") || "ACTIVE";

  return {
    id,
    title,
    description,
    date,
    time,
    location,
    category,
    status,
    raw: row,
  };
}

export async function fetchWorkplaceEvents(): Promise<WorkplaceEvent[]> {
  try {
    const response = await request(endpoints.events);
    const rawList = rows(response);
    return rawList.map((item, idx) => parseWorkplaceEvent(item, idx));
  } catch {
    return [];
  }
}

export function parseHoliday(item: unknown, index: number): HolidayItem {
  const row = record(item);
  const id = text(row, "id", "holidayId") || String(index + 1);
  const name = text(row, "holidayName", "name", "title", "description") || "Holiday";
  const date = text(row, "holidayDate", "date", "startDate") || "";
  const day = text(row, "day", "dayOfWeek", "weekday") || "";
  const isOptional =
    row.isOptional === true ||
    row.optional === true ||
    text(row, "type", "holidayType").toLowerCase().includes("optional");
  const type = text(row, "holidayType", "type") || (isOptional ? "Optional" : "Public");

  return {
    id,
    name,
    date,
    day,
    isOptional,
    type,
  };
}

export async function fetchHolidays(): Promise<HolidayItem[]> {
  try {
    const empId = await resolveStaffEmployee();
    const response = await request(
      endpoints.staffHolidays + "?empId=" + encodeURIComponent(empId),
      { hr: true },
    );
    const rawList = rows(response);
    return rawList.map((item, idx) => parseHoliday(item, idx));
  } catch {
    return [];
  }
}
