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
  store = new Map();
Module._load = function (name, ...args) {
  if (name === "./storage" || name === "../core/storage")
    return {
      readSecure: async (k) => store.get(k) || null,
      writeSecure: async (k, v) =>
        v === null ? store.delete(k) : store.set(k, v),
    };
  return original.call(this, name, ...args);
};
const client = require("../src/core/client.ts"),
  api = require("../src/services/ipd.ts"),
  orders = require("../src/services/ipd-orders.ts"),
  admission = require("../src/services/ipd-admission.ts"),
  assistant = require("../src/features/ipd/assistant-model.ts"),
  clinical = require("../src/features/clinical/model.ts");
Module._load = original;
const patient = {
  patientid: "100",
  admissionid: "101",
  clientid: "100",
  patient_name: "Test Patient",
  bedid: 7,
  wardid: 2,
  bedname: "A7",
  wardname: "General",
  practitionerid: 9,
  practitioner_name: "Dr Test",
  conditionid: 3,
  dischargeId: 12,
  age: 42,
  gender: "Female",
};
const session = {
  token: "test-ipd",
  refreshToken: "refresh",
  expiry: Date.now() + 3600000,
  userId: "nurse",
  clinicId: "clinic",
  zoneId: "Asia/Kolkata",
  branchId: "4",
  subscriptionDays: 30,
  verified: true,
};
const settings = {
  accessinfo: {
    cancel_admsn: true,
    enable_disform_fill: true,
    enable_bill_clearence: true,
    ipd_addcharges_sclyte: true,
    package_access_sclyte: true,
  },
  configurationMap: {},
};
let requests = [],
  overrides = new Map(),
  steps;
