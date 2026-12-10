const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");
require.extensions[".ts"] = (module, file) => {
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  module._compile(output.outputText, file);
};
const contracts = require("../src/core/contracts.ts");
const session = {
  token: "token",
  refreshToken: "refresh",
  expiry: Date.now() + 600000,
  userId: "staff1",
  clinicId: "clinic1",
  branchId: "2",
  zoneId: "Asia/Kolkata",
  subscriptionDays: 10,
  verified: true,
};
test("main and HR requests preserve distinct auth schemes and tenant headers", () => {
  const main = contracts.apiHeaders(session);
  assert.equal(main.Authorization, "SmartCare token");
  assert.equal(main.clinicid, "clinic1");
  const hr = contracts.apiHeaders(
    { ...session, clinicId: "clinic1_hrms" },
    true,
    "patient",
  );
  assert.equal(hr.Authorization, "Bearer token");
  assert.equal(hr.clinicid, "clinic1_hrms");
  assert.equal(hr.patientid, "patient");
  assert.equal(hr.branchId, "2");
  assert.equal(contracts.apiHeaders(session, true).clinicid, "clinic1_hrms");
});
test("normalizes Flutter login aliases without verifying provisional credentials", () => {
  const result = contracts.normalizeSession({
    accessToken: "SmartCare abc",
    UserId: "staff",
    clinicid: "hospital",
    branch_id: 3,
    expirytime: "2027-01-01 12:00:00",
    subscription_remaining_days: 30,
  });
  assert.equal(result.token, "abc");
  assert.equal(result.userId, "staff");
  assert.equal(result.branchId, "3");
  assert.equal(result.verified, false);
  assert.equal(result.subscriptionDays, 30);
});
test("reads nested and flattened list responses and rejects application-level failures", () => {
  assert.deepEqual(
    contracts.rows({ data: { dataList: [[{ id: 1 }], { id: 2 }] } }),
    [{ id: 1 }, { id: 2 }],
  );
  assert.throws(
    () =>
      contracts.assertSuccess({
        status_code: 400,
        error: { cause: "Wrong OTP" },
      }),
    /Wrong OTP/,
  );
  assert.throws(
    () => contracts.assertSuccess({ success: false, message: "Rejected" }),
    /Rejected/,
  );
  assert.throws(
    () => contracts.assertSuccess({ status: "FAILED" }),
    /Request failed/,
  );
});
test("credential encryption matches independent OpenSSL EVP_BytesToKey AES-256-CBC decryption", () => {
  const original = Module._load;
  const salt = Buffer.from("0102030405060708", "hex");
  Module._load = function (name, ...args) {
    if (name === "expo-crypto")
      return { getRandomBytes: () => Uint8Array.from(salt) };
    return original.call(this, name, ...args);
  };
  let encrypted;
  try {
    encrypted = require("../src/core/crypto.ts").encryptCredential("staff@123");
  } finally {
    Module._load = original;
  }
  const payload = Buffer.from(encrypted, "base64");
  assert.equal(payload.subarray(0, 8).toString(), "Salted__");
  assert.deepEqual(payload.subarray(8, 16), salt);
  const chunks = [];
  let previous = Buffer.alloc(0);
  while (Buffer.concat(chunks).length < 48) {
    previous = crypto
      .createHash("md5")
      .update(Buffer.concat([previous, Buffer.from("sclyte_security"), salt]))
      .digest();
    chunks.push(previous);
  }
  const derived = Buffer.concat(chunks),
    decipher = crypto.createDecipheriv(
      "aes-256-cbc",
      derived.subarray(0, 32),
      derived.subarray(32, 48),
    );
  const decoded = Buffer.concat([
    decipher.update(payload.subarray(16)),
    decipher.final(),
  ]).toString("utf8");
  assert.equal(decoded, "staff@123");
});
const memory = new Map();
let failWrite = false;
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === "./storage" && String(args[0]?.filename).endsWith("client.ts"))
    return {
      readSecure: async (key) => {
        assert.match(key, /^[A-Za-z0-9._-]+$/);
        return memory.get(key) ?? null;
      },
      writeSecure: async (key, value) => {
        assert.match(key, /^[A-Za-z0-9._-]+$/);
        if (failWrite) throw new Error("Keychain unavailable");
        if (value === null) memory.delete(key);
        else memory.set(key, value);
      },
    };
  return originalLoad.call(this, name, ...args);
};
const client = require("../src/core/client.ts");
Module._load = originalLoad;
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
test("provisional session cannot load protected data or persist as verified", async () => {
  await client.setSession({ ...session, verified: false });
  assert.equal(memory.has("smartbuddy_session"), false);
  await assert.rejects(
    client.request("https://test.invalid/protected"),
    /finish sign-in/,
  );
  await client.logout();
});
test("secure storage failure cannot grant verified access", async () => {
  failWrite = true;
  await assert.rejects(client.setSession(session), /Keychain/);
  assert.equal(client.getSession(), null);
  failWrite = false;
});
test("full user-information response is stored in secure chunks and cleared on logout", async () => {
  await client.setSession(session);
  const response = {
    data: {
      firstName: "Alan",
      configurationMap: { clinical: true },
      longValue: "é".repeat(1400),
    },
  };
  await client.setUserInformation(response);
  assert.deepEqual(client.getUserInformation(), response);
  const manifest = JSON.parse(
    memory.get("smartbuddy_user_information_manifest"),
  );
  assert.ok(manifest.chunks > 1);
  for (let index = 0; index < manifest.chunks; index++)
    assert.ok(
      memory.get("smartbuddy_user_information_" + manifest.id + "_" + index)
        .length <= 500,
    );
  await client.logout();
  assert.equal(client.getUserInformation(), null);
  assert.equal(memory.has("smartbuddy_user_information_manifest"), false);
  assert.equal(
    [...memory.keys()].some((key) =>
      key.startsWith("smartbuddy_user_information:"),
    ),
    false,
  );
});
test("parallel refreshes share one request and preserve verified session context", async () => {
  await client.setSession(session);
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return json({ data: { token: "next", expirytime: "2027-01-01T00:00:00" } });
  };
  const [first, second] = await Promise.all([
    client.refreshSession(),
    client.refreshSession(),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.token, "next");
  assert.equal(second.verified, true);
  assert.equal(second.clinicId, session.clinicId);
  await client.logout();
});
test("a refresh response arriving after logout cannot restore the old session", async () => {
  await client.setSession(session);
  let finish;
  global.fetch = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = client.refreshSession();
  await client.logout();
  finish(json({ data: { token: "late" } }));
  await assert.rejects(pending, /Session changed/);
  assert.equal(client.getSession(), null);
  assert.equal(memory.has("smartbuddy_session"), false);
});
test("401 refreshes once and replays the request with the new token", async () => {
  await client.setSession(session);
  let calls = 0;
  global.fetch = async (url, options) => {
    calls++;
    if (String(url).endsWith("/auth/refresh"))
      return json({ data: { token: "replacement" } });
    if (options.headers.Authorization === "SmartCare token")
      return json({ message: "Expired" }, 401);
    assert.equal(options.headers.Authorization, "SmartCare replacement");
    return json({ data: [{ id: 9 }] });
  };
  assert.deepEqual(await client.request("https://test.invalid/patients"), {
    data: [{ id: 9 }],
  });
  assert.equal(calls, 3);
  await client.logout();
});
test("HTTP exception list is confined to configured API hosts", () => {
  const { httpHosts } = require("../plugins/with-api-http");
  assert.deepEqual(
    httpHosts().sort(),
    ["103.159.239.222", "103.177.84.241"].sort(),
  );
  const keys = [
    "EXPO_PUBLIC_SMARTCARE_BASE_URL",
    "EXPO_PUBLIC_HR_BASE_URL",
    "EXPO_PUBLIC_SAM_BASE_URL",
  ];
  const previous = keys.map((key) => process.env[key]);
  keys.forEach((key) => {
    process.env[key] = "https://api.example.com";
  });
  try {
    assert.deepEqual(httpHosts(), []);
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});

Module._load = function (name, ...args) {
  if (name === "expo-crypto")
    return {
      getRandomBytes: (length) =>
        Uint8Array.from(
          Buffer.from("0102030405060708", "hex").subarray(0, length),
        ),
    };
  return originalLoad.call(this, name, ...args);
};
const auth = require("../src/services/auth.ts");
Module._load = originalLoad;
const dataService = require("../src/services/data.ts");
const eventService = require("../src/services/events.ts");
const contacts = require("../src/services/contact-verification.ts");
const hrReport = require("../src/features/hr/report.ts");
const account = (id, extra = {}) => ({
  ...session,
  userId: id,
  clinicId: id + "-clinic",
  token: id + "-token",
  refreshToken: id + "-refresh",
  ...extra,
});
function regression(name, execute) {
  test(name, async () => {
    const fetch = global.fetch;
    const fetchWithLogout = (url, ...args) =>
      String(url).endsWith("/security/auth/logout")
        ? Promise.resolve(json({}))
        : fetch(url, ...args);
    global.fetch = fetchWithLogout;
    await client.logout();
    try {
      await execute();
    } finally {
      global.fetch = fetchWithLogout;
      await client.logout();
      global.fetch = fetch;
    }
  });
}
regression("A01: a late valid OTP cannot replace a newer account", async () => {
  await client.setSession(account("a", { verified: false }));
  global.fetch = async () => json({ status_code: 200 });
  const challenge = await auth.sendOtp("email", "audit@example.invalid");
  let finish;
  global.fetch = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = auth.verifyOtp("123456", challenge);
  await client.logout();
  await client.setSession(account("b"));
  finish(json({ status_code: 200 }));
  await assert.rejects(pending, /Session changed/);
  assert.equal(client.getSession().userId, "b");
  assert.equal(JSON.parse(memory.get("smartbuddy_session")).userId, "b");
});
regression(
  "a late login result cannot replace a newer login attempt",
  async () => {
    let finish, started;
    const ready = new Promise((resolve) => {
      started = resolve;
    });
    global.fetch = () => {
      started();
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const pending = auth.login("a", "password");
    await ready;
    await client.setSession(account("b"));
    finish(
      json({
        data: {
          token: "a",
          userId: "a",
          clinicid: "a",
          subscription_remaining_days: 10,
        },
      }),
    );
    await assert.rejects(pending, /Session changed/);
    assert.equal(client.getSession().userId, "b");
  },
);
regression(
  "A02: late 401 does not replay an old operation under a newer account",
  async () => {
    await client.setSession(account("a"));
    let finish;
    const users = [];
    global.fetch = (url, options) => {
      users.push(options.headers.userid);
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const pending = client.request("https://test.invalid/clinical", {
      method: "POST",
      body: { patientId: "a-patient" },
    });
    await client.logout();
    await client.setSession(account("b"));
    finish(json({ message: "Expired" }, 401));
    await assert.rejects(pending, /Session changed/);
    assert.deepEqual(users, ["a"]);
    assert.equal(client.getSession().userId, "b");
  },
);
regression(
  "late successful reads are not delivered to a newer account",
  async () => {
    await client.setSession(account("a"));
    let finish;
    global.fetch = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const pending = client.request("https://test.invalid/patients");
    await client.setSession(account("b"));
    finish(json({ data: [{ id: "a-patient" }] }));
    await assert.rejects(pending, /Session changed/);
  },
);
regression(
  "a new account does not join the old account's refresh flight",
  async () => {
    await client.setSession(account("a"));
    let finish;
    global.fetch = (url, options) =>
      JSON.parse(options.body).refreshToken === "a-refresh"
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(json({ data: { token: "b-new", expiresIn: 3600 } }));
    const old = client.refreshSession();
    await client.setSession(account("b"));
    const next = await client.refreshSession();
    assert.equal(next.userId, "b");
    assert.equal(next.token, "b-new");
    finish(json({ data: { token: "a-late" } }));
    await assert.rejects(old, /Session changed/);
    assert.equal(client.getSession().token, "b-new");
  },
);
for (const channel of ["mobile", "email"])
  for (const action of ["send", "verify"]) {
    regression(
      "A03: " +
        channel +
        " " +
        action +
        " retry retains tenant headers without Authorization",
      async () => {
        await client.setSession(account("a"));
        const headers = [];
        global.fetch = async (url, options) => {
          headers.push(options.headers);
          return headers.length === 1
            ? json({}, 403)
            : json({ status_code: 200 });
        };
        await contacts.contactVerification(
          channel,
          action,
          channel === "mobile" ? "9000000000" : "audit@example.invalid",
          "123456",
        );
        assert.equal(headers.length, 2);
        assert.equal(headers[1].Authorization, undefined);
        for (const key of ["clinicid", "userid", "zoneid", "branchId"])
          assert.equal(headers[1][key], headers[0][key]);
      },
    );
  }
regression(
  "contact retries stop when the originating account changes",
  async () => {
    await client.setSession(account("a"));
    let finish,
      calls = 0;
    global.fetch = () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const pending = contacts.contactVerification(
      "mobile",
      "send",
      "9000000000",
    );
    await client.setSession(account("b"));
    finish(json({}, 403));
    await assert.rejects(pending, /Session changed/);
    assert.equal(calls, 1);
  },
);
regression(
  "A04: HR employee identity comes from the full user-information response",
  async () => {
    await client.setSession(account("a"));
    const urls = [];
    global.fetch = async (url) => {
      urls.push(String(url));
      return json({
        data: {
          id: 2137,
          firstName: "Alan",
          lastName: "Walker",
          userId: "111000",
          empId: "4cba8077-b033-46b8-832a-7091c4461d0d",
          configurationMap: { clinical: true },
        },
      });
    };
    const identity = await dataService.resolveStaffEmployeeIdentity();
    assert.equal(urls.length, 1);
    assert.ok(urls[0].endsWith("/userinformation"));
    assert.equal(identity.empId, "4cba8077-b033-46b8-832a-7091c4461d0d");
    assert.equal(client.getSession().empId, identity.empId);
    assert.equal(
      client.getUserInformation().data.configurationMap.clinical,
      true,
    );
  },
);
regression(
  "HR endpoints consistently send the user-information empId",
  async () => {
    await client.setSession(account("a"));
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({
        url: String(url),
        body: options.body ? JSON.parse(options.body) : null,
      });
      if (String(url).endsWith("/userinformation"))
        return json({
          data: {
            empId: "4cba8077-b033-46b8-832a-7091c4461d0d",
            firstName: "Alan",
            configurationMap: {},
          },
        });
      return json({ data: [] });
    };
    await dataService.loadStaffDashboard();
    await dataService.loadTodayAttendance();
    await dataService.loadStaffPunchHistory();
    await dataService.loadStaffLeaveBalances();
    await dataService.loadStaffLeaveRequests();
    await dataService.loadStaffMonthlyRoster(2026, 11);
    await dataService.loadStaffAssignedHolidays();
    await dataService.loadStaffWeeklyOff();
    await dataService.loadStaffPayrollSlips();
    await dataService.loadPayslipDetails("2026-10");
    await dataService.loadStaffProfile();
    await dataService.loadHr("profile");
    await dataService.loadHr("attendance");
    await dataService.loadHr("shifts");
    await dataService.loadHr("balance");
    await dataService.loadHr("leaves");
    await dataService.loadHr("holidays");
    await dataService.loadHr("payroll");
    await eventService.fetchHolidays();
    await dataService.submitPunch({ direction: "IN" });
    await dataService.submitPunch({ direction: "OUT" });
    await dataService.submitLeaveApplication({
      leaveNameId: 1,
      fromDate: "2026-11-06",
      toDate: "2026-11-06",
      contactDetails: "9000000000",
    });
    const expected = "4cba8077-b033-46b8-832a-7091c4461d0d";
    for (const call of calls.slice(1)) {
      const url = new URL(call.url);
      if (
        url.pathname.endsWith("/check-in") ||
        url.pathname.endsWith("/check-out") ||
        url.pathname.endsWith("/leave/apply")
      ) {
        assert.equal(call.body.empId, expected, call.url);
        if (url.pathname.endsWith("/leave/apply"))
          assert.equal(call.body.contactDetails, "9000000000");
      } else assert.equal(url.searchParams.get("empId"), expected, call.url);
    }
  },
);
test("staff response aliases and nested attendance/profile fields map to HR models", () => {
  assert.deepEqual(
    contracts.rows({
      data: { punchHistoryList: [{ check_in_time: "09:15" }] },
    }),
    [{ check_in_time: "09:15" }],
  );
  assert.deepEqual(
    dataService.normalizeStaffAttendance({
      data: {
        todayStatus: {
          attendanceStatus: "CHECKED IN",
          check_in_time: "09:15",
          workingHours: "03:30",
        },
      },
    }),
    {
      punchedIn: true,
      punchedOut: false,
      inTime: "09:15",
      outTime: "",
      totalWorkingHours: "03:30",
      status: "CHECKED IN",
    },
  );
  assert.equal(
    dataService.normalizeStaffAttendance([
      { status: "COMPLETED", punchOutTime: "18:00" },
    ]).punchedOut,
    true,
  );
  assert.equal(
    dataService.normalizeStaffProfile({
      data: {
        employeeProfile: { first_name: "Alan", department_name: "Care" },
      },
    }).first_name,
    "Alan",
  );
});
test("My HR printable reports include mapped rows and escape or omit sensitive values", () => {
  const html = hrReport.buildHrReportHtml(
    "Payroll & Attendance",
    [
      {
        title: "Payroll <summary>",
        items: [
          {
            monthYear: "2026-10",
            netSalary: 42000,
            nested: { component: "Basic & Allowance" },
            accessToken: "must-not-print",
            faceImageBase64: "must-not-print",
          },
        ],
      },
    ],
    "Alan Walker",
    "4cba8077-b033-46b8-832a-7091c4461d0d",
    new Date("2026-11-05T12:00:00Z"),
  );
  assert.match(html, /Payroll &amp; Attendance/);
  assert.match(html, /Payroll &lt;summary&gt;/);
  assert.match(html, /Basic &amp; Allowance/);
  assert.match(html, /42,?000|42000/);
  assert.doesNotMatch(html, /must-not-print|accessToken|faceImageBase64/);
});
regression(
  "A05: monthly staff roster uses the linked employee UUID",
  async () => {
    const empId = "4cba8077-b033-46b8-832a-7091c4461d0d";
    for (const role of ["nurse", "doctor", "HR", "admin", ""]) {
      await client.setSession(account("a", { empId, jobTitle: role }));
      const urls = [];
      global.fetch = async (url, options) => {
        urls.push(String(url));
        if (String(url).endsWith("/userinformation"))
          return json({ data: { empId, jobtitle: role } });
        return json({ data: [] });
      };
      await dataService.roster();
      assert.equal(urls.length, 2);
      assert.ok(urls[1].includes("/hr/staff/roster/monthly?empId=" + empId));
    }
  },
);
regression("employee lookup takes empId from user-information without roster scans", async () => {
  await client.setSession(account("a", { jobTitle: "nurse" }));
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    return json({
      data: { empId: "4cba8077-b033-46b8-832a-7091c4461d0d", employeeCode: "CODE-A" },
    });
  };
  assert.equal(
    await dataService.resolveEmployee(),
    "4cba8077-b033-46b8-832a-7091c4461d0d",
  );
  assert.deepEqual(urls, [
    require("../src/config/api").endpoints.user,
  ]);
});
regression(
  "A06: relative expiry prevents repeated refreshes after renewal",
  async () => {
    await client.setSession(account("a", { expiry: Date.now() - 1000 }));
    let calls = 0;
    global.fetch = async (url) => {
      if (String(url).endsWith("/auth/refresh")) {
        calls++;
        return json({ data: { token: "next", expiresIn: 3600 } });
      }
      return json({ data: [] });
    };
    await client.refreshSession();
    await client.request("https://test.invalid/data");
    assert.equal(calls, 1);
    assert.ok(client.getSession().expiry > Date.now() + 3500000);
  },
);
test("employee and staff identifiers normalize into one persisted session", () => {
  const session = contracts.normalizeSession({
    employeeId: "emp-41",
    staff_id: "staff-41",
    employeeCode: "CODE-41",
  });
  assert.equal(session.empId, "emp-41");
  assert.equal(session.staffId, "staff-41");
  assert.equal(session.empCode, "CODE-41");
});
test("global identity falls back to employee ID only when no staff ID is supplied", async () => {
  await client.setSession(account("a", { empId: "emp-a" }));
  assert.deepEqual(client.getEmployeeIdentity(), {
    empId: "emp-a",
    staffId: "emp-a",
    empCode: "",
  });
});
test("absolute numeric expiry and malformed lifetimes are handled explicitly", () => {
  const seconds = Math.floor(Date.now() / 1000) + 3600;
  assert.equal(
    contracts.normalizeSession({ expiresAt: seconds }).expiry,
    seconds * 1000,
  );
  assert.throws(
    () => contracts.normalizeSession({ expiresIn: "bad" }),
    /Invalid token/,
  );
  assert.throws(
    () => contracts.normalizeSession({ expiryTime: "not-a-date" }),
    /Invalid token/,
  );
});
regression("A07: password reset rejects HTTP-200 business errors", async () => {
  global.fetch = async () =>
    json({
      success: "false",
      status: "FALSE",
      error: "Test rejection",
      message: "Password was not changed",
    });
  await assert.rejects(
    auth.resetPassword("updatePassword", {}),
    /Password was not changed/,
  );
});
test("A07: nested failure and string flags are rejected; valid empty errors are accepted", () => {
  for (const value of [
    { success: "false" },
    { status: "FALSE" },
    { error: "Rejected" },
    { data: { success: false } },
  ])
    assert.throws(() => contracts.assertSuccess(value));
  for (const value of [
    { success: true, error: "" },
    { error: null },
    { error: {} },
    { data: [] },
  ])
    assert.doesNotThrow(() => contracts.assertSuccess(value));
});
test("A08: incompatible nonempty list data is an error rather than No records", () => {
  assert.throws(
    () => contracts.rows({ data: { unsupportedEnvelope: [{ id: 1 }] } }),
    /unsupported list format/,
  );
  assert.throws(() => contracts.rows({ data: ["bad"] }), /invalid list item/);
  assert.deepEqual(contracts.rows({ data: [] }), []);
  assert.deepEqual(contracts.rows({ result: [{ id: 1 }] }), [{ id: 1 }]);
});
regression(
  "A09: offline restoration preserves refresh credentials and permits retry",
  async () => {
    await client.setSession(account("a", { expiry: Date.now() - 1000 }));
    global.fetch = async () => {
      throw new TypeError("Offline");
    };
    await assert.rejects(client.restoreSession(), /Cannot connect/);
    assert.ok(memory.has("smartbuddy_session"));
    assert.equal(client.getSession().userId, "a");
    global.fetch = async () =>
      json({ data: { token: "reconnected", expiresIn: 3600 } });
    await client.restoreSession();
    assert.equal(client.getSession().token, "reconnected");
  },
);
regression("confirmed revoked refresh credentials are cleared", async () => {
  await client.setSession(account("a", { expiry: Date.now() - 1000 }));
  global.fetch = async () => json({ message: "Revoked" }, 401);
  await client.restoreSession();
  assert.equal(client.getSession(), null);
  assert.equal(memory.has("smartbuddy_session"), false);
});
regression(
  "temporary refresh failure on a protected request retains the session",
  async () => {
    await client.setSession(account("a", { expiry: Date.now() - 1000 }));
    global.fetch = async () => {
      throw new TypeError("Offline");
    };
    await assert.rejects(
      client.request("https://test.invalid/data"),
      /Cannot connect/,
    );
    assert.ok(memory.has("smartbuddy_session"));
  },
);
test("leave year-cycle selection supports dates, Indian FY labels and ambiguity", () => {
  const day = new Date(2026, 9, 19);
  assert.equal(
    dataService.currentYearCycle([{ id: 4, name: "FY 2026-27" }], day),
    4,
  );
  assert.equal(
    dataService.currentYearCycle(
      [{ yearId: 5, fromDate: "2026-01-01", toDate: "2026-12-31" }],
      day,
    ),
    5,
  );
  assert.equal(
    dataService.currentYearCycle([{ id: 6, status: "ACTIVE" }], day),
    6,
  );
  assert.throws(
    () =>
      dataService.currentYearCycle(
        [
          { id: 4, name: "FY 2026-27" },
          { id: 5, name: "FY 2026-27" },
        ],
        day,
      ),
    /Multiple/,
  );
});
regression("leave balance uses the user-information employee UUID", async () => {
  const empId = "4cba8077-b033-46b8-832a-7091c4461d0d";
  await client.setSession(account("a", { empId }));
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).endsWith("/userinformation"))
      return json({ data: { empId } });
    return json({ data: [] });
  };
  await dataService.loadStaffLeaveBalances();
  assert.equal(urls.length, 2);
  assert.ok(urls[1].endsWith("/hr/staff/leave/balance?empId=" + empId));
});

