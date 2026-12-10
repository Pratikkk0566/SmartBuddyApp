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
let os = "android",
  go = false,
  nativeModule = null,
  probes = 0;
const original = Module._load;
Module._load = function (name, ...args) {
  if (name === "expo")
    return {
      Platform: {
        get OS() {
          return os;
        },
      },
      isRunningInExpoGo: () => go,
      requireOptionalNativeModule: () => {
        probes++;
        return nativeModule;
      },
    };
  return original.call(this, name, ...args);
};
const runtime = require("../src/features/voice/runtime.ts");
Module._load = original;
const intent = require("../src/features/ipd/assistant-intent.ts"),
  parser = require("../src/features/ipd/assistant-model.ts"),
  clinical = require("../src/features/clinical/model.ts");
const vitalFields = clinical
  .measurementFields([
    { id: 1, name: "Temperature", unit: "F" },
    { id: 2, name: "Pulse", unit: "bpm" },
    { id: 4, name: "Systolic BP", unit: "mmHg" },
    { id: 5, name: "Diastolic BP", unit: "mmHg" },
  ])
  .map((f) => ({
    key: f.id,
    label: f.label,
    format: "number",
    measurement: f,
  }));
const notes = {
  id: "notes",
  fields: [
    { key: "day", label: "Admission day", format: "number" },
    { key: "notes", label: "Notes", aliases: ["note"], format: "text" },
  ],
};
test.beforeEach(() => {
  os = "android";
  go = false;
  nativeModule = null;
  probes = 0;
  delete global.SpeechRecognition;
  delete global.webkitSpeechRecognition;
});
test("Expo Go speech preflight never imports an unavailable native library", async () => {
  go = true;
  let imports = 0;
  assert.equal(runtime.voiceSupport().reason, "expo-go");
  await assert.rejects(
    () =>
      runtime.loadRecognizer(async () => {
        imports++;
        throw Error("native crash");
      }),
    /Expo Go/,
  );
  assert.equal(imports, 0);
  assert.equal(probes, 0);
});
test("older development clients get a usable fallback without importing missing speech code", async () => {
  let imports = 0;
  assert.equal(runtime.voiceSupport().reason, "missing-module");
  await assert.rejects(
    () =>
      runtime.loadRecognizer(async () => {
        imports++;
        return {};
      }),
    /latest SmartBuddy/,
  );
  assert.equal(imports, 0);
});
test("updated native clients load the recognizer when the native module is present", async () => {
  nativeModule = {};
  let imports = 0;
  const recognizer = { synthetic: true };
  assert.equal(
    await runtime.loadRecognizer(async () => {
      imports++;
      return recognizer;
    }),
    recognizer,
  );
  assert.equal(imports, 1);
});
test("unsupported browsers preserve typed commands and supported browsers allow speech", () => {
  os = "web";
  assert.equal(runtime.voiceSupport().available, false);
  global.webkitSpeechRecognition = function () {};
  assert.equal(runtime.voiceSupport().available, true);
  assert.equal(probes, 0);
});
for (const command of [
  "patient ka BP 120/80 aur pulse 72 bhar do",
  "please fill BP 120 over 80 and pulse 72",
  "BP ko 120/80 aur pulse ko 72 set kar do",
]) {
  test(
    "natural readings select vitals without a form dropdown: " + command,
    () => {
      const plan = intent.planAssistantCommand(command, {
        id: "overview",
        fields: [],
      });
      assert.equal(plan.kind, "navigate");
      assert.equal(plan.section, "vitals");
      assert.deepEqual(
        parser.parseAssistantFields(plan.command, vitalFields).values,
        { 2: "72", 4: "120", 5: "80" },
      );
    },
  );
}
test("Hindi BP readings handle Devanagari digits and a spoken separator", () => {
  const plan = intent.planAssistantCommand(
    "\u092c\u0940\u092a\u0940 \u0967\u0968\u0966 \u092c\u091f\u093e \u096e\u0966 \u0914\u0930 \u092a\u0932\u094d\u0938 \u096d\u0968 \u092d\u0930 \u0926\u094b",
  );
  assert.equal(plan.section, "vitals");
  assert.deepEqual(
    parser.parseAssistantFields(plan.command, vitalFields).values,
    { 2: "72", 4: "120", 5: "80" },
  );
});
for (const command of [
  "nursing care kholo",
  "mujhe nursing care dikhao",
  "please open nursing care",
  "\u0928\u0930\u094d\u0938\u093f\u0902\u0917 \u0916\u094b\u0932\u094b",
]) {
  test("navigation accepts natural wording: " + command, () => {
    const plan = intent.planAssistantCommand(command);
    assert.equal(plan.kind, "navigate");
    assert.equal(plan.section, "nursing");
    assert.equal(plan.command, "");
  });
}
test("intake readings automatically select the intake form", () => {
  const plan = intent.planAssistantCommand(
    "fluid 500 ml aur urine 300 ml bhar do",
    { id: "vitals", fields: vitalFields },
  );
  assert.equal(plan.section, "intake");
  assert.equal(plan.kind, "navigate");
});
test("mixed vitals and intake ask which section rather than silently dropping readings", () => {
  const plan = intent.planAssistantCommand("BP 120/80 urine 300");
  assert.equal(plan.kind, "clarify");
  assert.deepEqual(plan.sections, ["vitals", "intake"]);
});
test("clinical note narrative mentioning BP does not become a vital update", () => {
  const plan = intent.planAssistantCommand(
    "notes patient BP was checked and urine was recorded",
    notes,
  );
  assert.equal(plan.section, "notes");
  assert.equal(
    plan.command,
    "notes patient BP was checked and urine was recorded",
  );
});
test("one narrative field accepts free text without an extra field choice", () => {
  const plan = intent.planAssistantCommand(
    "Patient comfortable and resting",
    notes,
  );
  assert.equal(plan.targetKey, "notes");
  assert.equal(plan.kind, "fill");
  assert.equal(
    parser.parseAssistantFields(plan.command, notes.fields, plan.targetKey)
      .values.notes,
    "Patient comfortable and resting",
  );
});
test("explicit narrative targets preserve literal wording and numbers", () => {
  const input = "The patient said please fill urine tomorrow";
  const plan = intent.planAssistantCommand(input, notes, "notes");
  assert.equal(plan.command, input);
  assert.equal(plan.targetKey, "notes");
});
test("ambiguous free text asks for a field", () => {
  const plan = intent.planAssistantCommand("Synthetic clinical narrative", {
    id: "allergies",
    fields: [
      { key: "name", label: "Allergy name", format: "text" },
      { key: "reaction", label: "Reaction", format: "text" },
    ],
  });
  assert.equal(plan.kind, "clarify");
});
test("save requests require separate confirmation and never include unreviewed values", () => {
  assert.equal(intent.planAssistantCommand("save kar do", notes).kind, "save");
  const plan = intent.planAssistantCommand("BP 120/80 save kar do", {
    id: "vitals",
    fields: vitalFields,
  });
  assert.equal(plan.kind, "fill");
  assert.equal(intent.planAssistantCommand("ruko").kind, "cancel");
});
test("an explicit different patient cannot redirect writes", () => {
  const plan = intent.planAssistantCommand("patient 205 ka BP 120/80");
  assert.equal(plan.kind, "clarify");
  assert.match(plan.reply, /patient shown above/);
});
test("empty and excessive requests return guidance", () => {
  assert.equal(intent.planAssistantCommand("").kind, "help");
  assert.equal(intent.planAssistantCommand("x".repeat(3001)).kind, "clarify");
});

