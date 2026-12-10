const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  Module = require("node:module"),
  ts = require("typescript");
require.extensions[".ts"] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText,
    file,
  );
const memory = new Map(),
  original = Module._load;
Module._load = function (name, ...args) {
  if (name === "./storage" || name === "../core/storage")
    return {
      readSecure: async (key) => memory.get(key) || null,
      writeSecure: async (key, value) => {
        if (value === null) memory.delete(key);
        else memory.set(key, value);
      },
    };
  return original.call(this, name, ...args);
};
const client = require("../src/core/client.ts"),
  tasks = require("../src/services/tasks.ts"),
  model = require("../src/features/tasks/model.ts");
Module._load = original;
const session = {
  token: "task-token",
  refreshToken: "refresh",
  expiry: Date.now() + 3600000,
  userId: "task-user",
  clinicId: "task-clinic",
  branchId: "4",
  zoneId: "Asia/Kolkata",
  subscriptionDays: 30,
  verified: true,
};
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
const sample = (fields = {}) =>
  model.normalizeTask({
    id: 71,
    taskName: "Review handover",
    discription: "Keep original details",
    taskCategoryId: 8,
    taskSubCategoryId: 9,
    categoryName: "Clinical",
    priority: "HIGH",
    dueDate: model.localTimestamp(),
    assignedTo: "Nurse Mira",
    assignedBy: "Supervisor",
    ...fields,
  });
