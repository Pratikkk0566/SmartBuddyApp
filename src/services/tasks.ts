import { endpoints, hosts } from "../config/api";
import {
  request,
  ApiError,
  getSession,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import { confirmedMutation } from "../core/mutations";
import { record, text, type RecordData } from "../core/contracts";
import { readSecure, writeSecure } from "../core/storage";
import {
  taskRows,
  normalizeTask,
  taskStatuses,
  taskPayload,
  pendingStatus,
  commentAllowed,
  type Task,
  type TaskStatus,
  type TaskDraft,
  type Category,
  type SubCategory,
} from "../features/tasks/model";
const base = hosts.main;
function validId(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new Error("A valid task ID is required.");
}
async function list(url: string) {
  try {
    return taskRows(await request(url));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
}
export async function fetchTaskStatus(status: TaskStatus) {
  if (!taskStatuses.includes(status))
    throw new Error("Choose a valid task status.");
  return (await list(endpoints.tasks + "/" + status)).map((row) =>
    normalizeTask(row, status),
  );
}
export async function fetchAssignedTasks() {
  return (await list(base + "/master/task/master/myTasks")).map((row) =>
    normalizeTask(
      row,
      pendingStatus(
        text(
          row,
          "dueDate",
          "taskDate",
          "reminderDatetime",
          "createdDate",
          "date",
        ),
      ),
    ),
  );
}
export async function loadTaskWorkspace() {
  const generation = getSessionGeneration();
  const labels = [...taskStatuses, "Assigned to me"];
  const result = await Promise.allSettled([
    ...taskStatuses.map(fetchTaskStatus),
    fetchAssignedTasks(),
  ]);
  assertSessionGeneration(generation);
  const errors: string[] = [],
    groups: Task[][] = [];
  result.forEach((item, i) => {
    if (item.status === "fulfilled") groups[i] = item.value;
    else {
      groups[i] = [];
      errors.push(
        labels[i] +
          ": " +
          (item.reason instanceof Error
            ? item.reason.message
            : "Unable to load"),
      );
    }
  });
  if (errors.length === result.length) throw new Error(errors.join("\n"));
  const byId = new Map<number, Task>();
  const withoutIds: Task[] = [];
  groups.forEach((group) =>
    group.forEach((task) => {
      if (task.id > 0) {
        if (!byId.has(task.id)) byId.set(task.id, task);
      } else withoutIds.push(task);
    }),
  );
  return {
    tasks: [...byId.values(), ...withoutIds],
    assignedIds: groups[3].map((task) => task.id).filter((id) => id > 0),
    errors,
  };
}
export async function findTask(id: number) {
  validId(id);
  const workspace = await loadTaskWorkspace();
  const task = workspace.tasks.find((item) => item.id === id);
  if (!task)
    throw new Error(
      workspace.errors.length
        ? "Task could not be loaded. " + workspace.errors.join(" ")
        : "Task not found or you no longer have access.",
    );
  return task;
}
export async function fetchTaskLookups() {
  const generation = getSessionGeneration();
  const result = await Promise.allSettled([
    request(base + "/master/category/master/getAll"),
    request(base + "/master/subcategory/master/getAll"),
    request(base + "/smartcaremain/clinic/userlist"),
  ]);
  assertSessionGeneration(generation);
  const names = ["Categories", "Subcategories", "Assignees"];
  const errors = result.flatMap((r, i) =>
    r.status === "rejected"
      ? [
          names[i] +
            ": " +
            (r.reason instanceof Error ? r.reason.message : "Unable to load"),
        ]
      : [],
  );
  const extract = (i: number) =>
    result[i].status === "fulfilled" ? taskRows(result[i].value) : [];
  const categoryRows = extract(0);
  const categories: Category[] = categoryRows
    .map((row) => ({
      id: Number(row.id ?? row.categoryId) || 0,
      name: text(row, "name", "categoryName"),
      description: text(row, "description"),
      active: row.isActive !== false && row.active !== false,
    }))
    .filter((c) => c.id > 0 && !!c.name);
  const nestedSubs: RecordData[] = categoryRows.flatMap((row) =>
    Array.isArray(row.subCategories)
      ? row.subCategories.map((item) => ({
          ...record(item),
          categoryId: record(item).categoryId ?? row.id ?? row.categoryId,
        }))
      : [],
  );
  const subCategories: SubCategory[] = [...extract(1), ...nestedSubs]
    .map((row) => ({
      id: Number(row.id ?? row.subCategoryId) || 0,
      name: text(row, "name", "subCategoryName"),
      categoryId:
        Number(row.categoryId ?? row.category_id ?? row.masterCategoryId) || 0,
    }))
    .filter(
      (s, i, all) =>
        s.id > 0 && !!s.name && all.findIndex((item) => item.id === s.id) === i,
    );
  // The Dart assignment dialog submits username, not the numeric user ID.
  const users = extract(2)
    .map((row) => ({
      name: text(row, "username", "name", "userName", "fullName"),
      userId: text(row, "userid", "userId"),
    }))
    .filter(
      (u, i, all) =>
        !!u.name && all.findIndex((other) => other.name === u.name) === i,
    );
  return { categories, subCategories, users, errors };
}
export async function saveTask(draft: TaskDraft, existing?: Task) {
  const generation = getSessionGeneration(),
    session = getSession();
  if (!session?.verified) throw new Error("Please sign in again.");
  const body = taskPayload(
    { ...draft, assignedBy: draft.assignedBy || session.userId },
    existing,
  );
  const value = await confirmedMutation(
    existing ? "task:" + existing.id : "task:create",
    () =>
      request(base + "/master/task/master/" + (existing ? "update" : "save"), {
        method: existing ? "PUT" : "POST",
        body,
      }),
  );
  assertSessionGeneration(generation);
  return value;
}
export async function setTaskCompleted(task: Task, completed: boolean) {
  validId(task.id);
  const body = {
    id: task.id,
    taskName: task.title,
    discription: task.description,
    priority: task.priority,
    roleGroupName: task.roleGroupName,
    status: completed ? "COMPLETED" : pendingStatus(task.dueDate),
    ...(task.categoryId ? { taskCategoryId: task.categoryId } : {}),
    ...(task.subCategoryId ? { taskSubCategoryId: task.subCategoryId } : {}),
    ...(task.dueDate ? { dueDate: task.dueDate } : {}),
    ...(task.reminderDatetime
      ? { reminderDatetime: task.reminderDatetime }
      : {}),
    ...(task.repeatType !== "NEVER"
      ? {
          repeatType: task.repeatType,
          repeatInterval: task.repeatInterval,
          repeatUnit:
            task.repeatUnit ||
            (task.repeatType === "WEEKLY"
              ? "WEEK"
              : task.repeatType === "YEARLY"
                ? "YEAR"
                : ["MONTHLY", "QUARTERLY", "HALF_YEARLY"].includes(
                      task.repeatType,
                    )
                  ? "MONTH"
                  : "DAY"),
        }
      : {}),
    ...(task.repeatEndDate ? { repeatEndDate: task.repeatEndDate } : {}),
    ...(task.assignedTo ? { assignedTo: task.assignedTo } : {}),
    ...(task.assignedBy ? { assignedBy: task.assignedBy } : {}),
  };
  return confirmedMutation("task:" + task.id, () =>
    request(endpoints.updateTask, { method: "PUT", body }),
  );
}
export async function fetchTaskHistory(id: number, date: string) {
  validId(id);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    new Date(date + "T12:00:00").toISOString().slice(0, 10) !== date
  )
    throw new Error("Choose a valid history date.");
  const [year, month, day] = date.split("-");
  return list(
    base +
      "/master/task/master/history/" +
      id +
      "/" +
      day +
      "-" +
      month +
      "-" +
      year,
  );
}
export type CommentLocation = {
  locationName: string;
  latitude?: number;
  longitude?: number;
};
export async function addTaskComment(
  task: Task,
  comment: string,
  location?: CommentLocation,
) {
  validId(task.id);
  if (!comment.trim()) throw new Error("Enter a comment.");
  if (!commentAllowed(task))
    throw new Error(
      "Comments are available on an active occurrence of an incomplete task.",
    );
  if (
    location &&
    (location.latitude !== undefined || location.longitude !== undefined) &&
    (!Number.isFinite(location.latitude) ||
      !Number.isFinite(location.longitude) ||
      Math.abs(location.latitude!) > 90 ||
      Math.abs(location.longitude!) > 180)
  )
    throw new Error("Location coordinates are invalid.");
  const body = {
    id: task.id,
    status: task.status,
    taskName: task.title,
    discription: task.description,
    ...(task.categoryId ? { taskCategoryId: task.categoryId } : {}),
    priority: task.priority,
    comment: comment.trim(),
    ...(location?.locationName.trim()
      ? { locationName: location.locationName.trim() }
      : {}),
    ...(location?.latitude !== undefined
      ? { latitude: location.latitude, longitude: location.longitude }
      : {}),
  };
  return confirmedMutation("task:" + task.id, () =>
    request(endpoints.updateTask, { method: "PUT", body }),
  );
}
export async function saveTaskCategory(name: string, description = "") {
  if (!name.trim()) throw new Error("Enter a category name.");
  return confirmedMutation("task-category:create", () =>
    request(base + "/master/category/master/save", {
      method: "POST",
      body: {
        name: name.trim(),
        description: description.trim(),
        code: name.trim().toUpperCase().replace(/ /g, "_"),
        isActive: true,
      },
    }),
  );
}
export async function saveTaskSubCategory(name: string, categoryId: number) {
  if (!name.trim() || !Number.isSafeInteger(categoryId) || categoryId <= 0)
    throw new Error("Choose a category and enter a subcategory name.");
  return confirmedMutation("task-subcategory:create", () =>
    request(base + "/master/subcategory/master/save", {
      method: "POST",
      body: {
        subCategoryName: name.trim(),
        categoryId,
        masterCategoryId: categoryId,
        category_id: categoryId,
      },
    }),
  );
}
function favoritesKey() {
  const session = getSession();
  if (!session?.verified) throw new Error("Please sign in again.");
  return (
    "smartbuddy_tasks_" +
    Array.from(
      JSON.stringify([session.clinicId, session.branchId, session.userId]),
    )
      .map((char) => char.codePointAt(0)!.toString(16))
      .join("_")
  );
}
export async function loadTaskStars() {
  const generation = getSessionGeneration(),
    value = await readSecure(favoritesKey());
  assertSessionGeneration(generation);
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed)
      ? (parsed.filter(
          (id: unknown) =>
            typeof id === "number" && Number.isSafeInteger(id) && id > 0,
        ) as number[])
      : [];
  } catch {
    return [];
  }
}
export async function saveTaskStars(ids: number[]) {
  const generation = getSessionGeneration();
  const clean = [
    ...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0)),
  ];
  if (clean.length > 200) throw new Error("You can star up to 200 tasks.");
  await writeSecure(favoritesKey(), JSON.stringify(clean));
  assertSessionGeneration(generation);
}