test("a nursing diagnosis automatically targets the plan rather than the request form", () => {
  const forms = [
    {
      id: "nursing",
      fields: [
        { key: "notes", label: "Nursing notes", format: "text" },
        { key: "days", label: "Duration days", format: "number" },
      ],
    },
    {
      id: "nursing-plan",
      fields: [
        { key: "diagnosis", label: "Nursing diagnosis", format: "text" },
      ],
    },
  ];
  const best = intent.bestAssistantTarget(
    "Nursing diagnosis fall risk",
    forms,
    "nursing",
  );
  assert.equal(best.id, "nursing-plan");
  const plan = intent.planAssistantCommand("Nursing diagnosis fall risk", best);
  assert.equal(plan.kind, "fill");
  assert.equal(plan.section, "nursing-plan");
  assert.equal(
    parser.parseAssistantFields(plan.command, best.fields).values.diagnosis,
    "fall risk",
  );
});
test("explicit navigation still opens a section when a current text label overlaps", () => {
  const plan = intent.planAssistantCommand("open notes", notes);
  assert.equal(plan.kind, "navigate");
  assert.equal(plan.command, "");
});

test("billing and discharge commands explain the excluded scope instead of navigating or filling clinical notes", () => {
  const model = require("../src/features/ipd/assistant-model.ts");
  const intent = require("../src/features/ipd/assistant-intent.ts");
  for (const key of [
    "charges",
    "packages",
    "discharge",
    "account",
    "advance-refund",
  ])
    assert.ok(!model.ipdSections.some((section) => section.key === key));
  for (const command of [
    "open discharge",
    "billing kholo",
    "request refund",
    "show packages",
    "create invoice",
    "discharge summary",
    "\u0921\u093f\u0938\u094d\u091a\u093e\u0930\u094d\u091c \u0916\u094b\u0932\u094b",
  ]) {
    const plan = intent.planAssistantCommand(command, {
      id: "notes",
      fields: [{ key: "note", label: "Note", format: "text" }],
    });
    assert.equal(plan.kind, "help", command);
    assert.match(plan.reply, /not available/);
  }
  assert.equal(
    intent.planAssistantCommand("Auto Care kholo").section,
    "auto-care",
  );
});
test("the removed discharge route and billing/discharge panels cannot be reached from the IPD workspace", () => {
  const path = require("node:path"),
    root = path.resolve(__dirname, "..");
  assert.equal(
    fs.existsSync(path.join(root, "src/app/ipd/discharged.tsx")),
    false,
  );
  const patient = fs.readFileSync(
    path.join(root, "src/app/patient/[id].tsx"),
    "utf8",
  );
  for (const name of [
    "DischargePanel",
    "ChargesPanel",
    "PackagesPanel",
    "AccountPanel",
    "AdvanceRefundPanel",
  ])
    assert.ok(!patient.includes(name), name);
  const board = fs.readFileSync(
    path.join(root, "src/app/(tabs)/ipd.tsx"),
    "utf8",
  );
  assert.ok(!board.includes("Discharged patients"));
  assert.ok(!board.includes("Discharge in progress"));
  assert.ok(
    !fs
      .readFileSync(path.join(root, "src/app/_layout.tsx"), "utf8")
      .includes('name="ipd/discharged"'),
  );
});
