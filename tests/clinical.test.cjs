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
const original = Module._load,
  memory = new Map();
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
  api = require("../src/services/observations.ts"),
  data = require("../src/services/data.ts"),
  model = require("../src/features/clinical/model.ts"),
  voice = require("../src/features/clinical/voice-parser.ts"),
  {
    SpeechSession,
    getMicrophoneEpoch,
  } = require("../src/features/voice/session.ts");
Module._load = original;
const session = {
    token: "clinical-token",
    refreshToken: "refresh",
    expiry: Date.now() + 3600000,
    userId: "nurse",
    clinicId: "clinical-clinic",
    branchId: "4",
    zoneId: "Asia/Kolkata",
    subscriptionDays: 30,
    verified: true,
  },
  patient = { patientid: "100", admissionid: "101" };
const masters = [
  { id: 1, name: "Temperature", unit: "F" },
  { id: 2, name: "Heart Rate", unit: "bpm" },
  { id: 3, name: "Respiratory Rate", unit: "/min" },
  { id: 4, name: "Systolic BP", unit: "mmHg" },
  { id: 5, name: "Diastolic BP", unit: "mmHg" },
  { id: 6, name: "RBS", unit: "mg/dL" },
  { id: 13, name: "SpO2", unit: "%" },
];
const intake = [
  { id: 501, name: "Fluid", unit: "ml" },
  { id: 502, name: "TPN", unit: "ml" },
  { id: 503, name: "Blood/PVE 40 H Filter", unit: "ml" },
  { id: 504, name: "Feed", unit: "ml" },
  { id: 505, name: "Medication", unit: "ml" },
  { id: 506, name: "Urine", unit: "ml" },
];
const fields = model.measurementFields(masters),
  intakeFields = model.measurementFields(intake);
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
test("clinical masters accept nested lists, preserve dynamic intake IDs and reject duplicate/invalid IDs", () => {
  assert.equal(model.clinicalRows({ data: { list: masters } }).length, 7);
  assert.deepEqual(
    intakeFields.map((f) => f.id),
    ["501", "502", "503", "504", "505", "506"],
  );
  assert.throws(
    () => model.measurementFields([{ id: 1 }, { id: "1" }]),
    /duplicate/,
  );
  assert.throws(
    () => model.measurementFields([{ id: 0, name: "Invalid" }]),
    /valid server/,
  );
  assert.throws(
    () => model.clinicalRows({ message: "Bad schema" }),
    /unsupported/,
  );
});
test("master labels with units remain voice-matchable and sex-specific references require known metadata", () => {
  const row = {
    id: 13,
    name: "SpO2 [%]",
    min_value_m: 90,
    max_value_m: 100,
    min_value_f: 95,
    max_value_f: 100,
  };
  const unknown = model.measurementFields([row])[0];
  assert.equal(unknown.key, "spo2");
  assert.equal(unknown.unit, "%");
  assert.equal(unknown.reference, "");
  assert.equal(model.measurementFields([row], "Male")[0].reference, "90 - 100");
  assert.equal(
    model.measurementFields([row], "Female")[0].reference,
    "95 - 100",
  );
});
test("spoken numbers support digits, decimals, digit sequences, hundreds and thousands", () => {
  for (const [spoken, expected] of [
    ["ninety eight point six", "98.6"],
    ["one two zero", "120"],
    ["one twenty", "120"],
    ["one hundred and twenty", "120"],
    ["twelve hundred", "1200"],
    ["two thousand and twenty six", "2026"],
    ["zero", "0"],
    ["0.00000001", "0.00000001"],
    ["one point zero zero", "1.00"],
    ["\u096f\u096e.\u096c", "98.6"],
    ["\u090f\u0915 \u0938\u094c \u092c\u0940\u0938", "120"],
  ])
    assert.equal(voice.spokenNumber(spoken), expected, spoken);
});
test("ambiguous, negative, malformed and unsafe spoken numbers are not guessed", () => {
  for (const value of [
    "72 or 82",
    "about 98",
    "minus five",
    "-5",
    "1,000",
    "98,6",
    "one twenty thirty",
    "one and two",
    "9007199254740993",
    "one point twenty",
    "point six",
    "not 98",
  ])
    assert.equal(voice.spokenNumber(value), null, value);
});
test("one utterance maps named vital readings and BP pairs to their configured fields", () => {
  const result = voice.parseMeasurementSpeech(
    "Temperature ninety eight point six, BP one twenty over eighty, pulse seventy two, respiratory rate eighteen, sugar one hundred ten, oxygen ninety eight percent",
    fields,
  );
  assert.deepEqual(result.values, {
    1: "98.6",
    2: "72",
    3: "18",
    4: "120",
    5: "80",
    6: "110",
    13: "98",
  });
  assert.deepEqual(result.issues, []);
});
test("all six intake/output fields map by server labels with no hard-coded IDs", () => {
  const result = voice.parseMeasurementSpeech(
    "fluid five hundred ml, tpn fifty ml, blood one hundred ml, feed one fifty ml, medication thirty ml, urine three hundred ml",
    intakeFields,
  );
  assert.deepEqual(result.values, {
    501: "500",
    502: "50",
    503: "100",
    504: "150",
    505: "30",
    506: "300",
  });
  assert.deepEqual(result.issues, []);
});
test("unlabelled reading requires a selected field and cannot fill another named field", () => {
  assert.deepEqual(voice.parseMeasurementSpeech("98.6", fields).values, {});
  assert.deepEqual(
    voice.parseMeasurementSpeech("ninety eight point six", fields, "1").values,
    { 1: "98.6" },
  );
  const mismatch = voice.parseMeasurementSpeech(
    "pulse seventy two",
    fields,
    "1",
  );
  assert.deepEqual(mismatch.values, {});
  assert.match(mismatch.issues[0], /different field/);
  assert.deepEqual(
    voice.parseMeasurementSpeech(
      "oxygen 98",
      fields.filter((f) => f.id !== "13"),
    ).values,
    {},
  );
});
test("label digits are not mistaken for readings and duplicate values are withheld", () => {
  assert.deepEqual(voice.parseMeasurementSpeech("SpO2 98", fields).values, {
    13: "98",
  });
  assert.deepEqual(
    voice.parseMeasurementSpeech("Blood/PVE 40 H Filter 200", intakeFields)
      .values,
    { 503: "200" },
  );
  for (const text of ["pulse 72 pulse 80", "pulse 72 pulse unclear pulse 74"]) {
    const value = voice.parseMeasurementSpeech(text, fields);
    assert.deepEqual(value.values, {});
    assert.ok(value.issues.length);
  }
});
test("explicit incompatible clinical units are rejected without silent conversion", () => {
  assert.deepEqual(
    voice.parseMeasurementSpeech("temperature thirty seven celsius", fields)
      .values,
    {},
  );
  assert.deepEqual(
    voice.parseMeasurementSpeech("fluid one liter", intakeFields).values,
    {},
  );
  assert.deepEqual(
    voice.parseMeasurementSpeech("pulse 72 percent", fields).values,
    {},
  );
  assert.deepEqual(
    voice.parseMeasurementSpeech("temperature 98.6 fahrenheit", fields).values,
    { 1: "98.6" },
  );
});
test("blood pressure requires both configured components and two clear values", () => {
  assert.deepEqual(voice.parseMeasurementSpeech("BP 120", fields).values, {});
  assert.deepEqual(
    voice.parseMeasurementSpeech(
      "BP 120 over 80",
      fields.filter((f) => f.key !== "diastolicBp"),
    ).values,
    {},
  );
  assert.deepEqual(voice.parseMeasurementSpeech("BP 120/80", fields).values, {
    4: "120",
    5: "80",
  });
});
test("spoken collection date/time are explicit and valid", () => {
  assert.equal(
    voice.spokenDate("twenty two october two thousand twenty six"),
    "2026-10-22",
  );
  assert.equal(voice.spokenDate("2026-02-30"), null);
  assert.equal(voice.spokenDate("today", new Date(2026, 9, 22)), "2026-10-22");
  assert.equal(voice.spokenTime("nine oh five am"), "09:05");
  assert.equal(voice.spokenTime("twelve thirty pm"), "12:30");
  assert.equal(voice.spokenTime("9.05 am"), "09:05");
  assert.equal(voice.spokenTime("25:00"), null);
  assert.equal(voice.spokenTime("15:70"), null);
});
test("dynamic date/time fields participate in named voice capture", () => {
  const date = {
      id: "__date",
      key: "__date",
      label: "Collection date",
      aliases: ["collection date", "date"],
      unit: "",
      reference: "",
    },
    time = {
      id: "__time",
      key: "__time",
      label: "Collection time",
      aliases: ["collection time", "time"],
      unit: "",
      reference: "",
    };
  assert.deepEqual(
    voice.parseMeasurementSpeech(
      "date 22 october 2026 time nine oh five am pulse 72",
      [...fields, date, time],
    ).values,
    { __date: "2026-10-22", __time: "09:05", 2: "72" },
  );
});
test("voice commands are explicit and never parsed as a number", () => {
  assert.equal(voice.speechCommand("skip"), "next");
  assert.equal(voice.speechCommand("previous"), "back");
  assert.equal(voice.speechCommand("stop"), "stop");
  assert.equal(voice.speechCommand("urine zero"), null);
});
test("vital/intake masters use the exact SmartCare endpoints", async () => {
  await client.setSession(session);
  const paths = [];
  global.fetch = async (url) => {
    paths.push(String(url));
    return json({ data: paths.length === 1 ? masters : intake });
  };
  assert.equal((await api.loadObservationMasters("vitals")).length, 7);
  assert.equal((await api.loadObservationMasters("intake")).length, 6);
  assert.ok(paths[0].endsWith("/ipd/common/get/vitals"));
  assert.ok(paths[1].endsWith("/ipd/common/get/vitals/2"));
});
test("intake saves use real server IDs, exact admission spelling and selected collection time", async () => {
  await client.setSession(session);
  let call;
  global.fetch = async (url, options) => {
    call = { url: String(url), ...options };
    return json({ status_code: 200 });
  };
  await api.saveObservations(
    patient,
    intake,
    { 501: "500", 506: "0" },
    "2026-10-22",
    "00:05",
  );
  assert.ok(call.url.endsWith("/ipd/common/save/timewise/vitals"));
  assert.equal(call.method, "POST");
  const body = JSON.parse(call.body);
  assert.deepEqual(
    body.map((r) => r.vitalMasterId),
    [501, 506],
  );
  assert.equal(body[1].finding, "0");
  assert.equal(body[0].patientId, "100");
  assert.equal(body[0].addmissionId, "101");
  assert.equal(body[0].date, "2026-10-22");
  assert.equal(body[0].time, "00:05");
  assert.equal(body[0].userId, "nurse");
  assert.equal(body[0].branchId, 4);
  assert.equal(call.headers.patientid, "100");
  assert.equal(call.headers.Authorization, "SmartCare clinical-token");
  assert.equal(call.headers.clinicid, "clinical-clinic");
});
test("invalid clinical context, numbers and date/time do not issue writes", async () => {
  await client.setSession(session);
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return json({ success: true });
  };
  for (const [p, v, d, t] of [
    [
      { patientid: "100", admissionid: "0" },
      { 1: "98" },
      "2026-10-22",
      "09:05",
    ],
    [
      { patientid: "0", admissionid: "101" },
      { 1: "98" },
      "2026-10-22",
      "09:05",
    ],
    [patient, { 1: "1,000" }, "2026-10-22", "09:05"],
    [patient, { 1: "98" }, "2026-02-30", "09:05"],
    [patient, { 1: "98" }, "2026-10-22", "24:00"],
    [patient, {}, "2026-10-22", "09:05"],
  ])
    await assert.rejects(api.saveObservations(p, masters, v, d, t));
  assert.equal(calls, 0);
});
function history(kind = "vitals", extra = {}) {
  return {
    status_code: 200,
    data: {
      [kind === "vitals" ? "patientVitalsDTO" : "patientIntakeOutput"]: {
        patientVitalsHeader: ["Temperature / F", "Heart Rate / bpm"],
        patientVitalsDTOsBody: [
          { findings: ["09:05", "98.6", "72"], ...extra },
        ],
      },
    },
  };
}
test("treatment history is scoped by patient, admission, dates and correct record type", async () => {
  await client.setSession(session);
  const calls = [];
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url: String(url), body, ...options });
    return json(history(body.recordType === 8 ? "vitals" : "intake"));
  };
  await api.loadObservationHistory(
    "vitals",
    patient,
    "2026-10-20",
    "2026-10-22",
  );
  await api.loadObservationHistory(
    "intake",
    patient,
    "2026-10-22",
    "2026-10-22",
  );
  assert.ok(calls[0].url.endsWith("/ipd/patient/get/treatmentGivenSheet"));
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), {
    patientId: "100",
    addmissionId: "101",
    fromDate: "2026-10-20",
    toDate: "2026-10-22",
    recordType: 8,
  });
  assert.equal(JSON.parse(calls[1].body).recordType, 9);
  assert.equal(calls[0].headers.patientid, "100");
});
test("pivoted history retains header units, detects leading entry column and rejects shifted readings", () => {
  const table = model.observationTable(history(), "vitals", patient);
  assert.deepEqual(table.headers, [
    "Entry",
    "Temperature / F",
    "Heart Rate / bpm",
  ]);
  assert.deepEqual(table.rows[0].cells, ["09:05", "98.6", "72"]);
  assert.throws(
    () =>
      model.observationTable(
        history("vitals", { findings: ["09:05", "98.6", "72", "wrong"] }),
        "vitals",
        patient,
      ),
    /column labels/,
  );
  assert.throws(
    () =>
      model.observationTable(
        {
          data: {
            patientVitalsDTO: {
              patientVitalsHeader: ["x"],
              patientVitalsDTOsBody: [{ findings: [{}] }],
            },
          },
        },
        "vitals",
        patient,
      ),
    /invalid reading/,
  );
});
test("history never renders a different patient/admission or an unrecognized schema", () => {
  assert.throws(
    () =>
      model.observationTable(
        history("vitals", { patientId: "200" }),
        "vitals",
        patient,
      ),
    /different patient/,
  );
  assert.throws(
    () =>
      model.observationTable(
        history("vitals", { addmissionId: "202" }),
        "vitals",
        patient,
      ),
    /different patient/,
  );
  assert.throws(
    () =>
      model.observationTable({ data: { unexpected: [] } }, "vitals", patient),
    /selected observation/,
  );
  assert.deepEqual(
    model.observationTable(
      { data: { patientIntakeOutput: null } },
      "intake",
      patient,
    ),
    { headers: [], rows: [] },
  );
});
test("failed clinical saves and unknown acknowledgements preserve failure semantics", async () => {
  await client.setSession(session);
  for (const result of [
    { success: false, message: "Rejected" },
    { status_code: 400, message: "Invalid" },
    {},
  ]) {
    global.fetch = async () => json(result);
    await assert.rejects(
      api.saveObservations(
        patient,
        masters,
        { 1: "98.6" },
        "2026-10-22",
        "09:05",
      ),
    );
  }
});
test("vitals and intake share a duplicate guard for the same admission", async () => {
  await client.setSession(session);
  let done,
    count = 0;
  global.fetch = async () => {
    count++;
    return new Promise((resolve) => {
      done = resolve;
    });
  };
  const first = api.saveObservations(
    patient,
    masters,
    { 1: "98.6" },
    "2026-10-22",
    "09:05",
  );
  await assert.rejects(
    api.saveObservations(
      patient,
      intake,
      { 501: "500" },
      "2026-10-22",
      "09:05",
    ),
    /already in progress/,
  );
  assert.equal(count, 1);
  done(json({ status_code: 200 }));
  await first;
});
test("late clinical response cannot complete under another account", async () => {
  await client.setSession(session);
  let done;
  global.fetch = async () =>
    new Promise((resolve) => {
      done = resolve;
    });
  const first = api.saveObservations(
    patient,
    masters,
    { 1: "98.6" },
    "2026-10-22",
    "09:05",
  );
  await client.setSession({ ...session, userId: "other" });
  done(json({ status_code: 200 }));
  await assert.rejects(first, /Session changed/);
});
test("patient-information aliases are normalized without accepting another patient's profile", async () => {
  await client.setSession(session);
  global.fetch = async () =>
    json({ patient_information: { patientId: "100", patient_name: "Test" } });
  assert.equal((await data.loadPatient("100")).patient_name, "Test");
  global.fetch = async () =>
    json({
      data: {
        patient_information: { patientId: "200", patient_name: "Other" },
      },
    });
  await assert.rejects(data.loadPatient("100"), /does not match/);
});
function fakeMic() {
  const listeners = new Map();
  const api = {
    starts: [],
    aborts: 0,
    permission: async () => ({ granted: true }),
    isRecognitionAvailable: () => true,
    requestPermissionsAsync: () => api.permission(),
    addListener: (event, callback) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(callback);
      return { remove: () => listeners.get(event).delete(callback) };
    },
    start: (options) => api.starts.push(options),
    abort: () => {
      api.aborts++;
      api.emit("end", {});
    },
    emit: (event, payload) => {
      for (const callback of [...(listeners.get(event) || [])])
        callback(payload);
    },
  };
  return api;
}
function capture(mic) {
  const result = { final: [], partial: [], errors: [], states: [] };
  return {
    ...result,
    controller: new SpeechSession(
      {
        language: "en-IN",
        onFinal: (t) => result.final.push(t),
        onPartial: (t) => result.partial.push(t),
        onError: (e) => result.errors.push(e),
        onState: (s) => result.states.push(s),
      },
      async () => mic,
    ),
  };
}
test("clinical speech never commits partial results, final is delivered once and audio is not persisted", async () => {
  await client.setSession(session);
  const mic = fakeMic(),
    run = capture(mic);
  await run.controller.start();
  mic.emit("result", { isFinal: false, results: [{ transcript: "98" }] });
  assert.deepEqual(run.partial, ["98"]);
  assert.deepEqual(run.final, []);
  mic.emit("result", { isFinal: true, results: [{ transcript: "98.6" }] });
  mic.emit("result", { isFinal: true, results: [{ transcript: "99" }] });
  assert.deepEqual(run.final, ["98.6"]);
  assert.equal(mic.starts[0].recordingOptions.persist, false);
  assert.equal(mic.starts[0].lang, "en-IN");
  assert.equal(run.states.at(-1), "idle");
});
test("speech permission denial never starts native capture", async () => {
  await client.setSession(session);
  const mic = fakeMic();
  mic.permission = async () => ({ granted: false });
  const run = capture(mic);
  await run.controller.start();
  assert.equal(mic.starts.length, 0);
  assert.match(run.errors[0], /permission/);
});
test("new microphone owner cancels old callbacks and increments ownership epoch", async () => {
  await client.setSession(session);
  const mic = fakeMic(),
    first = capture(mic),
    second = capture(mic);
  await first.controller.start();
  const epoch = getMicrophoneEpoch();
  await second.controller.start();
  assert.ok(getMicrophoneEpoch() > epoch);
  mic.emit("result", { isFinal: true, results: [{ transcript: "72" }] });
  assert.deepEqual(first.final, []);
  assert.deepEqual(second.final, ["72"]);
});
test("cancelled pending permission cannot restart microphone after route change", async () => {
  await client.setSession(session);
  const mic = fakeMic();
  let permit;
  mic.permission = () =>
    new Promise((resolve) => {
      permit = resolve;
    });
  const run = capture(mic),
    pending = run.controller.start();
  await new Promise((resolve) => setImmediate(resolve));
  run.controller.cancel();
  permit({ granted: true });
  await pending;
  assert.equal(mic.starts.length, 0);
  assert.deepEqual(run.final, []);
});
test("sign-out cancels speech and ignores late recognizer callbacks", async () => {
  await client.setSession(session);
  const mic = fakeMic(),
    run = capture(mic);
  await run.controller.start();
  await client.setSession(null);
  mic.emit("result", { isFinal: true, results: [{ transcript: "98.6" }] });
  assert.deepEqual(run.final, []);
  assert.ok(mic.aborts > 0);
});
test("native end arriving just before final does not discard the confirmed reading", async () => {
  await client.setSession(session);
  const mic = fakeMic(),
    run = capture(mic);
  await run.controller.start();
  mic.emit("end", {});
  mic.emit("result", { isFinal: true, results: [{ transcript: "98.6" }] });
  assert.deepEqual(run.final, ["98.6"]);
  assert.deepEqual(run.errors, []);
});
test("speech errors terminate capture and report an editable fallback", async () => {
  await client.setSession(session);
  const mic = fakeMic(),
    run = capture(mic);
  await run.controller.start();
  mic.emit("error", { message: "Speech service unavailable" });
  assert.match(run.errors[0], /unavailable/);
  assert.equal(run.states.at(-1), "idle");
  run.controller.cancel();
});

