const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  Module = require("node:module"),
  ts = require("typescript");
require.extensions[".ts"] = (m, p) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(p, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText,
    p,
  );
const original = Module._load,
  storage = new Map();
Module._load = function (name, ...args) {
  if (name === "./storage" || name === "../core/storage")
    return {
      readSecure: async (k) => storage.get(k) || null,
      writeSecure: async (k, v) =>
        v === null ? storage.delete(k) : storage.set(k, v),
    };
  return original.call(this, name, ...args);
};
const client = require("../src/core/client.ts"),
  registration = require("../src/services/patient-registration.ts"),
  ipd = require("../src/services/ipd.ts"),
  admission = require("../src/services/ipd-admission.ts"),
  paths = require("../src/config/ipd-api.ts").ipdPaths;
Module._load = original;
const session = {
  token: "registration-test",
  refreshToken: "refresh",
  expiry: Date.now() + 3600000,
  userId: "staff",
  clinicId: "clinic",
  zoneId: "Asia/Kolkata",
  branchId: "4",
  subscriptionDays: 30,
  verified: true,
};
const settings = { accessinfo: { cancel_admsn: true }, configurationMap: {} };
const places = {
  countryList: [{ id: 1, name: "India" }],
  stateList: [
    { id: 2, name: "Maharashtra", countryid: 1 },
    { id: 3, name: "Other state", countryid: 1 },
  ],
  cityList: [
    { id: 5, city: "Pune", stateid: "2" },
    { id: 6, city: "Other city", stateid: "3" },
  ],
};
const value = {
  firstName: "Synthetic",
  lastName: "Patient",
  dob: "1984-06-12",
  gender: "Female",
  mobile: "9000000000",
  address: "Synthetic address",
  country: "India",
  stateId: "2",
  cityId: "5",
  locationId: "4",
  payee: "Client",
  ageMode: "dob",
};
let requests = [],
  overrides;
