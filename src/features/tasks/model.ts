import { record, text, type RecordData, localDate } from "../../core/contracts";
export const taskStatuses = ["TODAY", "UPCOMING", "COMPLETED"] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export const repeatOptions = [
  "NEVER",
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "HALF_YEARLY",
  "YEARLY",
  "CUSTOM",
] as const;
export type RepeatType = (typeof repeatOptions)[number];
export type Task = {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: string;
  dueDate: string;
  reminderDatetime: string;
  repeatType: RepeatType;
  repeatInterval: number;
  repeatUnit: string;
  repeatEndDate: string;
  categoryId: number;
  categoryName: string;
  subCategoryId: number;
  subCategoryName: string;
  assignedTo: string;
  assignedBy: string;
  roleGroupName: string;
  comments: RecordData[];
};
export type Category = {
  id: number;
  name: string;
  active: boolean;
  description: string;
};
export type SubCategory = { id: number; name: string; categoryId: number };
export type TaskDraft = {
  title: string;
  description: string;
  categoryId: number;
  subCategoryId: number;
  dueDate: string;
  reminderDatetime: string;
  repeatType: RepeatType;
  repeatInterval: string;
  repeatEndDate: string;
  priority: string;
  assignedTo: string;
  assignedBy: string;
  roleGroupName: string;
};
export function taskRows(value: unknown, depth = 0): RecordData[] {
  if (depth > 8) throw new Error("Task response is too deeply nested.");
  if (Array.isArray(value))
    return value.flatMap((item) => taskRows(item, depth + 1));
  const row = record(value);
  for (const key of [
    "list",
    "content",
    "dataList",
    "records",
    "tasks",
    "taskList",
    "items",
    "userlist",
    "data",
    "result",
  ])
    if (row[key] !== undefined && row[key] !== null)
      return taskRows(row[key], depth + 1);
  if (
    Object.keys(row).some((key) =>
      [
        "id",
        "taskId",
        "task_id",
        "categoryId",
        "subCategoryId",
        "username",
        "userName",
        "userid",
        "comment",
        "text",
      ].includes(key),
    )
  )
    return [row];
  if (value === null || (typeof value === "object" && !Object.keys(row).length))
    return [];
  throw new Error(
    "Server returned an unsupported task list. Please refresh or contact support.",
  );
}
export function normalizeTask(
  row: RecordData,
  fallback: TaskStatus = "TODAY",
): Task {
  let repeat = text(row, "repeatType", "repeatPattern")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[ -]/g, "_")
    .toUpperCase();
  if (repeat === "HALFYEARLY") repeat = "HALF_YEARLY";
  const status = text(row, "status").toUpperCase();
  const done =
    status === "COMPLETED" ||
    row.isCompleted === true ||
    fallback === "COMPLETED";
  return {
    id: Number(text(row, "id", "taskId", "task_id")) || 0,
    title:
      text(row, "taskName", "task_name", "title", "name") || "Untitled task",
    description: text(row, "discription", "description", "taskDescription"),
    status: done
      ? "COMPLETED"
      : status === "UPCOMING" || status === "TODAY"
        ? status
        : fallback,
    priority: /^(HIGH|LOW|MEDIUM)$/i.test(text(row, "priority"))
      ? text(row, "priority").toUpperCase()
      : "MEDIUM",
    dueDate: text(
      row,
      "dueDate",
      "taskDate",
      "reminderDatetime",
      "createdDate",
      "date",
    ),
    reminderDatetime: text(
      row,
      "reminderDatetime",
      "alertDate",
      "alertDatetime",
    ),
    repeatType: repeatOptions.includes(repeat as RepeatType)
      ? (repeat as RepeatType)
      : "NEVER",
    repeatInterval:
      Number(row.repeatInterval ?? row.customRepeatDays) ||
      (repeat === "QUARTERLY" ? 3 : repeat === "HALF_YEARLY" ? 6 : 1),
    repeatUnit: text(row, "repeatUnit"),
    repeatEndDate: text(row, "repeatEndDate", "endDate"),
    categoryId: Number(row.taskCategoryId ?? row.categoryId) || 0,
    categoryName:
      text(
        row,
        "categoryName",
        "taskCategoryName",
        "taskCategory",
        "category",
      ) || "General",
    subCategoryId: Number(row.taskSubCategoryId ?? row.subCategoryId) || 0,
    subCategoryName: text(row, "subCategoryName", "subCategory"),
    assignedTo: text(row, "assignedTo"),
    assignedBy: text(row, "assignedBy"),
    roleGroupName: text(row, "roleGroupName") || "Admin",
    comments: Array.isArray(row.comments) ? row.comments.map(record) : [],
  };
}
export function localTimestamp(date = new Date()) {
  return (
    localDate(date) +
    "T" +
    [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join(":")
  );
}
// SmartCare task dates are local wall-clock timestamps, without a UTC suffix (same as Dart).
export function validateTimestamp(
  value: string,
  label: string,
  fallbackTime = "00:00:00",
) {
  let str = (value || "").trim();
  if (!str) throw new Error(label + " is required.");
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    str = str + "T" + fallbackTime;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    str,
  );
  if (!match) throw new Error(label + ": use YYYY-MM-DD and HH:mm.");
  const [, y, m, d, h, min, sec = "00"] = match;
  const date = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(h),
    Number(min),
    Number(sec),
  );
  if (
    Number(y) < 1900 ||
    date.getFullYear() !== Number(y) ||
    date.getMonth() !== Number(m) - 1 ||
    date.getDate() !== Number(d) ||
    Number(h) > 23 ||
    Number(min) > 59 ||
    Number(sec) > 59
  )
    throw new Error(label + " is not a valid date/time.");
  return y + "-" + m + "-" + d + "T" + h + ":" + min + ":" + sec;
}
export function dateInput(value: string) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value))
    return value.slice(0, 16);
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : localTimestamp(date).slice(0, 16);
}
export function taskDraft(task?: Task): TaskDraft {
  return {
    title: task?.title || "",
    description: task?.description || "",
    categoryId: task?.categoryId || 0,
    subCategoryId: task?.subCategoryId || 0,
    dueDate: dateInput(task?.dueDate || localTimestamp()),
    reminderDatetime: dateInput(task?.reminderDatetime || ""),
    repeatType: task?.repeatType || "NEVER",
    repeatInterval: String(task?.repeatInterval || 1),
    repeatEndDate: dateInput(task?.repeatEndDate || ""),
    priority: task?.priority || "MEDIUM",
    assignedTo: task?.assignedTo || "",
    assignedBy: task?.assignedBy || "",
    roleGroupName: task?.roleGroupName || "Admin",
  };
}
export function pendingStatus(dueDate: string, now = new Date()): TaskStatus {
  return dueDate.slice(0, 10) > localDate(now) ? "UPCOMING" : "TODAY";
}
export function formatToIsoTimestamp(
  value: string | undefined | null,
  fallbackTime = "00:00:00",
): string | null {
  if (!value) return null;
  const str = String(value).trim();
  if (!str) return null;

  // Match YYYY-MM-DDTHH:mm:ss
  const fullIso = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(str);
  if (fullIso) return str;

  // Match YYYY-MM-DDTHH:mm
  const isoMin = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(str);
  if (isoMin) {
    return `${isoMin[1]}-${isoMin[2]}-${isoMin[3]}T${isoMin[4]}:${isoMin[5]}:00`;
  }

  // Match YYYY-MM-DD
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnly) {
    return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T${fallbackTime}`;
  }

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(str);
  if (dmy) {
    const d = dmy[1].padStart(2, "0");
    const m = dmy[2].padStart(2, "0");
    const y = dmy[3];
    const h = dmy[4] || fallbackTime.slice(0, 2);
    const min = dmy[5] || fallbackTime.slice(3, 5);
    const sec = dmy[6] || fallbackTime.slice(6, 8) || "00";
    return `${y}-${m}-${d}T${h}:${min}:${sec}`;
  }

  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime())) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
  }

  return null;
}

export function taskPayload(
  draft: TaskDraft,
  existing?: Task,
  now = new Date(),
) {
  if (!draft.title.trim()) throw new Error("Enter a task title.");
  if (!Number.isSafeInteger(draft.categoryId) || draft.categoryId <= 0)
    throw new Error("Choose a task category.");
  if (!Number.isSafeInteger(draft.subCategoryId) || draft.subCategoryId < 0)
    throw new Error("Choose a valid subcategory.");
  if (!["HIGH", "MEDIUM", "LOW"].includes(draft.priority))
    throw new Error("Choose a valid priority.");
  if (!repeatOptions.includes(draft.repeatType))
    throw new Error("Choose a valid repeat schedule.");
  if (!draft.roleGroupName.trim())
    throw new Error("A task role group is required.");
  if (existing && (!Number.isSafeInteger(existing.id) || existing.id <= 0))
    throw new Error("A valid task ID is required.");
  if (!draft.dueDate.trim()) throw new Error("Choose a due date.");

  const dueDate = validateTimestamp(draft.dueDate, "Due date", "00:00:00");
  const reminder = draft.reminderDatetime
    ? formatToIsoTimestamp(draft.reminderDatetime, "09:00:00") ||
      validateTimestamp(draft.reminderDatetime, "Reminder", "09:00:00")
    : "";
  const end =
    draft.repeatType !== "NEVER" && draft.repeatEndDate
      ? formatToIsoTimestamp(draft.repeatEndDate, "00:00:00") ||
        validateTimestamp(draft.repeatEndDate, "Repeat end", "00:00:00")
      : "";

  if (reminder && draft.repeatType === "NEVER" && reminder > dueDate)
    throw new Error("Reminder must be on or before the due date.");
  if (reminder && draft.repeatType !== "NEVER" && end && reminder > end)
    throw new Error("Reminder must be on or before the repeat end date.");
  if (end && end < dueDate)
    throw new Error("Repeat end must be on or after the due date.");

  const isRepeating = draft.repeatType !== "NEVER";
  const schedules: Record<string, [number, string]> = {
    DAILY: [1, "DAY"],
    WEEKLY: [1, "WEEK"],
    MONTHLY: [1, "MONTH"],
    QUARTERLY: [3, "MONTH"],
    HALF_YEARLY: [6, "MONTH"],
    YEARLY: [1, "YEAR"],
  };

  let pair: [number, string] | null = null;
  if (isRepeating) {
    pair = schedules[draft.repeatType] || [
      Number(draft.repeatInterval),
      "DAY",
    ];
    if (
      (draft.repeatType === "CUSTOM" && !/^\d+$/.test(draft.repeatInterval)) ||
      !Number.isSafeInteger(pair[0]) ||
      pair[0] < 1 ||
      pair[0] > 3650
    )
      throw new Error("Repeat interval must be a whole number from 1 to 3650.");
  }

  return {
    ...(existing ? { id: existing.id } : {}),
    roleGroupName: (draft.roleGroupName || "Admin").trim(),
    taskCategoryId: draft.categoryId,
    taskSubCategoryId:
      draft.subCategoryId && draft.subCategoryId > 0
        ? draft.subCategoryId
        : null,
    taskName: draft.title.trim(),
    discription: (draft.description || "").trim(),
    status:
      existing?.status === "COMPLETED"
        ? "COMPLETED"
        : pendingStatus(dueDate, now),
    priority: draft.priority,
    dueDate,
    reminderDatetime: reminder || null,
    repeatType: draft.repeatType || "NEVER",
    repeatInterval: isRepeating && pair ? pair[0] : null,
    repeatUnit: isRepeating && pair ? pair[1] : null,
    repeatEndDate: isRepeating && end ? end : null,
    assignedTo: (draft.assignedTo || "").trim() || null,
    assignedBy: (draft.assignedBy || "").trim() || "Admin",
  };
}
export function commentAllowed(task: Task, now = new Date()) {
  if (task.status === "COMPLETED") return false;
  if (task.repeatType === "NEVER") return true;
  const day = localDate(now),
    start = task.dueDate.slice(0, 10),
    end = task.repeatEndDate.slice(0, 10);
  if (!start || day < start || (end && day > end)) return false;
  const first = new Date(start + "T12:00:00"),
    current = new Date(day + "T12:00:00");
  const days = Math.round(
    (Date.UTC(current.getFullYear(), current.getMonth(), current.getDate()) -
      Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) /
      86400000,
  );
  if (task.repeatType === "DAILY") return true;
  if (task.repeatType === "WEEKLY") return days % 7 === 0;
  if (task.repeatType === "CUSTOM") return days % task.repeatInterval === 0;
  const months =
    (current.getFullYear() - first.getFullYear()) * 12 +
    current.getMonth() -
    first.getMonth();
  const period =
    task.repeatType === "MONTHLY"
      ? 1
      : task.repeatType === "QUARTERLY"
        ? 3
        : task.repeatType === "HALF_YEARLY"
          ? 6
          : 12;
  return current.getDate() === first.getDate() && months % period === 0;
}
export function urgentTask(task: Task, now = new Date()) {
  if (task.status === "COMPLETED") return false;
  const reminder = new Date(task.reminderDatetime).getTime();
  return (
    task.status === "TODAY" ||
    new Date(task.dueDate).getTime() < now.getTime() ||
    (reminder >= now.getTime() && reminder <= now.getTime() + 86400000)
  );
}
