import {
  ipdSections,
  navigationCommand,
  parseAssistantFields,
  type AssistantField,
} from "./assistant-model";
import { cleanSpeech } from "../clinical/voice-parser";
type Form = { id: string; fields: AssistantField[] };
export type AssistantPlan =
  | { kind: "fill"; section: string; command: string; targetKey?: string }
  | { kind: "navigate"; section: string; command: string }
  | { kind: "save"; reply: string }
  | { kind: "cancel"; reply: string }
  | { kind: "help"; reply: string }
  | { kind: "clarify"; reply: string; sections?: string[] };
const sectionNames: Record<string, string[]> = {
  "auto-care": ["auto care", "autocare"],
  vitals: [
    "vital signs",
    "vitals",
    "vital",
    "\u0935\u093e\u0907\u091f\u0932\u094d\u0938",
  ],
  intake: [
    "intake output",
    "intake",
    "output chart",
    "\u0907\u0928\u091f\u0947\u0915",
  ],
  nursing: [
    "nursing care",
    "care plan",
    "nursing",
    "\u0928\u0930\u094d\u0938\u093f\u0902\u0917",
  ],
  notes: [
    "clinical notes",
    "note",
    "notes",
    "\u0928\u094b\u091f\u094d\u0938",
    "\u0928\u094b\u091f",
  ],
  prescriptions: ["prescriptions", "prescription", "medicines"],
  investigations: ["investigations", "investigation", "tests"],
  bed: ["bed transfer", "shift bed", "bed"],
  consultants: ["visiting consultants", "consultants", "consultant"],
  allergies: ["allergies", "allergy"],
  assessment: ["assessment log", "assessment"],
  treatment: ["treatment sheet", "treatment records"],
  ot: ["ot booking", "panchakarma", "ot"],
  documents: ["documents", "document upload"],
  returns: ["medicine return", "return medicines"],
  mrd: ["mrd"],
  "admission-details": ["admission details", "admission form"],
  overview: ["overview", "patient overview"],
};
const esc = (s: string) => s.replace(/[.*+?^\u0024{}()|[\]\\]/g, "\\$&");
const polite = (value: string) =>
  value
    .trim()
    .replace(
      /^(?:(?:please|can you|could you|would you|mujhe|zara|bhai|bro|kripya|\u0915\u0943\u092a\u092f\u093e)\s+)+/i,
      "",
    )
    .replace(/[.!?]+$/, "")
    .trim();