test("other IPD record reads require the selected admission and never fall back to patient-wide OPD vitals", async () => {
  await client.setSession(session);
  let count = 0;
  global.fetch = async () => {
    count++;
    return json({ data: [] });
  };
  await assert.rejects(
    data.loadPatientRecords("vitals", patient),
    /admission-scoped/,
  );
  await assert.rejects(
    data.loadPatientRecords("notes", { patientid: "100" }),
    /patient and admission/,
  );
  assert.equal(count, 0);
});
test("patient metadata-only responses do not masquerade as patient details", async () => {
  await client.setSession(session);
  global.fetch = async () =>
    json({ status_code: 200, message: "No patient found" });
  await assert.rejects(data.loadPatient("100"), /patient information/);
});

test("Hindi named clinical readings and spoken units map to configured fields", () => {
  const result = voice.parseMeasurementSpeech(
    "टेम्परेचर 98.6 पल्स 72 बीपी 120 over 80 ऑक्सीजन 98 प्रतिशत",
    fields,
  );
  assert.deepEqual(result.values, {
    1: "98.6",
    2: "72",
    4: "120",
    5: "80",
    13: "98",
  });
  assert.deepEqual(result.issues, []);
});

test("server vital master identifier aliases save using the same ID shown by the form", async () => {
  await client.setSession(session);
  let body;
  global.fetch = async (url, options) => {
    body = JSON.parse(options.body);
    return json({ status_code: 200 });
  };
  await api.saveObservations(
    patient,
    [{ vital_master_id: 777, vitalName: "Fluid" }],
    { 777: "25" },
    "2026-10-22",
    "09:05",
  );
  assert.equal(body[0].vitalMasterId, 777);
  assert.equal(body[0].finding, "25");
});
