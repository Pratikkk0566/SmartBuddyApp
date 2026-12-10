import {
  spokenDate,
  spokenNumber,
  spokenTime,
  parseMeasurementSpeech,
} from "../clinical/voice-parser";
import type { MeasurementField } from "../clinical/model";
export type AssistantField = {
  key: string;
  label: string;
  aliases?: string[];
  singleLine?: boolean;
  /** Display guidance only; it never changes the API value. */
  placeholder?: string;
  hint?: string;
  required?: boolean;
  keyboard?: "phone" | "email";
  format?: "text" | "number" | "date" | "time" | "datetime" | "select";
  options?: { value: string; label: string }[];
  measurement?: MeasurementField;
};
export const ipdSections = [
  {
    key: "overview",
    label: "Overview",
    aliases: ["overview", "patient overview"],
  },
  {
    key: "vitals",
    label: "Vitals",
    aliases: ["vitals", "vital", "vital signs"],
  },
  {
    key: "intake",
    label: "Intake / output",
    aliases: ["intake", "intake output", "output chart"],
  },
  {
    key: "notes",
    label: "Day To Day Notes",
    aliases: ["notes", "clinical notes"],
  },
  {
    key: "nursing",
    label: "Nursing care",
    aliases: ["nursing", "nursing care", "care plan"],
  },
  // {
  //   key: "auto-care",
  //   label: "Auto Care",
  //   aliases: ["auto care", "autocare"],
  // },
  {
    key: "prescriptions",
    label: "Request Prescriptions",
    aliases: ["prescriptions", "prescription", "medicines"],
  },
  {
    key: "investigations",
    label: "Investigations",
    aliases: ["investigations", "investigation", "tests"],
  },
  // {
  //   key: "consultants",
  //   label: "Visiting consultants",
  //   aliases: ["consultants", "consultant", "visiting consultant"],
  // },
  {
    key: "allergies",
    label: "Allergies",
    aliases: ["allergies", "allergy"],
  },
  {
    key: "bed",
    label: "Shift Patient",
    aliases: ["bed transfer", "shift bed", "bed"],
  },
  {
    key: "assessment",
    label: "Treatment log",
    aliases: ["assessment", "assessment log"],
  },
  {
    key: "treatment",
    label: "Treatment Records",
    aliases: ["treatment sheet", "treatment records", "treatment"],
  },
  {
    key: "admission-details",
    label: "Admission details",
    aliases: ["admission details", "admission form"],
  },
  // {
  //   key: "ot",
  //   label: "OT ",
  //   aliases: ["ot booking", "operation theatre", "", "ot"],
  // },
  // {
  //   key: "panchakarma",
  //   label: "Panchakarma",
  //   aliases: ["panchakarma", "panchakarma treatment", "panchakarma therapy"],
  // },
   {
    key: "returns",
    label: "Medicine return",
    aliases: ["medicine return", "return medicines"],
  },
  {
    key: "discharge",
    label: "Discharge",
    aliases: [
      "discharge",
      "discharge summary",
      "discharge card",
      "discharge form",
      "discharge process",
    ],
  },
  // {
  //   key: "cathlab",
  //   label: "Cath Lab",
  //   aliases: ["cath lab", "cath laboratory", "cardiac catheterization lab"],
  // },
  // {
  //   key: "documents",
  //   label: "Documents",
  //   aliases: ["documents", "document upload"],
  // },
 
  // {
  //   key: "mrd",
  //   label: "Medical Records",
  //   aliases: ["mrd", "medical records"],
  // },
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function navigationCommand(input: string) {
  const clean = input.trim().replace(/[.!?]+$/, "");
  for (const section of ipdSections)
    for (const alias of [...section.aliases].sort(
      (a, b) => b.length - a.length,
    )) {
      const match = new RegExp(
        "^(?:(?:open|show|go to|switch to)\\s+)?" +
          escape(alias) +
          "(?:\\s+(?:tab|section))?(?:\\s+(.*))?$",
        "i",
      ).exec(clean);
      if (match)
        return { section: section.key, remainder: (match[1] || "").trim() };
    }
  return null;
}
export function parseAssistantFields(
  input: string,
  fields: AssistantField[],
  targetKey?: string,
) {
  const values: Record<string, string> = {},
    issues: string[] = [];
  const measurements = fields
    .filter((f) => f.measurement)
    .map((f) => f.measurement!);
  if (
    measurements.length &&
    fields.every(
      (f) => f.measurement || f.format === "date" || f.format === "time",
    )
  ) {
    const virtual = fields
      .filter((f) => !f.measurement)
      .map((f) => ({
        id: f.key,
        key: f.format === "date" ? "__date" : "__time",
        label: f.label,
        aliases: [f.label, ...(f.aliases || [])],
        unit: "",
        reference: "",
      }));
    const parsed = parseMeasurementSpeech(
      input,
      [...measurements, ...virtual],
      targetKey,
    );
    return parsed;
  }
  const hits: { start: number; end: number; field: AssistantField }[] = [];
  for (const field of fields)
    for (const alias of [field.label, ...(field.aliases || [])]) {
      const re = new RegExp(
        "(^|[\\s,;])(" + escape(alias) + ")(?=$|[\\s:=,;])",
        "gi",
      );
      let match;
      while ((match = re.exec(input)))
        hits.push({
          start: match.index + match[1].length,
          end: re.lastIndex,
          field,
        });
    }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  let spans = hits.filter(
    (h, i) =>
      !hits.slice(0, i).some((p) => p.start <= h.start && p.end > h.start),
  );
  const guarded: typeof spans = [];
  for (const hit of spans) {
    const previous = guarded[guarded.length - 1];
    if (
      previous &&
      (!previous.field.format || previous.field.format === "text") &&
      !/[,;]\s*$/.test(input.slice(previous.end, hit.start))
    )
      continue;
    guarded.push(hit);
  }
  spans = guarded;
  const seen = new Set<string>();
  const assign = (field: AssistantField, raw: string) => {
    if (seen.has(field.key)) {
      delete values[field.key];
      issues.push(
        "More than one value for " + field.label + ". Please enter one value.",
      );
      return;
    }
    seen.add(field.key);
    const value = raw.replace(/^[\s:=,;]+|[\s,;]+$/g, "").trim();
    let next: string | null = value;
    if (field.format === "number") next = spokenNumber(value);
    if (field.format === "date") next = spokenDate(value);
    if (field.format === "time") next = spokenTime(value);
    if (field.format === "select") {
      const clock = spokenTime(value);
      const matches = (field.options || []).filter(
        (o) =>
          o.label.toLowerCase() === value.toLowerCase() ||
          (/^\d{2}:\d{2}$/.test(o.value) && o.value === clock),
      );
      next = matches.length === 1 ? matches[0].value : null;
    }
    if (!next) {
      issues.push(
        "Could not identify a clear " + field.label + ". Retry or type it.",
      );
      return;
    }
    values[field.key] = next;
  };
  if (targetKey) {
    const field = fields.find((f) => f.key === targetKey);
    if (!field)
      return { values, issues: ["Choose a field available in this form."] };
    if (!field.format || field.format === "text") {
      const own = spans.find((s) => s.field.key === targetKey && s.start === 0);
      assign(field, own ? input.slice(own.end) : input);
      return { values, issues };
    }
    if (spans.some((s) => s.field.key !== targetKey))
      return { values, issues: ["The command names a different field."] };
    assign(field, spans.length ? input.slice(spans[0].end) : input);
  } else
    for (let i = 0; i < spans.length; i++)
      assign(
        spans[i].field,
        input
          .slice(spans[i].end, spans[i + 1]?.start ?? input.length)
          .replace(/\s+(?:and|aur)\s*$/i, ""),
      );
  if (!Object.keys(values).length && !issues.length)
    issues.push("Name a field, or choose one field for dictation.");
  return { values, issues };
}