regression(
  "an HTTP-200 revoked-refresh envelope clears the session",
  async () => {
    await client.setSession(account("a", { expiry: Date.now() - 1000 }));
    global.fetch = async () => json({ status_code: 401, message: "Revoked" });
    await client.restoreSession();
    assert.equal(client.getSession(), null);
  },
);
test("domain record status zero is not mistaken for a nested API error", () => {
  assert.doesNotThrow(() =>
    contracts.assertSuccess({
      data: { id: 1, status: 0, name: "Historical record" },
    }),
  );
});
regression(
  "clinical notes validate admission context before sending",
  async () => {
    await client.setSession(account("a"));
    let calls = 0;
    global.fetch = async () => {
      calls++;
      return json({ status_code: 200 });
    };
    await assert.rejects(
      dataService.saveNote({ patientid: "p", admissionid: "3" }, "Note", 1),
      /admission date/,
    );
    await assert.rejects(
      dataService.saveNote(
        { patientid: "p", admissionid: "3", admissiondate: "2026-10-01" },
        "Note",
        0,
      ),
      /valid admission day/,
    );
    assert.equal(calls, 0);
  },
);
regression("clinical notes reject ambiguous empty save responses", async () => {
  await client.setSession(account("a"));
  global.fetch = async () => json({});
  await assert.rejects(
    dataService.saveNote(
      { patientid: "p", admissionid: "3", admissiondate: "2026-10-01" },
      "Note",
      2,
    ),
    /did not confirm/,
  );
});
regression(
  "double submissions do not create duplicate clinical writes",
  async () => {
    await client.setSession(account("a"));
    let finish,
      calls = 0;
    global.fetch = () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const patient = {
      patientid: "p",
      admissionid: "3",
      admissiondate: "2026-10-01",
    };
    const pending = dataService.saveNote(patient, "Note", 2);
    await assert.rejects(
      dataService.saveNote(patient, "Note", 2),
      /already in progress/,
    );
    finish(json({ status_code: 200 }));
    await pending;
    assert.equal(calls, 1);
  },
);
regression(
  "vitals use server master IDs and preserve patient/tenant/date context",
  async () => {
    await client.setSession(account("a"));
    let body;
    global.fetch = async (url, options) => {
      body = JSON.parse(options.body);
      return json({ success: true });
    };
    await dataService.saveVitals(
      { patientid: "p", admissionid: "3" },
      [
        { id: 13, name: "SpO2", unit: "%" },
        { id: 1, name: "Temperature" },
      ],
      { 13: "98", 1: "98.6", 999: "99" },
      new Date(2026, 9, 19, 9, 5),
    );
    assert.deepEqual(
      body.map((row) => row.vitalMasterId),
      [13, 1],
    );
    assert.equal(body[1].finding, "98.6");
    assert.equal(body[0].date, "2026-10-19");
    assert.equal(body[0].time, "09:05");
    assert.equal(body[0].patientId, "p");
    assert.equal(body[0].addmissionId, "3");
    assert.equal(body[0].clinicId, "a-clinic");
  },
);
regression(
  "vital validation blocks malformed and duplicate-master submissions",
  async () => {
    await client.setSession(account("a"));
    let calls = 0;
    global.fetch = async () => {
      calls++;
      return json({ status_code: 200 });
    };
    const patient = { patientid: "p", admissionid: "3" };
    for (const input of ["bad", "1,000", "98,6"]) {
      await assert.rejects(
        dataService.saveVitals(patient, [{ id: 1 }], { 1: input }),
        /valid numbers/,
      );
    }
    await assert.rejects(
      dataService.saveVitals(patient, [{ id: 1 }, { id: 1 }], { 1: "98" }),
      /duplicate/,
    );
    assert.equal(calls, 0);
  },
);
test("native HTTP configuration keeps release scoped and adds explicit debug hosts", () => {
  const plugin = require("../plugins/with-api-http");
  const release = plugin.networkSecurityXml(plugin.httpHosts());
  assert.ok(release.includes('base-config cleartextTrafficPermitted="false"'));
  assert.ok(release.includes("103.159.239.222"));
  assert.ok(!release.includes("10.0.2.2"));
  const debug = plugin.networkSecurityXml([
    ...plugin.httpHosts(),
    ...plugin.developmentHosts(),
  ]);
  assert.ok(debug.includes("10.0.2.2"));
  assert.ok(debug.includes("127.0.0.1"));
});