function body(r) {
  return r.options.body ? JSON.parse(r.options.body) : undefined;
}
test.beforeEach(async () => {
  requests = [];
  overrides = new Map();
  steps = [1, 2, 3, 4].map((n) => ({
    stepid: n,
    status: "1",
    discharge_checklist_name_array: [
      { discharge_check_name_id_patient: n, status: "1" },
    ],
  }));
  await client.setSession({ ...session });
  global.fetch = async (url, options = {}) => {
    const path = new URL(url).pathname;
    const req = { path, options };
    requests.push(req);
    let value;
    if (overrides.has(path)) {
      const response = overrides.get(path);
      value = typeof response === "function" ? await response(req) : response;
    } else if (path.endsWith("/patient/all")) value = [patient];
    else if (path.includes("/branchwisewardlist/"))
      value = { wardlist: [{ id: 2, wardname: "General" }] };
    else if (path.includes("/availablebedinward/"))
      value = {
        bedlist: [{ id: 8, bedname: "B8", active: 0, isUnderMaintainance: 0 }],
      };
    else if (path.endsWith("/userinformation")) value = { data: settings };
    else if (path.includes("/clinic/details/clinicid/"))
      value = {
        clinic_abbrivation_suffix: "C",
        clinic_branch_abbrivation_suffix: "B",
      };
    else if (path.includes("/patientchecklist/")) value = steps;
    else if (path.endsWith("/getPackageIfExists")) value = {};
    else if (path.endsWith("/patientdata"))
      value = {
        patientid: "100",
        addmission_id: "101",
        discharge_id: 12,
        final_diagnosis_list: [{ id: 6, name: "Existing" }],
        untouched: "preserve",
        treatment_given_priscription: [{ id: 4 }],
        drug_on_discharge_priscription: [{ id: 5 }],
      };
    else if (
      path.includes("/isallreadyadmited/") ||
      path.includes("/checkbyidpid/")
    )
      value = 0;
    else value = { status_code: 200 };
    return new Response(JSON.stringify(value), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
});
test.after(async () => client.setSession(null));
test("common assistant parses vital/BP values and collection date without per-field microphone", () => {
  const f = clinical
    .measurementFields([
      { id: 1, name: "Temperature", unit: "F" },
      { id: 4, name: "Systolic BP" },
      { id: 5, name: "Diastolic BP" },
    ])
    .map((m) => ({
      key: m.id,
      label: m.label,
      format: "number",
      measurement: m,
    }));
  const r = assistant.parseAssistantFields(
    "temperature 98.6 BP one twenty over eighty",
    f,
  );
  assert.deepEqual(r.values, { 1: "98.6", 4: "120", 5: "80" });
  assert.deepEqual(r.issues, []);
});
test("assistant requires exact loaded master names and rejects ambiguous options", () => {
  const fields = [
    {
      key: "ward",
      label: "Ward",
      format: "select",
      options: [
        { value: "2", label: "General ward" },
        { value: "3", label: "ICU" },
      ],
    },
  ];
  assert.deepEqual(assistant.parseAssistantFields("Ward ICU", fields).values, {
    ward: "3",
  });
  assert.deepEqual(
    assistant.parseAssistantFields("Ward surgery", fields).values,
    {},
  );
  fields[0].options.push({ value: "4", label: "ICU" });
  assert.deepEqual(
    assistant.parseAssistantFields("Ward ICU", fields).values,
    {},
  );
});
test("assistant preserves free clinical narrative containing another field name", () => {
  const f = [
    { key: "day", label: "Admission day", aliases: ["day"], format: "number" },
    { key: "notes", label: "Notes", format: "text" },
  ];
  assert.deepEqual(
    assistant.parseAssistantFields("Notes patient stable for one day", f)
      .values,
    { notes: "patient stable for one day" },
  );
  assert.deepEqual(
    assistant.parseAssistantFields("Admission day two, Notes patient stable", f)
      .values,
    { day: "2", notes: "patient stable" },
  );
  assert.deepEqual(
    assistant.parseAssistantFields("patient observed for one day", f, "notes")
      .values,
    { notes: "patient observed for one day" },
  );
});
test("assistant rejects repeated/ambiguous numbers, supports date/time and selected-field dictation", () => {
  const f = [
    { key: "qty", label: "Quantity", format: "number" },
    { key: "date", label: "Visit date", format: "date" },
    { key: "time", label: "Visit time", format: "time" },
  ];
  assert.deepEqual(
    assistant.parseAssistantFields("Quantity two Quantity four", f).values,
    {},
  );
  assert.deepEqual(
    assistant.parseAssistantFields("Quantity two or four", f).values,
    {},
  );
  assert.equal(
    assistant.parseAssistantFields("twenty two October 2026", f, "date").values
      .date,
    "2026-10-22",
  );
  assert.equal(
    assistant.parseAssistantFields("nine oh five am", f, "time").values.time,
    "09:05",
  );
  assert.deepEqual(
    assistant.parseAssistantFields("Visit time nine am", f, "qty").values,
    {},
  );
});
test("assistant navigation recognizes supported sections without executing clinical actions", () => {
  assert.deepEqual(assistant.navigationCommand("open nursing care"), {
    section: "nursing",
    remainder: "",
  });
  assert.deepEqual(assistant.navigationCommand("open vitals temperature 98"), {
    section: "vitals",
    remainder: "temperature 98",
  });
  assert.equal(assistant.navigationCommand("delete patient"), null);
});
test("IPD board preserves real branch and filter payload", async () => {
  await api.loadIpdBoard("2", "Test", 0, true);
  assert.deepEqual(body(requests[0]), {
    branchid: 4,
    filterWardId: "2",
    searchText: "Test",
    patientFrom: 0,
    showTpPatient: true,
  });
  assert.equal(requests[0].options.headers.Authorization, "SmartCare test-ipd");
});
test("admission selection never guesses between patient episodes", async () => {
  overrides.set("/ipd/patient/all", [
    patient,
    { ...patient, admissionid: "102" },
  ]);
  await assert.rejects(
    () => api.loadAdmissionContext("100"),
    /could not be matched/,
  );
  assert.equal(
    (await api.loadAdmissionContext("100", "102")).admissionid,
    "102",
  );
  await assert.rejects(
    () => api.loadAdmissionContext("101", "102"),
    /could not be matched/,
  );
});
test("bed transfer rechecks availability and sends exact scoped fields", async () => {
  await api.shiftBed(
    patient,
    {
      wardId: "2",
      bedId: "8",
      date: "2026-10-22",
      time: "09:05",
      sms: "false",
    },
    { id: 2, wardname: "General" },
  );
  const req = requests.at(-1),
    v = body(req);
  assert.equal(req.path, "/ipd/common/shiftbed");
  assert.equal(v.patientid, "100");
  assert.equal(v.addmissionid, "101");
  assert.equal(v.shiftingTime, "09:05:00");
  assert.equal(v.bedid, 8);
  assert.equal(v.sms_on_bedchange, false);
});
test("occupied beds never trigger a transfer", async () => {
  overrides.set("/smartcaremain/clinic/availablebedinward/2", {
    bedlist: [{ id: 8, active: 1 }],
  });
  await assert.rejects(
    () =>
      api.shiftBed(
        patient,
        { wardId: "2", bedId: "8", date: "2026-10-22", time: "09:05" },
        { id: 2 },
      ),
    /no longer available/,
  );
  assert.ok(requests.every((r) => !r.path.endsWith("/shiftbed")));
});
test("nursing request uses actual categories, frequency and selected admission", async () => {
  await api.saveNursingRequest(
    patient,
    { days: "2", notes: "Observe" },
    { id: 1, name: "Observation" },
    { id: 2, taskname: "Reposition" },
    { id: 3, name: "1-1-1" },
  );
  const b = body(requests.at(-1));
  assert.equal(b.ipdid, 101);
  assert.equal(b.patientid, 100);
  assert.equal(b.nursing_child_list[0].frequency, "1-1-1");
  assert.equal(b.nursing_child_list[0].categoryid, 1);
  await assert.rejects(
    () =>
      api.saveNursingRequest(
        patient,
        { days: "1.5" },
        { id: 1 },
        { id: 2 },
        { id: 3 },
      ),
    /whole days/,
  );
});
test("nursing plans do not overwrite IDs from dictated values", async () => {
  await api.saveNursingPlan(patient, {
    diagnosis: "D",
    planning: "P",
    intervention: "I",
    patientId: "999",
  });
  const b = body(requests.at(-1));
  assert.equal(b.patientId, "100");
  assert.equal(b.addmissionId, "101");
  assert.equal(b.diagnosis, "D");
});
test("administration uses schedule row ID and dose number", async () => {
  const d = { id: 55, doseNumber: 2, flag: false },
    p = { dosage: "1-1-1", dosageList: [{ id: 54, doseNumber: 1 }, d] };
  await api.markDose(patient, p, d, false, "Given");
  assert.deepEqual(body(requests.at(-1)), {
    userId: "nurse",
    id: 55,
    flag: true,
    doseNumber: 2,
    remark: "Given",
  });
});
test("disabled or already given doses and unrelated schedule rows cannot be administered", async () => {
  const d = { id: 55, doseNumber: 1, flag: true };
  await assert.rejects(
    () => api.markDose(patient, { dosage: "1", dosageList: [d] }, d),
    /already completed/,
  );
  await assert.rejects(
    () =>
      api.markDose(
        patient,
        { dosage: "0", dosageList: [{ ...d, flag: false }] },
        { ...d, flag: false },
      ),
    /disabled/,
  );
  await assert.rejects(
    () => api.markDose(patient, { dosageList: [] }, d),
    /Reload/,
  );
});
test("stop prescription preserves backend misspelling and real user", async () => {
  await api.stopPrescription(patient, { priscriptionId: 41 });
  assert.deepEqual(body(requests.at(-1)), {
    removeUserId: "nurse",
    priscriptionId: 41,
  });
});
test("consultant request uses configured fees and patient bed context", async () => {
  await api.saveConsultant(
    patient,
    { date: "2026-10-22", time: "10:30" },
    { id: 10, fees: "450" },
  );
  const b = body(requests.at(-1));
  assert.equal(b.visitingCounsultantId, 10);
  assert.equal(b.visitBedId, 7);
  assert.equal(b.fees, 450);
  assert.equal(b.addmissionId, "101");
});
test("allergy and TAT payloads match source field spelling", async () => {
  await api.saveAllergy(patient, {
    allergyName: "Penicillin",
    date: "2026-10-22",
    time: "09:05",
    onSet: "Immediate",
    reaction: "Rash",
  });
  assert.equal(body(requests.at(-1)).ipdId, "101");
  assert.equal(body(requests.at(-1)).onSet, "Immediate");
  await api.saveAssessment(patient, {
    arrivalDate: "2026-10-22",
    arrivalTime: "09:00",
    startDate: "2026-10-22",
    startTime: "09:15",
    endDate: "2026-10-22",
    endTime: "09:30",
  });
  assert.equal(body(requests.at(-1)).assesmentStartTime, "2026-10-22 09:15:00");
});
test("TAT rejects reversed timestamps before network", async () => {
  await assert.rejects(
    () =>
      api.saveAssessment(patient, {
        arrivalDate: "2026-10-22",
        arrivalTime: "10:00",
        startDate: "2026-10-22",
        startTime: "09:15",
        endDate: "2026-10-22",
        endTime: "09:30",
      }),
    /chronological/,
  );
  assert.equal(requests.length, 0);
});
const medicine = {
  master: { id: 77, medicine_name: "Synthetic medicine", type: "TAB" },
  values: {
    dosage: "1-0-1",
    frequency: "Twice daily",
    days: "3",
    qty: "6",
    route: "ORAL",
    strength: "500mg",
    instructions: "After food",
  },
};
test("prescription batch requires real master, doctor, dosage, quantity and pharmacy", async () => {
  await orders.savePrescription(patient, [medicine], {
    locationId: "8",
    remark: "Synthetic",
    language: "English",
  });
  const b = body(requests.at(-1));
  assert.equal(b.admission_id, "101");
  assert.equal(b.patientid, "100");
  assert.equal(b.practitionerid, 9);
  assert.equal(b.request_from, 0);
  assert.equal(b.priscriptionmedicinelist[0].medicine_id, 77);
  assert.equal(b.priscriptionmedicinelist[0].dosage, "1-0-1");
  assert.equal(b.locationid, 8);
  assert.throws(
    () =>
      orders.prescriptionPayload(
        patient,
        [{ ...medicine, values: { ...medicine.values, dosage: "as needed" } }],
        { locationId: "8" },
      ),
    /explicit dosage/,
  );
});
test("investigation request retains parameter metadata and admission scope", () => {
  const p = orders.investigationPayload(patient, [
    {
      test: { id: 23, name: "CBC", reportType: 1 },
      parameters: [
        {
          parameterId: 50,
          parameterName: "Hb",
          unit: "g/dL",
          normalValue: "configured",
        },
      ],
      charge: 300,
      values: { urgent: "true", indications: "Test" },
    },
  ]);
  assert.equal(p.patientId, "100");
  assert.equal(p.testList[0].patient_ipd_admissionid, 101);
  assert.equal(p.testList[0].parameterlist[0].parameterid, 50);
  assert.equal(p.testList[0].parameterlist[0].normal_value, "configured");
  assert.equal(p.testList[0].urgent, 1);
  assert.throws(
    () => orders.investigationPayload(patient, []),
    /Add an investigation/,
  );
});
test("package application refuses existing packages and validates date range", async () => {
  overrides.set("/billing/patientpackage/getPackageIfExists", { id: 7 });
  await assert.rejects(
    () =>
      orders.applyPackage(
        patient,
        { id: 3, amount: 100, days: 1 },
        { from: "2026-10-22", to: "2026-10-23", time: "09:05" },
      ),
    /already applied/,
  );
  assert.ok(requests.every((r) => !r.path.endsWith("/patientpackage/apply")));
});
test("package payload uses source addmisionid spelling and configured prices", async () => {
  await orders.applyPackage(
    patient,
    { id: 3, name: "Test", amount: 100, days: 1, chargeTypeBased: true },
    { from: "2026-10-22", to: "2026-10-23", time: "09:05" },
  );
  const b = body(requests.at(-1));
  assert.equal(b.addmisionid, "101");
  assert.equal(b.amount, 100);
  assert.equal(b.apply_at_chargetype_level, true);
});
test("charge mutation carries stable transaction header through authenticated request", async () => {
  await orders.saveCharge(
    patient,
    { id: 13, name: "Test charge", amount: "150" },
    { id: 2, name: "Services" },
    { qty: "2", date: "2026-10-22", time: "09:05" },
    "12345678-1234-1234-1234-123456789abc",
  );
  const r = requests.at(-1);
  assert.equal(r.options.headers.txnId, "12345678-1234-1234-1234-123456789abc");
  assert.equal(body(r).childListDTO[0].qty, 2);
  assert.equal(body(r).childListDTO[0].chargeUnitPrice, 150);
});
test("discharge clearance cannot skip absent or pending earlier steps", async () => {
  steps = [{ stepid: 4, status: "0", discharge_checklist_name_array: [] }];
  await assert.rejects(() => api.completeDischargeStep(patient, 4), /earlier/);
  steps = [
    {
      stepid: 1,
      status: "0",
      discharge_checklist_name_array: [{ status: "0" }],
    },
  ];
  await assert.rejects(
    () => api.completeDischargeStep(patient, 1),
    /every checklist/,
  );
});
test("final discharge requires all four completed steps", async () => {
  steps[2].status = "0";
  await assert.rejects(() => api.completeDischarge(patient), /All four/);
  steps[2].status = "1";
  await api.completeDischarge(patient);
  const b = body(requests.at(-1));
  assert.equal(b.addmission_id, "101");
  assert.equal(b.bedid, 7);
  assert.equal(b.dischargeid, 12);
});
const dischargeMaster = {
  discharge_status_list: [
    { discharge_status_id: 1, dischargeStatusName: "Discharged" },
    { discharge_status_id: 2, dischargeStatusName: "LAMA" },
    { discharge_status_id: 3, dischargeStatusName: "Expired" },
  ],
  discharge_outcome_list: [
    { discharge_outcome_id: 1, ischarge_outcome_name: "Improved" },
  ],
};
test("discharge summary preserves untouched clinical fields and medication arrays", () => {
  const base = {
    patientid: "100",
    addmission_id: "101",
    discharge_id: 12,
    final_diagnosis_list: [{ id: 6 }],
    hospitalcourse: "Old",
    untouched: "preserve",
    treatment_given_priscription: [{ id: 4 }],
    drug_on_discharge_priscription: [{ id: 5 }],
  };
  const b = admission.dischargeSummaryPayload(
    patient,
    base,
    {
      date: "2026-10-22",
      time: "09:05",
      dischargeStatus: "1",
      dischargeOutcome: "1",
      hospitalcourse: "Observed",
      patientid: "999",
    },
    dischargeMaster,
    [{ id: 7 }],
  );
  assert.equal(b.patientid, "100");
  assert.equal(b.hospitalcourse, "Observed");
  assert.equal(b.untouched, "preserve");
  assert.deepEqual(b.drug_on_discharge_priscription, [{ id: 5 }]);
  assert.equal(b.diagnosis_ids[0].diagnosis_id, 7);
});
test("discharge requires diagnosis/outcome and relevant LAMA/death reason", () => {
  const v = {
    date: "2026-10-22",
    time: "09:05",
    dischargeStatus: "1",
    dischargeOutcome: "1",
  };
  assert.throws(
    () =>
      admission.dischargeSummaryPayload(
        patient,
        { discharge_id: 12 },
        v,
        dischargeMaster,
        [],
      ),
    /final diagnosis/,
  );
  assert.throws(
    () =>
      admission.dischargeSummaryPayload(
        patient,
        { discharge_id: 12 },
        { ...v, dischargeStatus: "2" },
        dischargeMaster,
        [{ id: 1 }],
      ),
    /LAMA/,
  );
  assert.throws(
    () =>
      admission.dischargeSummaryPayload(
        patient,
        { discharge_id: 12 },
        { ...v, dischargeStatus: "3" },
        dischargeMaster,
        [],
      ),
    /death/,
  );
});
test("admission cancellation checks permission and invoice absence before mutation", async () => {
  overrides.set("/billing/invoice/checkbyidpid/101", 1);
  await assert.rejects(
    () => admission.cancelAdmission(patient, "Duplicate"),
    /invoice exists/,
  );
  assert.ok(requests.every((r) => !r.path.endsWith("/cancleadmission")));
  overrides.set("/billing/invoice/checkbyidpid/101", 0);
  await admission.cancelAdmission(patient, "Duplicate");
  assert.equal(body(requests.at(-1)).remark, "Duplicate");
});
test("new admission blocks already-admitted patients before a bed write", async () => {
  overrides.set("/ipd/patient/isallreadyadmited/100", 1);
  await assert.rejects(
    () =>
      admission.admitPatient(
        patient,
        { date: "2026-10-22", time: "09:05", contact: "0000000000" },
        { id: 2 },
        { id: 9 },
      ),
    /already admitted/,
  );
  assert.ok(requests.every((r) => !r.path.endsWith("/patient/admit")));
});
test("new admission accepts explicit positive source admission-ID acknowledgements", async () => {
  overrides.set("/ipd/patient/admit", 2001);
  const r = await admission.admitPatient(
    patient,
    {
      date: "2026-10-22",
      time: "09:05",
      contact: "0000000000",
      wardId: "2",
      bedId: "8",
      payee: "Client",
    },
    { id: 2, wardname: "General" },
    { id: 9, practitionername: "Dr", specializationid: 2 },
  );
  assert.equal(r.id, 2001);
  const b = body(requests.at(-1));
  assert.equal(b.bedid, 8);
  assert.equal(b.patientid, "100");
  assert.equal(b.newadmisssion, 1);
  assert.equal(b.clinic_abbrivation_suffix, "C");
});
test("IPD writes reject duplicates and unconfirmed success", async () => {
  let release;
  overrides.set(
    "/ipd/common/shiftbed",
    () => new Promise((r) => (release = r)),
  );
  const first = api.ipdWrite("SHIFTIPDBED", patient, {});
  await new Promise((r) => setTimeout(r, 0));
  await assert.rejects(
    () => api.ipdWrite("SHIFTIPDBED", patient, {}),
    /already in progress/,
  );
  release({ status_code: 200 });
  await first;
  overrides.set("/ipd/common/shiftbed", {});
  await assert.rejects(
    () => api.ipdWrite("SHIFTIPDBED", patient, {}),
    /did not confirm/,
  );
});
test("late IPD responses cannot report success after account switching", async () => {
  let release;
  overrides.set(
    "/ipd/common/shiftbed",
    () => new Promise((r) => (release = r)),
  );
  const first = api.ipdWrite("SHIFTIPDBED", patient, {});
  await new Promise((r) => setTimeout(r, 0));
  await client.setSession({ ...session, userId: "other", token: "other" });
  release({ status_code: 200 });
  await assert.rejects(() => first, /Session changed/);
});
test("provisional accounts cannot fetch or mutate IPD data", async () => {
  await client.setSession({ ...session, verified: false });
  await assert.rejects(() => api.loadIpdBoard(), /sign in/);
  await assert.rejects(
    () => api.ipdWrite("SHIFTIPDBED", patient, {}),
    /sign in/,
  );
  assert.equal(requests.length, 0);
});
test("new admission route is inside the authenticated route group", () => {
  const layout = fs.readFileSync("src/app/_layout.tsx", "utf8");
  const group = layout.slice(
    layout.indexOf("guard={!!session?.verified}"),
    layout.lastIndexOf("</Stack.Protected>"),
  );
  assert.match(group, /name="ipd\/admit"/);
});

const extended = require("../src/services/ipd-extended.ts"),
  report = require("../src/features/ipd/report-model.ts"),
  paths = require("../src/config/ipd-api.ts").ipdPaths;
test("document upload preserves patient/admission/type metadata and rejects unsafe file input", () => {
  const file = {
    name: "synthetic.pdf",
    mimeType: "application/pdf",
    size: 3,
    dataUrl: "data:application/pdf;base64,QUJD",
  };
  const p = extended.documentPayload(patient, [file], {
    documentType: "Medical Record",
    description: "Synthetic",
  });
  assert.equal(p[0].patientId, "100");
  assert.equal(p[0].ipdOrOpd, "101");
  assert.equal(p[0].uploadby, "nurse");
  assert.throws(
    () =>
      extended.documentPayload(patient, [{ ...file, size: 3 * 1024 * 1024 }], {
        documentType: "Medical Record",
      }),
    /2 MB/,
  );
  assert.throws(
    () =>
      extended.documentPayload(patient, [file, file], {
        documentType: "Medical Record",
      }),
    /already added/,
  );
  assert.throws(
    () =>
      extended.documentPayload(patient, [{ ...file, mimeType: "text/html" }], {
        documentType: "Medical Record",
      }),
    /PDF/,
  );
});
test("reports escape clinical text and exclude credentials and document content", () => {
  const html = report.ipdReportHtml("Report <img src=x>", patient, [
    {
      title: "Notes",
      data: {
        notes: "<script>alert(1)</script> Observed",
        token: "SECRET_VALUE",
        fileDataUrl: "SECRET_FILE",
        items: [{ name: "A & B" }],
      },
    },
  ]);
  assert.doesNotMatch(html, /<script>|<img|SECRET_VALUE|SECRET_FILE/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /Admission 101/);
  assert.match(html, /<!DOCTYPE html>/);
});
test("Treatment Record print uses the web sheet sections and escapes clinical text", () => {
  const html = report.treatmentReportHtml(patient, {
    __from: "2026-10-29",
    __to: "2026-10-29",
    __recordLabel: "Select All",
    prescriptionTreatementGivenList: [
      {
        medicineName: "Dolo <650>",
        requestedQuantity: 1,
        dosage: "1-0-1",
        frequency: "After dinner",
        dosageList: [{ doseGivenTime: "10:00", userId: "nurse" }],
      },
    ],
    nursingTreatmentGivenList: [],
    investigationTreatementGivenList: [],
    consultantList: [],
    ipdBedLog: [],
    nursingPlanDTOs: [],
    dayToDayNotesList: [],
  });
  assert.match(html, /DAILY TREATMENT RECORD/);
  assert.match(html, /Medicine Care/);
  assert.match(html, /Transfer Advice/);
  assert.match(html, /Dolo &lt;650&gt;/);
  assert.match(html, /29\/10\/2026/);
});
test("OT booking rechecks room availability and preserves midnight end time", async () => {
  overrides.set(paths.CHECKOTSLOT, { data: true });
  overrides.set("/smartcaremain/userinformation", {
    data: { ...settings, id: 71 },
  });
  await extended.bookOt(
    patient,
    {
      date: "2026-10-22",
      start: "23:30",
      duration: "60",
      roomId: "3",
      departmentId: "4",
      kind: "0",
    },
    { procedureId: 55, procedureName: "Synthetic procedure" },
    { surgeonId: 9, surgeonName: "Synthetic surgeon" },
  );
  const b = body(requests.at(-1));
  assert.equal(b.ipdNo, "101");
  assert.equal(b.endTime, "00:30");
  assert.equal(b.bookedByUserid, 71);
  assert.equal(b.otProceduresList[0].procedureId, 55);
});
test("conflicting or unknown OT availability never creates a booking", async () => {
  overrides.set(paths.CHECKOTSLOT, { data: false });
  await assert.rejects(
    () =>
      extended.bookOt(
        patient,
        {
          date: "2026-10-22",
          start: "10:30",
          duration: "60",
          roomId: "3",
          departmentId: "4",
        },
        { procedureId: 55 },
        { surgeonId: 9 },
      ),
    /already booked/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SAVEOTRECORD));
});
test("OT duration and date validation occur before network", async () => {
  await assert.rejects(
    () =>
      extended.bookOt(
        patient,
        { date: "2026-10-22", start: "10:30", duration: "0", roomId: "3" },
        { procedureId: 55 },
        { surgeonId: 9 },
      ),
    /duration/,
  );
  assert.equal(requests.length, 0);
});
test("MRD creation uses selected admission and never copies source's hardcoded specialty", async () => {
  await extended.createMrd(
    { ...patient, specialization_id: 22 },
    { ipdId: "101", whoPay: "Client", policyNo: "Synthetic" },
    { shelf: "S1", place: "Archive", remark: "Synthetic" },
  );
  const b = body(requests.at(-1));
  assert.equal(b.ipdId, "101");
  assert.equal(b.speciality, "22");
  assert.equal(b.shelfNo, "S1");
  assert.equal(b.clientid, "100");
});
test("medicine returns recheck available quantity before saving", async () => {
  const list = [
    {
      productId: 77,
      productName: "Synthetic medicine",
      returnQuantity: 2,
      saleDetailsId: 80,
      chargeId: 13,
      location: 1,
      billNo: "Synthetic",
    },
  ];
  overrides.set(paths.RETURNMEDICINELIST + "101/100", { data: list });
  await assert.rejects(
    () => extended.returnMedicine(patient, list[0], "3", "Synthetic"),
    /exceeds/,
  );
  assert.ok(requests.every((r) => r.path !== paths.RETURNMEDICINE));
  await extended.returnMedicine(patient, list[0], "1", "Synthetic");
  const b = body(requests.at(-1));
  assert.equal(b.medicineList[0].quantity, 1);
  assert.equal(b.addmissionId, "101");
});
test("admission clinical edits preserve existing arrays and context", async () => {
  const base = {
    patientid: "100",
    addmission_id: "101",
    diagnosis_ids: [{ diagnosis_id: 2 }],
    drug_on_discharge_priscription: [{ id: 5 }],
  };
  await extended.updateAdmissionDetails(patient, base, {
    chief_complaints: "Observed",
    patientid: "999",
  });
  const b = body(requests.at(-1));
  assert.equal(b.patientid, "100");
  assert.equal(b.admission_id, "101");
  assert.equal(b.chief_complaints, "Observed");
  assert.deepEqual(b.diagnosis_ids, [{ diagnosis_id: 2 }]);
});
test("ward, treatment-given and discharge prescriptions retain distinct source flags", () => {
  const common = { locationId: "8" };
  const ward = orders.prescriptionPayload(patient, [medicine], common),
    discharge = orders.prescriptionPayload(patient, [medicine], {
      ...common,
      context: "discharge",
    }),
    treatment = orders.prescriptionPayload(patient, [medicine], {
      ...common,
      context: "treatment-given",
    });
  assert.equal(ward.discharge, 0);
  assert.equal(discharge.discharge, 1);
  assert.equal(discharge.fromtreatmentgiven, 0);
  assert.equal(treatment.discharge, 1);
  assert.equal(treatment.fromtreatmentgiven, 1);
});
test("prescription imports retain source medicine IDs and do not invent missing dose/quantity", async () => {
  overrides.set(paths.REPEATPRESCRIPTIONDATA + "45", [
    {
      medicine_id: 77,
      drug: "Synthetic",
      dose: "1-0-1",
      frequency: "Twice daily",
      days: 3,
      temp_dr_qty: 6,
      routes: "ORAL",
      frequencyNote: "After food",
    },
  ]);
  const items = await orders.importPrescriptionItems("45");
  assert.equal(items[0].master.id, 77);
  assert.equal(items[0].values.qty, "6");
  assert.equal(items[0].values.instructions, "After food");
  overrides.set(paths.REQUESTPRISCRIPTIONDATA + "46", [
    { medicine_id: 77, medicinename: "Synthetic" },
  ]);
  const missing = await orders.importPrescriptionItems("46", true);
  assert.equal(missing[0].values.dosage, "");
  assert.throws(
    () => orders.prescriptionPayload(patient, missing, { locationId: "8" }),
    /duration/,
  );
});
test("discount calculations use quantity and reject discounts beyond the subtotal", () => {
  assert.deepEqual(
    orders.chargeTotals(
      { amount: 150 },
      { qty: "2", discountType: "PERCENT", discount: "10" },
    ),
    {
      price: 150,
      qty: 2,
      subtotal: 300,
      type: "PERCENT",
      discount: 10,
      discountAmount: 30,
      total: 270,
    },
  );
  assert.throws(
    () =>
      orders.chargeTotals(
        { amount: 150 },
        { qty: "2", discountType: "AMOUNT", discount: "301" },
      ),
    /exceed/,
  );
  assert.throws(
    () =>
      orders.chargeTotals(
        { amount: 150 },
        { qty: "2", discountType: "PERCENT", discount: "101" },
      ),
    /exceed/,
  );
});
test("discounted charges require a real team member and keep approval separate from approval completion", async () => {
  overrides.set(paths.DISCOUNTTEAMLIST, [{ id: 2, name: "Approval" }]);
  overrides.set(paths.DISCOUNTTEAMUSERLIST + "2", [
    { id: 18, name: "Approver" },
  ]);
  await orders.saveCharge(
    patient,
    { id: 13, name: "Test charge", amount: 150, chargeDiscount: 10 },
    { id: 2, name: "Services" },
    {
      qty: "2",
      date: "2026-10-22",
      time: "09:05",
      discountType: "PERCENT",
      discount: "10",
      teamId: "2",
      approverId: "18",
    },
    "12345678-1234-1234-1234-123456789abc",
  );
  const b = body(requests.at(-1));
  assert.equal(b.discountTeamUserid, 18);
  assert.equal(b.childListDTO[0].chargeDiscountAmount, 30);
  assert.equal(b.childListDTO[0].discountApproverId, 0);
});
test("financial actions reject missing account permissions before a charge write", async () => {
  overrides.set("/smartcaremain/userinformation", {
    data: {
      accessinfo: { ipd_addcharges_sclyte: false },
      configurationMap: {},
    },
  });
  await assert.rejects(
    () =>
      orders.saveCharge(
        patient,
        { id: 13, amount: 150 },
        { id: 2 },
        { qty: "1", date: "2026-10-22", time: "09:05" },
        "12345678-1234-1234-1234-123456789abc",
      ),
    /permission/,
  );
  assert.ok(requests.every((r) => r.path !== paths.NEWCREATECHARGE));
});

test("server times preserve valid seconds and normalize minute-only inputs", () => {
  assert.equal(api.serverTime("09:05"), "09:05:00");
  assert.equal(api.serverTime("23:59:58"), "23:59:58");
  for (const value of ["24:00", "09:05:61", "9:05", "2026-10-22 09:05"])
    assert.throws(() => api.serverTime(value), /HH:mm/);
});
test("discharge header edits preserve untouched booleans, rich text and nested values", () => {
  const base = {
    discharge_id: 12,
    final_diagnosis_list: [{ id: 6 }],
    past_history_dm_check: true,
    past_history: "<p>Prior history</p>",
    discharge_card_fields: {
      past_history_htn_check: false,
      historyText: "<p>Original</p>",
    },
    drug_on_discharge_priscription: [{ id: 5 }],
  };
  const payload = admission.dischargeSummaryPayload(
    patient,
    base,
    {
      date: "2026-10-22",
      time: "09:05",
      dischargeStatus: "1",
      dischargeOutcome: "1",
    },
    dischargeMaster,
    [],
  );
  assert.equal(payload.past_history_dm_check, true);
  assert.equal(payload.past_history, "<p>Prior history</p>");
  assert.equal(payload.discharge_card_fields.past_history_htn_check, false);
  assert.equal(payload.discharge_card_fields.historyText, "<p>Original</p>");
  assert.deepEqual(payload.drug_on_discharge_priscription, [{ id: 5 }]);
});
test("edited discharge checkboxes retain boolean types and source aliases stay synchronized", () => {
  const payload = admission.dischargeSummaryPayload(
    patient,
    {
      discharge_id: 12,
      final_diagnosis_list: [{ id: 6 }],
      discharge_card_fields: { past_history_dm_check: true },
    },
    {
      date: "2026-10-22",
      time: "09:05",
      dischargeStatus: "1",
      dischargeOutcome: "1",
      past_history_dm_check: "0",
      menarche: "13",
    },
    dischargeMaster,
    [],
  );
  assert.equal(payload.past_history_dm_check, false);
  assert.equal(payload.discharge_card_fields.past_history_dm_check, false);
  assert.equal(payload.age_menarche, "13");
  assert.equal(payload.age_of_menarche, "13");
});
test("clinical prefill handles source aliases, booleans and rich text", () => {
  const {
    clinicalFieldValue,
  } = require("../src/features/ipd/discharge-fields.ts");
  assert.equal(
    clinicalFieldValue(
      { past_history: "<p>Prior &amp; recent</p>" },
      "pasthistory",
    ),
    "Prior & recent\n",
  );
  assert.equal(
    clinicalFieldValue(
      { discharge_card_fields: { past_history_dm_check: true } },
      "past_history_dm_check",
    ),
    "1",
  );
  assert.equal(
    clinicalFieldValue(
      { past_history_dm_check: false },
      "past_history_dm_check",
    ),
    "0",
  );
  assert.equal(clinicalFieldValue({ age_of_menarche: 13 }, "menarche"), "13");
});
test("consultant edits retain request IDs and seconds in source time format", async () => {
  await api.saveConsultant(
    patient,
    { id: "28", date: "2026-10-22", time: "09:05" },
    { id: 2, fees: 450 },
  );
  const payload = body(requests.at(-1));
  assert.equal(payload.id, 28);
  assert.equal(payload.time, "09:05:00");
  assert.equal(payload.addmissionId, "101");
});
test("allergy edits cannot be moved from another admission", async () => {
  await assert.rejects(
    () =>
      api.saveAllergy(
        patient,
        { allergyName: "Synthetic", date: "2026-10-22", time: "09:05" },
        { id: 6, clientid: "100", ipdId: "999" },
      ),
    /different patient or admission/,
  );
  assert.equal(requests.length, 0);
});
test("standard ward charges require configuration and use the refreshed admission ward", async () => {
  await assert.rejects(
    () => admission.applyCurrentWardStandardCharges(patient),
    /not enabled/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SHIFTIPDBEDCHARGES));
  overrides.set("/smartcaremain/userinformation", {
    data: {
      ...settings,
      accessinfo: { ...settings.accessinfo, sclyte_standard_charge: true },
    },
  });
  overrides.set(paths.IPDWARDBED, [
    { ...patient, wardid: 11, wardname: "New ward" },
  ]);
  await admission.applyCurrentWardStandardCharges(patient);
  assert.equal(body(requests.at(-1)).wardid, 11);
  assert.equal(body(requests.at(-1)).appliedNewStandardCharges, true);
});

