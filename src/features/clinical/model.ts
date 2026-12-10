import { record, text, type RecordData } from "../../core/contracts";
export type ObservationKind = "vitals" | "intake";
export type MeasurementField = {
  id: string;
  key: string;
  label: string;
  unit: string;
  aliases: string[];
  reference: string;
};
export const measurementDefinitions = [
  {
    key: "temperature",
    label: "Temperature",
    aliases: [
      "temperature",
      "temp",
      "temp f",
      "fever",
      "tapman",
      "bukhar",
      "\u0924\u093e\u092a\u092e\u093e\u0928",
    ],
  },
  {
    key: "heartRate",
    label: "Heart rate",
    aliases: [
      "heart rate",
      "pulse rate",
      "pulse",
      "hr",
      "heartbeat",
      "dhadkan",
    ],
  },
  {
    key: "respiratoryRate",
    label: "Respiratory rate",
    aliases: [
      "respiratory rate",
      "respiration rate",
      "respiration",
      "breathing rate",
      "resp rate",
      "rr",
    ],
  },
  {
    key: "systolicBp",
    label: "Systolic BP",
    aliases: [
      "systolic blood pressure",
      "systolic bp",
      "systolic",
      "sys bp",
      "sysbp",
      "upper bp",
    ],
  },
  {
    key: "diastolicBp",
    label: "Diastolic BP",
    aliases: [
      "diastolic blood pressure",
      "diastolic bp",
      "diastolic",
      "dia bp",
      "diabp",
      "lower bp",
    ],
  },
  {
    key: "rbs",
    label: "RBS",
    aliases: [
      "random blood sugar",
      "blood sugar",
      "blood glucose",
      "glucose",
      "rbs",
      "sugar",
    ],
  },
  {
    key: "spo2",
    label: "SpO2",
    aliases: [
      "oxygen saturation",
      "o2 saturation",
      "oxygen",
      "spo2",
      "sp o2",
      "sp o two",
      "s p o two",
      "spo two",
      "saturation",
    ],
  },
  {
    key: "fluid",
    label: "Fluid",
    aliases: ["fluid", "fluids", "iv fluid", "intravenous fluid"],
  },
  {
    key: "tpn",
    label: "TPN",
    aliases: ["tpn", "t p n", "total parenteral nutrition"],
  },
  {
    key: "bloodFilter",
    label: "Blood/PVE 40 H Filter",
    aliases: [
      "blood/pve 40 h filter",
      "blood pve 40 h filter",
      "blood filter",
      "blood pve",
      "blood",
      "pve 40 h filter",
    ],
  },
  {
    key: "feed",
    label: "Feed",
    aliases: ["feed", "feeding", "oral feed", "enteral feed"],
  },
  {
    key: "medication",
    label: "Medication",
    aliases: ["medication", "medications", "medicine", "medicines"],
  },
  {
    key: "urine",
    label: "Urine",
    aliases: ["urine output", "urine", "output", "urine volume", "peshab"],
  },
];
const hindiAliases: Record<string, string[]> = {
  temperature: ["\u091f\u0947\u092e\u094d\u092a\u0930\u0947\u091a\u0930"],
  heartRate: [
    "\u092a\u0932\u094d\u0938",
    "\u0939\u093e\u0930\u094d\u091f \u0930\u0947\u091f",
    "\u0939\u0943\u0926\u092f \u0917\u0924\u093f",
  ],
  respiratoryRate: [
    "\u0930\u0947\u0938\u094d\u092a\u093f\u0930\u0947\u091f\u0930\u0940 \u0930\u0947\u091f",
    "\u0936\u094d\u0935\u0938\u0928 \u0926\u0930",
    "\u0906\u0930\u0906\u0930",
  ],
  systolicBp: [
    "\u0938\u093f\u0938\u094d\u091f\u094b\u0932\u093f\u0915",
    "\u0938\u093f\u0938\u094d\u091f\u094b\u0932\u093f\u0915 \u092c\u0940\u092a\u0940",
  ],
  diastolicBp: [
    "\u0921\u093e\u092f\u0938\u094d\u091f\u094b\u0932\u093f\u0915",
    "\u0921\u093e\u092f\u0938\u094d\u091f\u094b\u0932\u093f\u0915 \u092c\u0940\u092a\u0940",
  ],
  rbs: [
    "\u0936\u0941\u0917\u0930",
    "\u0917\u094d\u0932\u0942\u0915\u094b\u091c",
    "\u0906\u0930\u092c\u0940\u090f\u0938",
  ],
  spo2: [
    "\u0911\u0915\u094d\u0938\u0940\u091c\u0928",
    "\u090f\u0938\u092a\u0940\u09132",
  ],
  fluid: ["\u092b\u094d\u0932\u0942\u0907\u0921", "\u0924\u0930\u0932"],
  tpn: [
    "\u091f\u0940\u092a\u0940\u090f\u0928",
    "\u091f\u0940 \u092a\u0940 \u090f\u0928",
  ],
  bloodFilter: ["\u092c\u094d\u0932\u0921", "\u0930\u0915\u094d\u0924"],
  feed: ["\u092b\u0940\u0921"],
  medication: [
    "\u0926\u0935\u093e",
    "\u0926\u0935\u093e\u0908",
    "\u092e\u0947\u0921\u093f\u0915\u0947\u0936\u0928",
  ],
  urine: ["\u092f\u0942\u0930\u093f\u0928", "\u092a\u0947\u0936\u093e\u092c"],
};
export function normalizedLabel(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, " ")
    .trim();
}
export function clinicalRows(value: unknown, depth = 0): RecordData[] {
  if (depth > 8) throw new Error("Clinical response is too deeply nested.");
  if (Array.isArray(value))
    return value.flatMap((item) => clinicalRows(item, depth + 1));
  const row = record(value);
  for (const key of [
    "data",
    "list",
    "dataList",
    "content",
    "records",
    "items",
    "vitals",
    "vitalList",
  ])
    if (row[key] !== undefined && row[key] !== null)
      return clinicalRows(row[key], depth + 1);
  if (
    ["id", "vitalMasterId", "vital_master_id", "finding"].some(
      (key) => row[key] !== undefined,
    )
  )
    return [row];
  if (value === null || (typeof value === "object" && !Object.keys(row).length))
    return [];
  throw new Error("The server returned an unsupported clinical list.");
}
export function measurementFields(
  masters: RecordData[],
  gender = "",
): MeasurementField[] {
  const ids = new Set<string>();
  const keys = new Set<string>();
  return masters.map((row) => {
    const id = text(row, "id", "vitalMasterId", "vital_master_id").trim();
    if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0)
      throw new Error("A measurement has no valid server master ID.");
    if (ids.has(String(Number(id))))
      throw new Error("The measurement master contains duplicate identifiers.");
    ids.add(String(Number(id)));
    let label =
      text(
        row,
        "name",
        "vitalName",
        "vitalname",
        "vital_name",
        "description",
      ).trim() || "Measurement " + id;
    const suffix =
      /\s*[([](\u00b0?[fc]|%|bpm|mmhg|mg\/dl|ml|cm|kg)[)\]]\s*$/i.exec(label);
    if (suffix) label = label.slice(0, suffix.index).trim();
    const normalized = normalizedLabel(label);
    const definition = measurementDefinitions.find((item) =>
      item.aliases.some((alias) => normalizedLabel(alias) === normalized),
    );
    let key = definition?.key || "master_" + id;
    if (keys.has(key)) key = "master_" + id;
    keys.add(key);
    const unit =
      text(row, "unit", "uom", "unitName", "vitalUnit").trim() ||
      suffix?.[1] ||
      "";
    const min =
        row.minValue ??
        row.min_value ??
        (/^(f|female)$/i.test(gender)
          ? row.min_value_f
          : /^(m|male)$/i.test(gender)
            ? row.min_value_m
            : undefined),
      max =
        row.maxValue ??
        row.max_value ??
        (/^(f|female)$/i.test(gender)
          ? row.max_value_f
          : /^(m|male)$/i.test(gender)
            ? row.max_value_m
            : undefined);
    const reference =
      min !== undefined &&
      max !== undefined &&
      Number.isFinite(Number(min)) &&
      Number.isFinite(Number(max)) &&
      Number(max) > Number(min)
        ? String(min) + " - " + String(max)
        : "";
    return {
      id: String(Number(id)),
      key,
      label,
      unit,
      reference,
      aliases: [
        label,
        ...(definition?.aliases || []),
        ...(hindiAliases[definition?.key || ""] || []),
      ],
    };
  });
}
export function observationContext(patient: RecordData) {
  const patientId = text(
      patient,
      "patientid",
      "patientId",
      "clientid",
      "clientId",
      "patient_id",
      "consumerId",
    ).trim(),
    admissionId = text(
      patient,
      "admissionid",
      "admissionId",
      "addmissionId",
      "addmissionid",
    ).trim();
  if (
    !patientId ||
    /^(0|null|undefined)$/i.test(patientId) ||
    !Number.isSafeInteger(Number(admissionId)) ||
    Number(admissionId) <= 0
  )
    throw new Error(
      "A valid patient and admission are required. Refresh patient details.",
    );
  return { patientId, admissionId };
}
export function validObservationDate(value: string) {
  if (!value) throw new Error("Choose a valid calendar date.");
  let str = String(value).trim();
  // Support DD/MM/YYYY or DD-MM-YYYY -> normalize to YYYY-MM-DD
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    str = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str))
    throw new Error("Choose a valid calendar date.");
  const [year, month, day] = str.split("-").map(Number),
    date = new Date(year, month - 1, day, 12);
  if (
    year < 1900 ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  )
    throw new Error("Choose a valid calendar date.");
  return str;
}
export function validObservationTime(value?: string | null) {
  const str = String(value || "").trim();
  if (!str) {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(str);
  if (!match)
    throw new Error("Enter time as HH:mm (00:00 to 23:59).");
  return `${match[1]}:${match[2]}`;
}
export type ObservationTable = {
  headers: string[];
  rows: { cells: string[]; id: string }[];
};
export function observationTable(
  value: unknown,
  kind: ObservationKind,
  patient: RecordData,
): ObservationTable {
  const root = record(value),
    data = record(root.data ?? value);
  const sectionName =
    kind === "vitals" ? "patientVitalsDTO" : "patientIntakeOutput";
  const { patientId, admissionId } = observationContext(patient);
  const check = (row: RecordData) => {
    const p = text(row, "patientId", "patientid", "clientid"),
      a = text(row, "addmissionId", "admissionId", "admissionid");
    if ((p && p !== patientId) || (a && a !== admissionId))
      throw new Error(
        "The server returned observations for a different patient or admission. Refresh the records.",
      );
  };
  check(data);
  if (!Object.keys(data).length)
    throw new Error(
      "The server did not return an observation history response.",
    );
  const section =
    data[sectionName] === null
      ? {}
      : record(
          data[sectionName] ??
            (data.patientVitalsHeader !== undefined ? data : undefined),
        );
  if (data[sectionName] === undefined && data.patientVitalsHeader === undefined)
    throw new Error(
      "The server did not return the selected observation history section.",
    );
  check(section);
  const rawHeaders = section.patientVitalsHeader ?? [],
    rawRows = section.patientVitalsDTOsBody ?? [];
  if (
    !Array.isArray(rawHeaders) ||
    !Array.isArray(rawRows) ||
    rawHeaders.some((item) => typeof item !== "string")
  )
    throw new Error("Observation history columns have an unsupported format.");
  let headers = rawHeaders as string[];
  const entries = rawRows.map((item, index) => {
    const row = record(item);
    check(row);
    if (!Array.isArray(row.findings))
      throw new Error(
        "Observation history readings have an unsupported format.",
      );
    const cells = row.findings.map((value) => {
      if (value === null || value === undefined) return "-";
      if (typeof value !== "string" && typeof value !== "number")
        throw new Error("Observation history contains an invalid reading.");
      return String(value);
    });
    return { id: text(row, "id") || String(index), cells };
  });
  if (
    entries.length &&
    entries.every((row) => row.cells.length === headers.length + 1)
  )
    headers = ["Entry", ...headers];
  if (entries.some((row) => row.cells.length !== headers.length))
    throw new Error(
      "Observation history readings do not match their column labels. Please refresh or contact support.",
    );
  return { headers, rows: entries };
}