export function conversationalValues(input: string) {
  return polite(input)
    .replace(/^(?:(?:this|the|is|iss)\s+)?patient\s+(?:ka|ki|ke)\s+/i, "")
    .replace(
      /^(?:(?:is|iss)\s+)?(?:\u092a\u0947\u0936\u0947\u0902\u091f|\u092e\u0930\u0940\u091c|\u092e\u0930\u0940\u091c\u093c)\s+(?:\u0915\u093e|\u0915\u0940|\u0915\u0947)\s+/,
      "",
    )
    .replace(/^(?:fill(?: in)?|record|enter|set|update|add)\s+(?:the\s+)?/i, "")
    .replace(
      /\s+(?:(?:bhar|fill|likh|record|add|set|update|save)\s+(?:(?:kar|karo)\s+)?(?:do|dena|dijiye)|(?:fill|save|record)\s+karo|please|\u092d\u0930\s+\u0926\u094b|\u0932\u093f\u0916\s+\u0926\u094b|\u0938\u0947\u0935\s+\u0915\u0930\s+\u0926\u094b)$/i,
      "",
    )
    .replace(
      /\s+(?:ko|ki|ka|ke|\u0915\u094b|\u0915\u0940|\u0915\u093e|\u0915\u0947)\s+(?=[\d\u0966-\u096f])/g,
      " ",
    )
    .replace(/\s+(?:aur|\u0914\u0930)\s+/g, " and ")
    .trim();
}
export function conversationalNavigation(input: string) {
  const value = polite(input);
  const suffix =
    /\s+(?:(?:khol|open|show)\s*(?:kar\s*)?(?:do|karo|dena)|kholo|dikhao|dikhaiye|dikha\s+do|\u0916\u094b\u0932\u094b|\u0916\u094b\u0932\s+\u0926\u094b|\u0926\u093f\u0916\u093e\u0913)$/i;
  const navValue = value
    .replace(suffix, "")
    .replace(/^(?:open|show|go to|switch to)\s+/i, "");
  for (const [section, aliases] of Object.entries(sectionNames)) {
    for (const alias of [...aliases].sort((a, b) => b.length - a.length)) {
      if (
        new RegExp("^" + esc(alias) + "(?:\\s+(?:tab|section))?$", "i").test(
          navValue,
        )
      )
        return { section, remainder: "" };
    }
  }
  return navigationCommand(value);
}
export function planAssistantCommand(
  input: string,
  current?: Form,
  targetKey?: string,
): AssistantPlan {
  const text = polite(input),
    clean = cleanSpeech(text);
  if (
    !targetKey &&
    /^(?:(?:open|show|go to|start|complete|create|record|request|pay|approve|cancel|stop)\s+)?(?:billing|invoice|payment|refund|advance|charges?|packages?|discharge|\u092c\u093f\u0932\u093f\u0902\u0917|\u0921\u093f\u0938\u094d\u091a\u093e\u0930\u094d\u091c|\u0930\u093f\u092b\u0902\u0921|\u092d\u0941\u0917\u0924\u093e\u0928)(?:\s|$)/i.test(
      text,
    )
  )
    return {
      kind: "help",
      reply:
        "Billing and discharge are not available in this app. I can help with registration, admission and patient care.",
    };
  if (!text)
    return {
      kind: "help",
      reply:
        "Tell me a reading or the section you need. For example: BP 120/80 aur pulse 72 bhar do.",
    };
  if (text.length > 3000)
    return {
      kind: "clarify",
      reply:
        "That request is too long. Tell me one form or a few readings at a time.",
    };
  if (
    /^(?:cancel|stop|never mind|ruko|band karo|\u0930\u0941\u0915\u094b)$/i.test(
      text,
    )
  )
    return { kind: "cancel", reply: "Cancelled. Nothing was saved." };
  if (
    /^(?:help|what can you do|madad|kya kar sakte ho|\u092e\u0926\u0926)$/i.test(
      text,
    )
  )
    return {
      kind: "help",
      reply:
        "I can open IPD sections and prepare values for the selected patient. Tell me the readings, or say nursing care kholo. You review changes before saving.",
    };
  if (
    /^(?:(?:save|submit)(?:\s+(?:form|this form|it|this))?(?:\s+(?:kar do|karo))?|\u0938\u0947\u0935\s+\u0915\u0930\s+\u0926\u094b)$/i.test(
      text,
    )
  )
    return { kind: "save", reply: "Review the current form before saving." };
  if (
    /\b(?:change|switch|open)\s+(?:the\s+)?patient\b|\bpatient\s+(?:id\s*)?\d+/i.test(
      text,
    )
  )
    return {
      kind: "clarify",
      reply:
        "I work with the patient shown above. To work on someone else, choose that patient from the IPD list first.",
    };
  if (targetKey && current)
    return { kind: "fill", section: current.id, command: input, targetKey };
  if (current && !/^(?:open|show|go to|switch to)\s+/i.test(text)) {
    const literal = parseAssistantFields(input, current.fields);
    if (
      Object.keys(literal.values).some((key) =>
        current.fields.some(
          (f) => f.key === key && (!f.format || f.format === "text"),
        ),
      )
    )
      return { kind: "fill", section: current.id, command: input };
  }
  const nav = conversationalNavigation(text);
  if (nav)
    return {
      kind: "navigate",
      section: nav.section,
      command: nav.remainder
        ? nav.section === "notes"
          ? "notes " + nav.remainder
          : conversationalValues(nav.remainder)
        : "",
    };
  const command = conversationalValues(text),
    normalized = cleanSpeech(command);
  const vital =
    /\b(?:bp|b p|blood pressure|temperature|temp|pulse|heart rate|respiratory rate|rbs|sugar|glucose|oxygen|spo2|systolic|diastolic|bukhar|tapman|dhadkan)\b|\u092c\u0940\u092a\u0940|\u092a\u0932\u094d\u0938|\u0924\u093e\u092a\u092e\u093e\u0928|\u0936\u0941\u0917\u0930|\u0911\u0915\u094d\u0938\u0940\u091c\u0928/.test(
      normalized,
    );
  const intake =
    /\b(?:fluid|fluids|tpn|feed|urine|peshab|intake|output)\b|\u092f\u0942\u0930\u093f\u0928|\u092a\u0947\u0936\u093e\u092c|\u092b\u094d\u0932\u0942\u0907\u0921|\u092b\u0940\u0921/.test(
      normalized,
    );
  if (vital && intake)
    return {
      kind: "clarify",
      reply:
        "That includes both vitals and intake/output. Which section should we fill first?",
      sections: ["vitals", "intake"],
    };
  if (vital || intake) {
    const section = vital ? "vitals" : "intake";
    return {
      kind: current?.id === section ? "fill" : "navigate",
      section,
      command,
    };
  }
  if (current) {
    const parsed = parseAssistantFields(command, current.fields);
    if (
      Object.keys(parsed.values).length ||
      parsed.issues.some((issue) => !issue.startsWith("Name a field"))
    )
      return { kind: "fill", section: current.id, command };
    const texts = current.fields.filter(
      (f) => !f.format || f.format === "text",
    );
    if (
      texts.length === 1 &&
      !/^(?:delete|remove|cancel|refund|pay|why|how|what|stop|discharge|kya|kaise)\b/i.test(
        clean,
      )
    )
      return {
        kind: "fill",
        section: current.id,
        command: input,
        targetKey: texts[0].key,
      };
    return {
      kind: "clarify",
      reply:
        "Which field should I fill with that text? Choose a field below, or tell me its name.",
    };
  }
  return {
    kind: "clarify",
    reply:
      "Tell me which section you need, such as vitals, nursing care or Auto Care.",
    sections: ipdSections
      .filter((s) =>
        ["vitals", "intake", "nursing", "notes", "auto-care"].includes(s.key),
      )
      .map((s) => s.key),
  };
}

export function bestAssistantTarget(
  input: string,
  forms: Form[],
  preferredId?: string,
) {
  const ranked = forms.map((form) => ({
    form,
    score: Object.keys(
      parseAssistantFields(conversationalValues(input), form.fields).values,
    ).length,
  }));
  const max = Math.max(0, ...ranked.map((row) => row.score));
  if (!max) return forms.find((form) => form.id === preferredId);
  const tied = ranked.filter((row) => row.score === max);
  return (
    (
      tied.find((row) => row.form.id === preferredId) ||
      (tied.length === 1 ? tied[0] : undefined)
    )?.form || forms.find((form) => form.id === preferredId)
  );
}