test("ambiguous return batches cannot silently select the first matching product", async () => {
  overrides.set(paths.RETURNMEDICINELIST + "101/100", {
    data: [
      { productId: 77, productName: "Synthetic", quantity: 2 },
      { productId: 77, productName: "Synthetic", quantity: 1 },
    ],
  });
  await assert.rejects(
    () => extended.returnMedicine(patient, { productId: 77 }, "1", "Synthetic"),
    /More than one return batch/,
  );
  assert.ok(requests.every((r) => r.path !== paths.RETURNMEDICINE));
});
test("modern inventory returns preserve the selected sale and current stock fields", async () => {
  overrides.set("/smartcaremain/userinformation", {
    data: {
      ...settings,
      accessinfo: { ...settings.accessinfo, inventory_medicine_list: true },
    },
  });
  overrides.set(paths.NEWRETURNMEDICINELIST, {
    data: [
      {
        productId: 77,
        productName: "Synthetic",
        returnQuantity: 2,
        saleDetailsId: 80,
        stockTransactionId: 91,
        salePrice: 12,
        retailerId: 7,
        paymode: "CASH",
      },
    ],
  });
  await extended.returnMedicine(
    patient,
    { productId: 77, saleDetailsId: 80 },
    "1",
    "Synthetic",
  );
  assert.equal(requests.at(-1).path, paths.NEWRETURNMEDICINE);
  const payload = body(requests.at(-1));
  assert.equal(payload.addmissionId, "101");
  assert.equal(payload.requestDetailDTOList[0].saleDetailsId, 80);
  assert.equal(payload.requestDetailDTOList[0].productTransactionId, 91);
});
test("admission rate category must be a loaded ward master, not an arbitrary ID", async () => {
  overrides.set(paths.SAVEADMISSIONFORM, 102);
  await assert.rejects(
    () =>
      admission.admitPatient(
        patient,
        {
          wardId: "2",
          bedId: "8",
          date: "2026-10-22",
          time: "09:05",
          contact: "9000000000",
          rateCategory: "999",
        },
        { id: 2, wardname: "General" },
        { id: 9 },
      ),
    /rate category/,
  );
  assert.ok(requests.every((r) => r.path !== paths.SAVEADMISSIONFORM));
  await admission.admitPatient(
    patient,
    {
      wardId: "2",
      bedId: "8",
      date: "2026-10-22",
      time: "09:05",
      contact: "9000000000",
      rateCategory: "2",
    },
    { id: 2, wardname: "General" },
    { id: 9 },
  );
  assert.equal(body(requests.at(-1)).rateCategory, 2);
});