test.beforeEach(async () => {
  await client.setSession({ ...session });
  requests = [];
  overrides = new Map([
    ["/smartcaremain/userinformation", { data: settings }],
    [paths.CLINICDETAILS + "clinic", { clinic_abbrivation_suffix: "C" }],
    [paths.COUNTRYSTATECITYLIST, places],
    [paths.INITIALLIST, { initial_list: [{ name: "Ms." }] }],
    [
      paths.DEPARTMENTLOCATION,
      [{ id: 4, name: "Main hospital", abrivation: "MAIN" }],
    ],
    [
      paths.REFERRALLIST,
      { refrencelist: [{ id: 8, name: "Dr Referral", reffered_type: 4 }] },
    ],
    [
      paths.THIRDPARTYLIST,
      {
        thirdpartytypelist: [{ id: 10, name: "Insurance" }],
        thirdpartylist: [
          {
            third_party_id: 11,
            company_name: "Synthetic insurer",
            third_party_type_id: 10,
          },
        ],
      },
    ],
    [paths.CHECKPATIENTBYMOBILE + "9000000000", { count: 0, patient_list: [] }],
    [paths.SAVEPATIENTDETAILS, 302],
  ]);
  global.fetch = async (url, options = {}) => {
    const path = new URL(url).pathname;
    const req = {
      path,
      options,
      body: options.body ? JSON.parse(options.body) : undefined,
    };
    requests.push(req);
    const val = overrides.get(path);
    if (val === undefined)
      throw Error("Unmocked registration endpoint: " + path);
    const result = typeof val === "function" ? await val(req) : val;
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
});
test.after(() => client.setSession(null));
test("blank or whitespace patient search never sends a list request", async () => {
  assert.deepEqual(await admission.searchAdmissionPatients(""), []);
  assert.deepEqual(await admission.searchAdmissionPatients("   "), []);
  assert.equal(requests.length, 0);
});
test("patient search trims the query, keeps branch/paging and rejects invalid pages", async () => {
  overrides.set(paths.MAINPATIENTLIST, [
    { patientid: 12, patientname: "Synthetic" },
  ]);
  const found = await admission.searchAdmissionPatients("  Synthetic ", 1);
  assert.equal(found[0].patientid, 12);
  assert.equal(requests[0].body.searchText, "Synthetic");
  assert.equal(requests[0].body.limit, "25,25");
  assert.equal(requests[0].body.branchid, 4);
  await assert.rejects(
    () => admission.searchAdmissionPatients("X", -1),
    /valid patient page/,
  );
});
test("third-party masters use source nested lists and third_party_id/company_name", async () => {
  const masters = await ipd.loadThirdPartyMasters();
  assert.equal(masters.parties[0].id, "11");
  assert.equal(masters.parties[0].name, "Synthetic insurer");
  assert.equal(masters.types[0].id, 10);
});
test("registration uses source names, location, DOB and exact payee keys", async () => {
  const result = await registration.registerPatient(value);
  const saved = requests.find((r) => r.path === paths.SAVEPATIENTDETAILS);
  assert.equal(saved.body.firstname, "SYNTHETIC");
  assert.equal(saved.body.fullname, "SYNTHETIC PATIENT");
  assert.equal(saved.body.branch_id, 4);
  assert.equal(saved.body.clinic_abrivation, "MAIN");
  assert.equal(saved.body.country, "India");
  assert.equal(saved.body.state, "Maharashtra");
  assert.equal(saved.body.city, "Pune");
  assert.equal(saved.body.date_of_birth, "1984-06-12");
  assert.equal(saved.body.third_party_name_id, 0);
  assert.equal(saved.body.primaryPatientId, 0);
  assert.equal(result.patient.patientid, "302");
  assert.equal(result.patient.contact_number, "9000000000");
});
test("registration validates source city-state relationships and demographic fields", async () => {
  const masters = await registration.loadRegistrationMasters();
  for (const change of [
    { cityId: "6" },
    { country: "Unknown" },
    { mobile: "123" },
    { dob: "2026-02-30" },
    { firstName: " " },
    { gender: "Unknown" },
    { address: "" },
    { email: "bad-mail" },
  ])
    assert.throws(() =>
      registration.registrationPayload({ ...value, ...change }, masters),
    );
  assert.ok(requests.every((r) => r.path !== paths.SAVEPATIENTDETAILS));
});
test("age calculation is visible-compatible, calendar-valid and rejects invalid years", () => {
  assert.equal(
    registration.registrationBirthDate(
      { ageMode: "age", ageYears: "42" },
      "2026-10-22",
    ),
    "1984-10-22",
  );
  assert.equal(
    registration.registrationBirthDate(
      { ageMode: "age", ageYears: "1" },
      "2024-02-29",
    ),
    "2023-02-28",
  );
  assert.throws(
    () =>
      registration.registrationBirthDate({ ageMode: "age", ageYears: "-1" }),
    /age/,
  );
});
test("configured mandatory referral, identity and postal code are enforced", async () => {
  overrides.set("/smartcaremain/userinformation", {
    data: {
      accessinfo: {
        mandatoryRefrence: true,
        req_document_upload: true,
        sclyte_mandatory_pincode: true,
      },
      configurationMap: {},
    },
  });
  const masters = await registration.loadRegistrationMasters();
  assert.throws(
    () => registration.registrationPayload(value, masters),
    /postal code/,
  );
  assert.throws(
    () =>
      registration.registrationPayload(
        { ...value, postcode: "411001" },
        masters,
      ),
    /identity/,
  );
  assert.throws(
    () =>
      registration.registrationPayload(
        { ...value, postcode: "411001", aadhaar: "123456789012" },
        masters,
      ),
    /referral/,
  );
  assert.equal(
    registration.registrationPayload(
      {
        ...value,
        postcode: "411001",
        aadhaar: "123456789012",
        referralId: "8",
      },
      masters,
    ).refrence_doctor_ids,
    8,
  );
});
test("matching existing patients cannot be silently duplicated", async () => {
  overrides.set(paths.CHECKPATIENTBYMOBILE + "9000000000", {
    count: 1,
    patient_list: [
      {
        patientid: 25,
        patientName: "SYNTHETIC PATIENT",
        dateofbirth: "12/06/1984",
        mainStatus: "Main",
      },
    ],
  });
  await assert.rejects(
    () => registration.registerPatient({ ...value, sharedMobile: "1" }),
    /matching patient is already/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SAVEPATIENTDETAILS));
});
test("a different family member requires explicit shared-mobile confirmation", async () => {
  overrides.set(paths.CHECKPATIENTBYMOBILE + "9000000000", {
    count: 1,
    patient_list: [
      { patientid: 25, patientName: "OTHER PATIENT", mainStatus: "Main" },
    ],
  });
  await assert.rejects(
    () => registration.registerPatient(value),
    /different family member/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SAVEPATIENTDETAILS));
  await registration.registerPatient({ ...value, sharedMobile: "1" });
  assert.equal(
    requests.find((r) => r.path === paths.SAVEPATIENTDETAILS).body
      .primaryPatientId,
    25,
  );
});
test("unsupported duplicate checks never allow patient registration", async () => {
  overrides.set(paths.CHECKPATIENTBYMOBILE + "9000000000", {
    message: "unknown",
  });
  await assert.rejects(
    () => registration.registerPatient(value),
    /not confirmed/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SAVEPATIENTDETAILS));
});
test("third-party registration uses company/type IDs from the current master", async () => {
  const masters = await registration.loadRegistrationMasters();
  const payload = registration.registrationPayload(
    {
      ...value,
      payee: "Third Party",
      thirdPartyTypeId: "10",
      thirdPartyId: "11",
      policyNo: "SYNTHETIC",
    },
    masters,
  );
  assert.equal(payload.third_party_type_id, 10);
  assert.equal(payload.third_party_name_id, 11);
  assert.equal(payload.third_party_policy_number, "SYNTHETIC");
  assert.throws(
    () =>
      registration.registrationPayload(
        {
          ...value,
          payee: "Third Party",
          thirdPartyTypeId: "999",
          thirdPartyId: "11",
        },
        masters,
      ),
    /third-party type/,
  );
});
test("zero or unknown server acknowledgement cannot report patient creation", async () => {
  overrides.set(paths.SAVEPATIENTDETAILS, 0);
  await assert.rejects(() => registration.registerPatient(value));
  overrides.set(paths.SAVEPATIENTDETAILS, {});
  await assert.rejects(
    () => registration.registerPatient(value),
    /did not confirm/,
  );
});
test("successful acknowledgement without identity never invents a patient/admission ID", async () => {
  overrides.set(paths.SAVEPATIENTDETAILS, { status_code: 200 });
  const result = await registration.registerPatient(value);
  assert.equal(result.confirmed, true);
  assert.equal(result.patient, null);
});
test("account switches during registration preflight prevent the final patient write", async () => {
  overrides.set(paths.CHECKPATIENTBYMOBILE + "9000000000", async () => {
    await client.setSession({
      ...session,
      userId: "other",
      token: "other-token",
    });
    return { count: 0, patient_list: [] };
  });
  await assert.rejects(() => registration.registerPatient(value));
  assert.ok(requests.every((r) => r.path !== paths.SAVEPATIENTDETAILS));
});