regression(
  "account replacement gates protected access while persistence is pending",
  async () => {
    await client.setSession(account("a"));
    const replacing = client.setSession(account("b"));
    assert.equal(client.getSession(), null);
    await assert.rejects(
      client.request("https://test.invalid/data"),
      /finish sign-in/,
    );
    await replacing;
    assert.equal(client.getSession().userId, "b");
  },
);

regression(
  "password-reset steps require explicit server confirmation",
  async () => {
    for (const step of ["sendEmailOTP", "verifyOTP", "updatePassword"]) {
      global.fetch = async () => json({});
      await assert.rejects(
        auth.resetPassword(step, { userId: "audit" }),
        /did not confirm/,
      );
      global.fetch = async () => json({ status_code: 200 });
      await assert.doesNotReject(auth.resetPassword(step, { userId: "audit" }));
    }
  },
);

for (const channel of ["email", "mobile"]) {
  regression(
    "Dart login OTP: " +
      channel +
      " uses the selected destination and endpoint before persisting login",
    async () => {
      await client.setSession(account("a", { verified: false }));
      const calls = [];
      global.fetch = async (url, options) => {
        calls.push({
          url: String(url),
          body: JSON.parse(options.body),
          headers: options.headers,
        });
        return json(
          { status_code: channel === "email" ? 200 : 201 },
          channel === "email" ? 200 : 201,
        );
      };
      const challenge = await auth.sendOtp(
        channel,
        channel === "email" ? " audit@example.invalid " : "+91 (90000) 00000",
      );
      assert.equal(client.getSession().verified, false);
      assert.equal(memory.has("smartbuddy_session"), false);
      await assert.rejects(
        client.request("https://test.invalid/patients"),
        /finish sign-in verification/,
      );
      await auth.verifyOtp("123456", challenge);
      assert.equal(client.getSession().verified, true);
      assert.equal(JSON.parse(memory.get("smartbuddy_session")).userId, "a");
      const { endpoints } = require("../src/config/api");
      assert.equal(
        calls[0].url,
        channel === "email" ? endpoints.emailSend : endpoints.mobileSend,
      );
      assert.equal(
        calls[1].url,
        channel === "email" ? endpoints.emailVerify : endpoints.mobileVerify,
      );
      assert.deepEqual(
        calls[0].body,
        channel === "email"
          ? { userId: "a", emailId: "audit@example.invalid" }
          : { userId: "a", mobile: "9000000000" },
      );
      assert.deepEqual(
        calls[1].body,
        channel === "email"
          ? { userId: "a", email: "audit@example.invalid", userOtp: "123456" }
          : { userId: "a", mobile: "9000000000", userOtp: "123456" },
      );
      assert.equal(calls[0].headers.clinicid, "a-clinic");
      assert.equal(calls[1].headers.Authorization, "SmartCare a-token");
    },
  );
  regression(
    "Dart login OTP: " +
      channel +
      " rejection never verifies provisional credentials",
    async () => {
      await client.setSession(account("a", { verified: false }));
      global.fetch = async () => json({ status_code: 200 });
      const challenge = await auth.sendOtp(
        channel,
        channel === "email" ? "audit@example.invalid" : "9000000000",
      );
      for (const result of [
        { status_code: 400, error: { cause: "Wrong OTP" } },
        { success: false, message: "Wrong OTP" },
        { status_code: 200, message: "Invalid OTP" },
        { message: "Invalid OTP", data: { status_code: 200 } },
        {},
        false,
      ]) {
        global.fetch = async () => json(result);
        await assert.rejects(auth.verifyOtp("123456", challenge));
        assert.equal(client.getSession().verified, false);
        assert.equal(memory.has("smartbuddy_session"), false);
      }
    },
  );
}
regression(
  "login OTP validates channel, contact, code and sent challenge before any verification request",
  async () => {
    await client.setSession(account("a", { verified: false }));
    let calls = 0;
    global.fetch = async () => {
      calls++;
      return json({ status_code: 200 });
    };
    await assert.rejects(
      auth.sendOtp("both", "audit@example.invalid"),
      /Choose Email or Mobile/,
    );
    await assert.rejects(auth.sendOtp("email", "bad-email"), /valid email/);
    await assert.rejects(auth.sendOtp("mobile", "12345"), /10-digit/);
    await assert.rejects(
      auth.verifyOtp("123456", {
        channel: "email",
        contact: "audit@example.invalid",
      }),
      /Send a new OTP/,
    );
    assert.equal(calls, 0);
    const challenge = await auth.sendOtp("mobile", "9000000000");
    await assert.rejects(auth.verifyOtp("12345x", challenge), /6-digit/);
    assert.equal(calls, 1);
  },
);
regression(
  "changing the selected channel retires the previous login challenge",
  async () => {
    await client.setSession(account("a", { verified: false }));
    let calls = 0;
    global.fetch = async () => {
      calls++;
      return json({ status_code: 200 });
    };
    const email = await auth.sendOtp("email", "audit@example.invalid");
    const mobile = await auth.sendOtp("mobile", "9000000000");
    await assert.rejects(auth.verifyOtp("123456", email), /Send a new OTP/);
    assert.equal(calls, 2);
    await auth.verifyOtp("123456", mobile);
    assert.equal(client.getSession().verified, true);
  },
);
regression(
  "cancelling or changing an OTP form blocks an in-flight successful verification",
  async () => {
    await client.setSession(account("a", { verified: false }));
    global.fetch = async () => json({ status_code: 200 });
    const challenge = await auth.sendOtp("email", "audit@example.invalid");
    let finish;
    global.fetch = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const pending = auth.verifyOtp("123456", challenge);
    auth.invalidateOtpChallenge(challenge);
    finish(json({ status_code: 200 }));
    await assert.rejects(pending, /Send a new OTP/);
    assert.equal(client.getSession().verified, false);
    assert.equal(memory.has("smartbuddy_session"), false);
  },
);
regression(
  "late OTP send cannot overwrite another account's active challenge",
  async () => {
    await client.setSession(account("a", { verified: false }));
    let finish;
    global.fetch = (url, options) =>
      JSON.parse(options.body).userId === "a"
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(json({ status_code: 200 }));
    const old = auth.sendOtp("email", "a@example.invalid");
    await client.setSession(account("b", { verified: false }));
    const current = await auth.sendOtp("mobile", "9000000000");
    finish(json({ status_code: 200 }));
    await assert.rejects(old, /Session changed/);
    await auth.verifyOtp("123456", current);
    assert.equal(client.getSession().userId, "b");
    assert.equal(client.getSession().verified, true);
  },
);
regression(
  "repeated OTP send and verification taps issue one request each",
  async () => {
    await client.setSession(account("a", { verified: false }));
    let calls = 0,
      finish;
    global.fetch = () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    const pending = auth.sendOtp("email", "audit@example.invalid");
    await assert.rejects(
      auth.sendOtp("email", "audit@example.invalid"),
      /already in progress/,
    );
    assert.equal(calls, 1);
    finish(json({ status_code: 200 }));
    const challenge = await pending;
    const verification = auth.verifyOtp("123456", challenge);
    await assert.rejects(
      auth.verifyOtp("123456", challenge),
      /already in progress/,
    );
    assert.equal(calls, 2);
    finish(json({ status_code: 200 }));
    await verification;
  },
);
regression(
  "failed resend preserves the previously sent code's verification context",
  async () => {
    await client.setSession(account("a", { verified: false }));
    global.fetch = async () => json({ status_code: 200 });
    const challenge = await auth.sendOtp("email", "audit@example.invalid");
    global.fetch = async () =>
      json({ status_code: 429, message: "Try later" }, 429);
    await assert.rejects(
      auth.sendOtp("email", "audit@example.invalid"),
      /Try later/,
    );
    global.fetch = async () => json({ status_code: 200 });
    await auth.verifyOtp("123456", challenge);
    assert.equal(client.getSession().verified, true);
  },
);
regression(
  "Dart OTP positive message acknowledgements remain compatible without a status field",
  async () => {
    await client.setSession(account("a", { verified: false }));
    global.fetch = async () => json({ message: "OTP sent successfully" });
    const challenge = await auth.sendOtp("email", "audit@example.invalid");
    global.fetch = async () => json({ message: "OTP verified successfully" });
    await auth.verifyOtp("123456", challenge);
    assert.equal(client.getSession().verified, true);
  },
);