const autoCare = require("../src/services/ipd-autocare.ts");
function featureSettings(access = {}, configuration = {}, clinic = {}) {
  overrides.set("/smartcaremain/userinformation", {
    data: {
      ...settings,
      accessinfo: { ...settings.accessinfo, ...access },
      configurationMap: configuration,
    },
  });
  overrides.set(paths.CLINICDETAILS + "clinic", clinic);
}
function autoFixtures() {
  featureSettings({ ipd_autocare_sclyte: true });
  overrides.set(paths.AUTOCAREDIAGNOSISLIST + "101", [
    { id: 6, name: "Synthetic diagnosis" },
  ]);
  overrides.set(paths.DIAGNOSISPROBLEMLIST + "6", [
    { id: 8, problem_id: 88, problem_name: "Synthetic problem" },
  ]);
  overrides.set(paths.PROBLEMDETAILS + "0/8", [
    {
      name: "Synthetic diagnosis",
      problem_id: 88,
      problem_name: "Synthetic problem",
      intervention: "Observe",
    },
  ]);
  overrides.set(paths.AUTOCAREEMRINSERT, 1);
}
test("Auto Care maps selectable row IDs to source problem IDs and exact admission payload", async () => {
  autoFixtures();
  await autoCare.saveAutoCare(patient, "6", ["8", "8"]);
  assert.deepEqual(body(requests.at(-1)), {
    ipdid: "101",
    patientid: "100",
    diagnosisid: 6,
    problemids: "88",
  });
  assert.equal(requests.at(-1).options.headers.patientid, "100");
  overrides.set(paths.AUTOCAREEMRINSERT, 0);
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "6", ["8"]),
    /did not confirm/,
  );
});
test("Auto Care blocks missing permission, stale diagnosis/problem and incomplete interventions", async () => {
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "6", ["8"]),
    /permission/,
  );
  autoFixtures();
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "7", ["8"]),
    /valid diagnosis/,
  );
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "6", ["999"]),
    /valid Auto Care problem/,
  );
  overrides.set(paths.PROBLEMDETAILS + "0/8", []);
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "6", ["8"]),
    /every selected problem/,
  );
  assert.ok(requests.every((r) => r.path !== paths.AUTOCAREEMRINSERT));
});
test("Auto Care cannot write after an account switch during intervention lookup", async () => {
  autoFixtures();
  overrides.set(paths.PROBLEMDETAILS + "0/8", async () => {
    await client.setSession({ ...session, userId: "another-user" });
    return [{ problem_id: 88 }];
  });
  await assert.rejects(
    () => autoCare.saveAutoCare(patient, "6", ["8"]),
    /session|account/i,
  );
  assert.ok(requests.every((r) => r.path !== paths.AUTOCAREEMRINSERT));
});