const draft = () => ({
  ...model.taskDraft(sample()),
  title: "New handover",
  categoryId: 8,
  subCategoryId: 9,
});
test("task parser supports active Dart list envelopes without interpreting category IDs as task IDs", () => {
  for (const envelope of [
    [{ taskId: 71 }],
    { data: { list: [{ taskId: 71 }] } },
    { data: { content: [{ taskId: 71 }] } },
    { tasks: [{ taskId: 71 }] },
    { taskId: 71 },
  ])
    assert.equal(model.taskRows(envelope)[0].taskId, 71);
  assert.deepEqual(model.taskRows({ data: [] }), []);
  assert.throws(() => model.taskRows({ message: "Unexpected" }), /unsupported/);
  assert.equal(
    model.normalizeTask({ taskCategoryId: 71, taskName: "No ID" }).id,
    0,
  );
});
test("normalizes Dart spelling, assignment, comments and recurrence fields", () => {
  const value = sample({
    repeatType: "HALF_YEARLY",
    comments: [{ comment: "Update" }],
    dueDate: "2026-10-21T09:30:00",
  });
  assert.equal(value.description, "Keep original details");
  assert.equal(value.repeatInterval, 6);
  assert.equal(value.comments[0].comment, "Update");
  assert.equal(value.assignedTo, "Nurse Mira");
  assert.equal(value.id, 71);
});
test("task create and edit retain local date/time and use Dart discription payload", () => {
  const value = {
    ...draft(),
    dueDate: "2026-10-21T23:45",
    assignedTo: "Nurse Mira",
  };
  const payload = model.taskPayload(value, undefined, new Date(2026, 9, 21));
  assert.equal(payload.dueDate, "2026-10-21T23:45:00");
  assert.equal(payload.status, "TODAY");
  assert.equal(payload.discription, value.description);
  assert.equal(payload.description, undefined);
  assert.equal(payload.roleGroupName, "Admin");
  assert.equal(
    model.taskPayload(value, sample({ status: "COMPLETED" })).status,
    "COMPLETED",
  );
  assert.equal(
    model.pendingStatus("2026-10-22T00:00:00", new Date(2026, 9, 21)),
    "UPCOMING",
  );
});
test("all Flutter repeat options map to exact type/unit/interval contracts", () => {
  for (const [repeatType, unit, interval] of [
    ["DAILY", "DAY", 1],
    ["WEEKLY", "WEEK", 1],
    ["MONTHLY", "MONTH", 1],
    ["QUARTERLY", "MONTH", 3],
    ["HALF_YEARLY", "MONTH", 6],
    ["YEARLY", "YEAR", 1],
    ["CUSTOM", "DAY", 11],
  ]) {
    const payload = model.taskPayload({
      ...draft(),
      repeatType,
      repeatInterval: "11",
    });
    assert.equal(payload.repeatType, repeatType);
    assert.equal(payload.repeatUnit, unit);
    assert.equal(payload.repeatInterval, interval);
  }
});
test("editing can explicitly remove recurrence, assignee, reminder and subcategory", () => {
  const existing = sample({
    repeatType: "DAILY",
    reminderDatetime: "2026-10-21T08:00:00",
    repeatEndDate: "2027-10-21T08:00:00",
  });
  const value = model.taskPayload(
    {
      ...model.taskDraft(existing),
      repeatType: "NEVER",
      assignedTo: "",
      reminderDatetime: "",
      repeatEndDate: "",
      subCategoryId: 0,
    },
    existing,
  );
  for (const key of [
    "assignedTo",
    "reminderDatetime",
    "repeatEndDate",
    "repeatUnit",
    "repeatInterval",
    "taskSubCategoryId",
  ])
    assert.equal(value[key], null);
  assert.equal(value.repeatType, "NEVER");
});
test("invalid or impossible dates and schedules cannot produce save payloads", () => {
  for (const dueDate of [
    "2026-02-30T10:00",
    "2026-13-01T10:00",
    "2026-10-21T24:00",
    "bad",
  ])
    assert.throws(() => model.taskPayload({ ...draft(), dueDate }), /date|Due/);
  assert.doesNotThrow(() => model.validateTimestamp("2028-02-29T00:00", "Due"));
  for (const changes of [
    { title: " " },
    { categoryId: 0 },
    { subCategoryId: -1 },
    { priority: "URGENT" },
    { repeatType: "CUSTOM", repeatInterval: "2.5" },
    { repeatType: "CUSTOM", repeatInterval: "0" },
  ])
    assert.throws(() => model.taskPayload({ ...draft(), ...changes }));
  assert.throws(
    () =>
      model.taskPayload({
        ...draft(),
        dueDate: "2026-10-21T10:00",
        reminderDatetime: "2026-10-21T10:01",
      }),
    /Reminder/,
  );
  assert.throws(
    () =>
      model.taskPayload({
        ...draft(),
        dueDate: "2026-10-21T10:00",
        repeatType: "DAILY",
        repeatEndDate: "2026-10-20T10:00",
      }),
    /Repeat end/,
  );
});
test("recurring comments respect scheduled dates, intervals, end dates and completion", () => {
  const base = sample({ dueDate: "2026-10-21T09:00:00", repeatType: "WEEKLY" });
  assert.equal(model.commentAllowed(base, new Date(2026, 9, 21)), true);
  assert.equal(model.commentAllowed(base, new Date(2026, 9, 22)), false);
  assert.equal(
    model.commentAllowed(
      { ...base, repeatType: "CUSTOM", repeatInterval: 3 },
      new Date(2026, 9, 24),
    ),
    true,
  );
  assert.equal(
    model.commentAllowed(
      { ...base, repeatType: "QUARTERLY" },
      new Date(2027, 0, 21),
    ),
    true,
  );
  assert.equal(
    model.commentAllowed(
      { ...base, repeatType: "HALF_YEARLY" },
      new Date(2027, 0, 21),
    ),
    false,
  );
  assert.equal(
    model.commentAllowed(
      { ...base, repeatEndDate: "2026-10-22T10:00:00" },
      new Date(2026, 9, 28),
    ),
    false,
  );
  assert.equal(
    model.commentAllowed(
      { ...base, status: "COMPLETED" },
      new Date(2026, 9, 21),
    ),
    false,
  );
});
test("task create uses POST save, exact names and main-clinic auth; accepts server 201", async () => {
  await client.setSession(session);
  let call;
  global.fetch = async (url, options) => {
    call = { url: String(url), ...options };
    return json({ status_code: 201, data: { id: 72 } }, 201);
  };
  await tasks.saveTask({ ...draft(), assignedBy: "" });
  assert.ok(call.url.endsWith("/master/task/master/save"));
  assert.equal(call.method, "POST");
  const body = JSON.parse(call.body);
  assert.equal(body.taskCategoryId, 8);
  assert.equal(body.taskSubCategoryId, 9);
  assert.equal(body.assignedTo, "Nurse Mira");
  assert.equal(body.assignedBy, "task-user");
  assert.equal(body.discription, "Keep original details");
  assert.equal(call.headers.Authorization, "SmartCare task-token");
  assert.equal(call.headers.clinicid, "task-clinic");
  assert.equal(call.headers.branchId, "4");
});
test("edit uses PUT update with real task ID and no category ID substitution", async () => {
  await client.setSession(session);
  let body;
  global.fetch = async (url, options) => {
    assert.ok(String(url).endsWith("/master/task/master/update"));
    assert.equal(options.method, "PUT");
    body = JSON.parse(options.body);
    return json({ status_code: 200 });
  };
  await tasks.saveTask({ ...draft(), title: "Edited" }, sample());
  assert.equal(body.id, 71);
  assert.equal(body.taskCategoryId, 8);
  assert.equal(body.taskName, "Edited");
});
test("complete and reopen preserve task content, assignment, category and repeat metadata", async () => {
  await client.setSession(session);
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push(JSON.parse(options.body));
    return json({ success: true });
  };
  const task = sample({
    repeatType: "QUARTERLY",
    repeatEndDate: "2030-01-01T00:00:00",
    reminderDatetime: "2026-10-21T08:00:00",
  });
  await tasks.setTaskCompleted(task, true);
  await tasks.setTaskCompleted({ ...task, status: "COMPLETED" }, false);
  assert.equal(calls[0].status, "COMPLETED");
  assert.equal(calls[1].status, model.pendingStatus(task.dueDate));
  for (const body of calls) {
    assert.equal(body.taskName, task.title);
    assert.equal(body.discription, task.description);
    assert.equal(body.assignedTo, task.assignedTo);
    assert.equal(body.taskCategoryId, 8);
    assert.equal(body.repeatInterval, 3);
    assert.equal(body.repeatUnit, "MONTH");
  }
});
test("comments use PUT update and preserve task fields with optional location", async () => {
  await client.setSession(session);
  let body;
  global.fetch = async (url, options) => {
    body = JSON.parse(options.body);
    assert.equal(options.method, "PUT");
    return json({ status_code: 200 });
  };
  await tasks.addTaskComment(sample(), "  Handover done  ", {
    locationName: "Ward A",
    latitude: 19.07,
    longitude: 72.87,
  });
  assert.equal(body.comment, "Handover done");
  assert.equal(body.id, 71);
  assert.equal(body.taskName, "Review handover");
  assert.equal(body.discription, "Keep original details");
  assert.equal(body.locationName, "Ward A");
  assert.equal(body.latitude, 19.07);
  assert.equal(body.longitude, 72.87);
  let count = 0;
  global.fetch = async () => {
    count++;
    return json({ success: true });
  };
  for (const [task, comment, location] of [
    [sample(), " ", undefined],
    [sample({ status: "COMPLETED" }), "x", undefined],
    [sample(), "x", { locationName: "Invalid", latitude: 100, longitude: 0 }],
    [{ ...sample(), id: 0 }, "x", undefined],
  ])
    await assert.rejects(tasks.addTaskComment(task, comment, location));
  assert.equal(count, 0);
});
test("history uses dd-MM-yyyy path and rejects malformed dates before network", async () => {
  await client.setSession(session);
  let url;
  global.fetch = async (value) => {
    url = String(value);
    return json({ data: { list: [{ id: 71, status: "COMPLETED" }] } });
  };
  assert.equal((await tasks.fetchTaskHistory(71, "2026-10-21")).length, 1);
  assert.ok(url.endsWith("/master/task/master/history/71/21-10-2026"));
  await assert.rejects(tasks.fetchTaskHistory(71, "2026-02-30"));
  await assert.rejects(tasks.fetchTaskHistory(0, "2026-10-21"));
});
test("category, subcategory and clinic-user lookup response forms match Dart", async () => {
  await client.setSession(session);
  global.fetch = async (url) =>
    String(url).endsWith("/category/master/getAll")
      ? json({
          data: {
            list: [
              {
                id: 8,
                name: "Clinical",
                subCategories: [{ id: 9, name: "Ward" }],
              },
              { id: 10, name: "Inactive", isActive: false },
            ],
          },
        })
      : String(url).endsWith("/subcategory/master/getAll")
        ? json({
            data: [{ id: 11, subCategoryName: "General", masterCategoryId: 8 }],
          })
        : json({
            data: [
              {
                userlist: [{ id: 34, username: "Nurse Mira", userid: "mira" }],
              },
            ],
          });
  const value = await tasks.fetchTaskLookups();
  assert.equal(value.categories.length, 2);
  assert.equal(value.categories[1].active, false);
  assert.equal(value.subCategories.length, 2);
  assert.equal(value.subCategories.find((s) => s.id === 9).categoryId, 8);
  assert.deepEqual(value.users, [{ name: "Nurse Mira", userId: "mira" }]);
});
test("category and subcategory writes preserve active Dart field contracts", async () => {
  await client.setSession(session);
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({
      url: String(url),
      body: JSON.parse(options.body),
      method: options.method,
    });
    return json({ status_code: 201 });
  };
  await tasks.saveTaskCategory(" New Category ", " Description ");
  await tasks.saveTaskSubCategory(" Ward ", 8);
  assert.deepEqual(calls[0].body, {
    name: "New Category",
    description: "Description",
    code: "NEW_CATEGORY",
    isActive: true,
  });
  assert.ok(calls[0].url.endsWith("/master/category/master/save"));
  assert.deepEqual(calls[1].body, {
    subCategoryName: "Ward",
    categoryId: 8,
    masterCategoryId: 8,
    category_id: 8,
  });
  assert.equal(calls[1].method, "POST");
});
test("workspace deduplicates assigned tasks and reports partial permission failures", async () => {
  await client.setSession(session);
  global.fetch = async (url) =>
    String(url).endsWith("/fetch/UPCOMING")
      ? json({ message: "Forbidden" }, 403)
      : String(url).endsWith("/fetch/COMPLETED")
        ? json({ data: [] })
        : json({
            data: {
              list: [
                {
                  id: 71,
                  taskName: "One task",
                  dueDate: model.localTimestamp(),
                },
              ],
            },
          });
  const result = await tasks.loadTaskWorkspace();
  assert.equal(result.tasks.length, 1);
  assert.deepEqual(result.assignedIds, [71]);
  assert.match(result.errors[0], /UPCOMING/);
  global.fetch = async () => json({ message: "Offline" }, 503);
  await assert.rejects(tasks.loadTaskWorkspace(), /Offline/);
});
test("404 task/history lists are empty and malformed responses remain visible failures", async () => {
  await client.setSession(session);
  global.fetch = async () => json({ message: "No records" }, 404);
  assert.deepEqual(await tasks.fetchTaskStatus("TODAY"), []);
  global.fetch = async () => json({ message: "Unknown shape" });
  await assert.rejects(tasks.fetchTaskStatus("TODAY"), /unsupported/);
});
test("failed saves and unacknowledged responses never report task success", async () => {
  await client.setSession(session);
  for (const value of [
    { success: false, message: "Rejected" },
    { status_code: 400, message: "Invalid task" },
    {},
  ]) {
    global.fetch = async () => json(value);
    await assert.rejects(tasks.saveTask(draft()));
  }
});
test("duplicate task mutations issue only one request until completion", async () => {
  await client.setSession(session);
  let resolve,
    count = 0;
  global.fetch = async () => {
    count++;
    return new Promise((done) => {
      resolve = done;
    });
  };
  const first = tasks.setTaskCompleted(sample(), true);
  await assert.rejects(
    tasks.addTaskComment(sample(), "Duplicate"),
    /already in progress/,
  );
  assert.equal(count, 1);
  resolve(json({ status_code: 200 }));
  await first;
});
test("late responses from another account cannot return task success", async () => {
  await client.setSession(session);
  let resolve;
  global.fetch = async () =>
    new Promise((done) => {
      resolve = done;
    });
  const promise = tasks.saveTask(draft());
  await client.setSession({ ...session, userId: "other" });
  resolve(json({ status_code: 200 }));
  await assert.rejects(promise, /session|account|sign.in/i);
});
test("provisional sessions cannot list, create or comment on protected tasks", async () => {
  await client.setSession({ ...session, verified: false });
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return json({ status_code: 200, data: [] });
  };
  await assert.rejects(tasks.fetchTaskStatus("TODAY"), /verification/);
  await assert.rejects(tasks.saveTask(draft()), /sign in/);
  await assert.rejects(
    tasks.addTaskComment(sample(), "Protected"),
    /verification/,
  );
  assert.equal(calls, 0);
});
test("starred task IDs persist separately per clinic, branch and user", async () => {
  await client.setSession(session);
  await tasks.saveTaskStars([71, 71, -1, 72]);
  assert.deepEqual(await tasks.loadTaskStars(), [71, 72]);
  for (const change of [
    { clinicId: "other" },
    { branchId: "9" },
    { userId: "other" },
  ]) {
    await client.setSession({ ...session, ...change });
    assert.deepEqual(await tasks.loadTaskStars(), []);
  }
  await client.setSession(session);
  assert.deepEqual(await tasks.loadTaskStars(), [71, 72]);
});

test("switching away from custom repeat ignores hidden interval and old end date", () => {
  const existing = sample({
    repeatType: "CUSTOM",
    repeatInterval: 2,
    repeatEndDate: "2026-10-20T10:00:00",
  });
  const value = {
    ...model.taskDraft(existing),
    dueDate: "2026-10-21T10:00",
    repeatType: "NEVER",
  };
  assert.equal(model.taskPayload(value, existing).repeatEndDate, null);
  assert.equal(
    model.taskPayload(
      {
        ...value,
        repeatType: "DAILY",
        repeatEndDate: "",
        repeatInterval: "bad",
      },
      existing,
    ).repeatInterval,
    1,
  );
});
