import {
  validObservationDate,
  validObservationTime,
  type MeasurementField,
} from "./model";
const small: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  panch: 5,
  paanch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  bees: 20,
  tees: 30,
  chalis: 40,
  pachas: 50,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  bahattar: 72,
  atthanve: 98,
  "\u0936\u0942\u0928\u094d\u092f": 0,
  "\u090f\u0915": 1,
  "\u0926\u094b": 2,
  "\u0924\u0940\u0928": 3,
  "\u091a\u093e\u0930": 4,
  "\u092a\u093e\u0902\u091a": 5,
  "\u091b\u0939": 6,
  "\u0938\u093e\u0924": 7,
  "\u0906\u0920": 8,
  "\u0928\u094c": 9,
  "\u0926\u0938": 10,
  "\u092c\u0940\u0938": 20,
  "\u0924\u0940\u0938": 30,
  "\u091a\u093e\u0932\u0940\u0938": 40,
  "\u092a\u091a\u093e\u0938": 50,
  "\u0938\u093e\u0920": 60,
  "\u0938\u0924\u094d\u0924\u0930": 70,
  "\u0905\u0938\u094d\u0938\u0940": 80,
  "\u0928\u092c\u094d\u092c\u0947": 90,
  "\u092c\u0939\u0924\u094d\u0924\u0930": 72,
  "\u0905\u091f\u094d\u0920\u093e\u0928\u0935\u0947": 98,
};
const hindiUnits: Record<string, string> = {
  "\u092e\u093f\u0932\u0940\u0932\u0940\u091f\u0930": "ml",
  "\u092e\u093f\u0932\u093f\u0932\u0940\u091f\u0930": "ml",
  "\u092a\u094d\u0930\u0924\u093f\u0936\u0924": "percent",
  "\u0921\u093f\u0917\u094d\u0930\u0940": "degrees",
  "\u0938\u0947\u0932\u094d\u0938\u093f\u092f\u0938": "celsius",
  "\u092b\u093e\u0930\u0947\u0928\u0939\u093e\u0907\u091f": "fahrenheit",
  "\u092c\u0940\u092a\u0940\u090f\u092e": "bpm",
};
export function cleanSpeech(value: string) {
  return value
    .normalize("NFKC")
    .replace(
      /\u092e\u093f\u0932\u0940\u0932\u0940\u091f\u0930|\u092e\u093f\u0932\u093f\u0932\u0940\u091f\u0930|\u092a\u094d\u0930\u0924\u093f\u0936\u0924|\u0921\u093f\u0917\u094d\u0930\u0940|\u0938\u0947\u0932\u094d\u0938\u093f\u092f\u0938|\u092b\u093e\u0930\u0947\u0928\u0939\u093e\u0907\u091f|\u092c\u0940\u092a\u0940\u090f\u092e/g,
      (word) => " " + hindiUnits[word] + " ",
    )
    .toLowerCase()
    .replace(/[\u0966-\u096f]/g, (char) => String(char.charCodeAt(0) - 0x0966))
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    .replace(/\bsp\s*o\s*(?:2|two)\b/g, "spo2")
    .trim();
}
function whole(tokens: string[]): number | null {
  if (!tokens.length) return null;
  const value = (token: string) =>
    /^\d+$/.test(token) ? Number(token) : small[token];
  if (
    tokens.every(
      (token) =>
        value(token) !== undefined && value(token) >= 0 && value(token) < 10,
    )
  )
    return Number(tokens.map((token) => value(token)).join(""));
  if (
    tokens.length >= 2 &&
    tokens.length <= 3 &&
    value(tokens[0]) > 0 &&
    value(tokens[0]) < 10 &&
    value(tokens[1]) >= 20 &&
    value(tokens[1]) % 10 === 0 &&
    (tokens.length === 2 || (value(tokens[2]) > 0 && value(tokens[2]) < 10))
  )
    return (
      value(tokens[0]) * 100 +
      value(tokens[1]) +
      (tokens.length === 3 ? value(tokens[2]) : 0)
    );
  let total = 0,
    current = 0,
    previous = "start";
  for (const token of tokens) {
    if (["and", "aur", "\u0914\u0930"].includes(token)) {
      if (previous !== "scale") return null;
      continue;
    }
    if (["hundred", "sau", "so", "\u0938\u094c"].includes(token)) {
      if (current > 99 || previous === "scale") return null;
      current = (current || 1) * 100;
      previous = "scale";
      continue;
    }
    if (
      ["thousand", "hazar", "hazaar", "\u0939\u091c\u093e\u0930"].includes(
        token,
      )
    ) {
      if (current >= 1000) return null;
      total += (current || 1) * 1000;
      current = 0;
      previous = "scale";
      continue;
    }
    const number = value(token);
    if (number === undefined || !Number.isSafeInteger(number)) return null;
    if (
      previous === "unit" ||
      previous === "large" ||
      (previous === "tens" && number >= 10)
    )
      return null;
    current += number;
    previous =
      number < 10
        ? "unit"
        : number % 10 === 0 && number < 100
          ? "tens"
          : "large";
  }
  return total + current;
}
export function spokenNumber(value: string): string | null {
  let input = cleanSpeech(value).replace(/^[\s:;=]+|[\s,;.!]+$/g, "");
  input = input
    .replace(/^(?:(?:is|equals?|value|reading|hai|of)\s+)+/, "")
    .replace(/\s+(?:hai|please|\u0939\u0948)$/g, "");
  if (
    !input ||
    /[,/+-]|\b(?:minus|negative|or|maybe|about|approximately|between|under|above|less|greater|to)\b/.test(
      input,
    )
  )
    return null;
  if (/^\d+(?:\.\d+)?$/.test(input))
    return Number.isFinite(Number(input)) &&
      Number(input) <= Number.MAX_SAFE_INTEGER
      ? input.replace(/^0+(?=\d)/, "")
      : null;
  const parts = input.split(
    /\s*(?:\bpoint\b|\bdot\b|\u0926\u0936\u092e\u0932\u0935|\.)\s*/,
  );
  if (parts.length > 2) return null;
  const integer = whole(parts[0].split(/\s+/).filter(Boolean));
  if (integer === null) return null;
  let result = String(integer);
  if (parts.length === 2) {
    const decimals = parts[1].split(/\s+/).filter(Boolean);
    if (!decimals.length) return null;
    const digits = decimals.map((token) =>
      /^\d+$/.test(token)
        ? token
        : small[token] !== undefined && small[token] < 10
          ? String(small[token])
          : null,
    );
    if (digits.some((token) => token === null)) return null;
    result += "." + digits.join("");
  }
  return Number.isFinite(Number(result)) && Number.isSafeInteger(integer)
    ? result
    : null;
}
function unitFamily(value: string) {
  const v = cleanSpeech(value).replace(/\s/g, "");
  if (/fahrenheit|\u00b0f|^f$/.test(v)) return "f";
  if (/celsius|centigrade|\u00b0c|^c$/.test(v)) return "c";
  if (/^(ml|milliliters?|millilitres?)$/.test(v)) return "ml";
  if (/^(l|liters?|litres?)$/.test(v)) return "l";
  if (/percent|%/.test(v)) return "%";
  if (/mmhg|millimetersofmercury/.test(v)) return "bp";
  if (/mg\/dl|mgdl/.test(v)) return "glucose";
  if (/bpm|beatsperminute|\/min|perminute/.test(v)) return "rate";
  return "";
}
function reading(
  value: string,
  field: MeasurementField,
): { value?: string; issue?: string } {
  if (field.key === "__date") {
    const result = spokenDate(value);
    return result
      ? { value: result }
      : {
          issue:
            "Say a clear date, for example 21 October 2026, or choose it on the calendar.",
        };
  }
  if (field.key === "__time") {
    const result = spokenTime(value);
    return result
      ? { value: result }
      : { issue: "Say a clear 24-hour time, for example 09:05." };
  }
  const original = cleanSpeech(value).replace(/^[\s:=]+|[\s,;.!]+$/g, "");
  const unitPattern =
    /(?:\s|\d)(degrees?\s*(?:fahrenheit|celsius|centigrade)|fahrenheit|celsius|centigrade|\u00b0\s*[fc]|percent(?:age)?|%|beats per minute|bpm|mmhg|millimeters of mercury|mg\/dl|mgdl|milliliters?|millilitres?|ml|liters?|litres?|per minute|\/min|degrees?|[fc])\s*$/;
  const match = unitPattern.exec(
    original.replace(/\s+(?:hai|\u0939\u0948)$/, ""),
  );
  let numeric = original;
  if (match) {
    const heard = unitFamily(match[1]),
      expected = unitFamily(field.unit);
    if (heard && (!expected || heard !== expected))
      return {
        issue:
          field.label +
          ": spoken unit does not match the displayed unit. Enter or convert it manually.",
      };
    numeric = original
      .slice(0, match.index + (original[match.index].match(/\d/) ? 1 : 0))
      .trim();
  }
  const result = spokenNumber(numeric);
  return result === null
    ? { issue: "Could not identify one clear number for " + field.label + "." }
    : { value: result };
}
function escape(value: string) {
  return value.replace(/[.*+?^\u0024{}()|[\]\\]/g, "\\$&");
}
export type SpeechReadings = {
  values: Record<string, string>;
  issues: string[];
  recognized: string[];
};
export function parseMeasurementSpeech(
  transcript: string,
  fields: MeasurementField[],
  targetId?: string,
): SpeechReadings {
  const input = cleanSpeech(transcript);
  const result: SpeechReadings = { values: {}, issues: [], recognized: [] };
  if (!input)
    return { ...result, issues: ["No speech was recognized. Please retry."] };
  const spans: {
    start: number;
    end: number;
    field?: MeasurementField;
    bp?: boolean;
  }[] = [];
  const candidates = [
    ...fields.flatMap((field) =>
      field.aliases.map((alias) => ({
        alias: cleanSpeech(alias),
        field,
        bp: false,
      })),
    ),
    ...[
      "blood pressure",
      "bp",
      "b p",
      "\u092c\u0940\u092a\u0940",
      "\u092c\u094d\u0932\u0921 \u092a\u094d\u0930\u0947\u0936\u0930",
    ].map((alias) => ({
      alias,
      field: undefined,
      bp: true,
    })),
  ].sort((a, b) => b.alias.length - a.alias.length);
  for (const candidate of candidates) {
    const expression = new RegExp(
      "(^|[^a-z0-9\\u0900-\\u097f])(" +
        escape(candidate.alias).replace(/\s+/g, "\\s+") +
        ")(?=$|[^a-z0-9\\u0900-\\u097f])",
      "g",
    );
    let found: RegExpExecArray | null;
    while ((found = expression.exec(input))) {
      const start = found.index + found[1].length,
        end = start + found[2].length;
      if (!spans.some((span) => start < span.end && end > span.start))
        spans.push({ start, end, field: candidate.field, bp: candidate.bp });
    }
  }
  spans.sort((a, b) => a.start - b.start);
  const seen = new Set<string>();
  const put = (field: MeasurementField, raw: string) => {
    if (targetId && field.id !== targetId) {
      result.issues.push(
        "You selected a different field. Say only the value for the selected field.",
      );
      return;
    }
    if (seen.has(field.id)) {
      delete result.values[field.id];
      result.issues.push(
        "More than one value was spoken for " +
          field.label +
          ". Enter it separately.",
      );
      return;
    }
    seen.add(field.id);
    const parsed = reading(raw, field);
    if (parsed.issue) result.issues.push(parsed.issue);
    else if (result.values[field.id] !== undefined) {
      delete result.values[field.id];
      result.issues.push(
        "More than one value was spoken for " +
          field.label +
          ". Enter it separately.",
      );
    } else {
      result.values[field.id] = parsed.value!;
      result.recognized.push(field.label);
    }
  };
  const duplicated = new Set<string>();
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i],
      raw = input
        .slice(span.end, spans[i + 1]?.start ?? input.length)
        .replace(/\s+(?:and|aur)\s*$/, "")
        .trim();
    if (span.bp) {
      const pair = raw
        .replace(/^(?:is|equals?)\s+/, "")
        .split(
          /\s*(?:\/|\bover\b|\bby\b|\bupon\b|\bslash\b|\bbata\b|\u092c\u091f\u093e)\s*/,
        );
      const sys = fields.find((field) => field.key === "systolicBp"),
        dia = fields.find((field) => field.key === "diastolicBp");
      if (pair.length !== 2 || !sys || !dia) {
        result.issues.push(
          "BP needs configured systolic and diastolic fields and two values, for example BP 120 over 80.",
        );
        continue;
      }
      put(sys, pair[0]);
      put(dia, pair[1]);
    } else if (span.field) {
      if (duplicated.has(span.field.id)) {
        delete result.values[span.field.id];
        continue;
      }
      if (result.values[span.field.id] !== undefined)
        duplicated.add(span.field.id);
      put(span.field, raw);
    }
  }
  if (!spans.length) {
    const target = fields.find((field) => field.id === targetId);
    if (target) put(target, input);
    else
      result.issues.push(
        "Tell me the field and value, or choose a field in the assistant.",
      );
  }
  if (Object.keys(result.values).length === 0 && !result.issues.length)
    result.issues.push("No supported values were recognized.");
  return result;
}
export function speechCommand(value: string) {
  const input = cleanSpeech(value).replace(/[.!]/g, "");
  if (/^(skip|next|pass|agla|aage)$/.test(input)) return "next";
  if (/^(back|previous|pichla)$/.test(input)) return "back";
  if (/^(stop|cancel|band|ruko)$/.test(input)) return "stop";
  return null;
}
export function spokenDate(value: string, now = new Date()): string | null {
  const input = cleanSpeech(value).replace(
    /^(?:date|collection date)\s*(?:is|:)?\s*/,
    "",
  );
  if (["today", "aaj", "\u0906\u091c"].includes(input))
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
  let result = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const index = months.findIndex((month) =>
      new RegExp("\\b" + month + "\\b").test(input),
    );
    if (index < 0) return null;
    const parts = input.split(months[index]);
    if (parts.length !== 2) return null;
    const day = spokenNumber(
        parts[0].trim().replace(/(\d)(st|nd|rd|th)\b/, "$1"),
      ),
      year = spokenNumber(parts[1].trim());
    if (!day || !year) return null;
    result =
      year +
      "-" +
      String(index + 1).padStart(2, "0") +
      "-" +
      day.padStart(2, "0");
  }
  try {
    return validObservationDate(result);
  } catch {
    return null;
  }
}
export function spokenTime(value: string): string | null {
  let input = cleanSpeech(value)
    .replace(/^(?:time|collection time)\s*(?:is|:)?\s*/, "")
    .replace(/\b([ap])\.m\.?$/g, "$1m");
  const suffix = /\s*(am|pm)$/.exec(input)?.[1];
  input = input.replace(/\s*(am|pm)$/, "").trim();
  const pairs: { hour: number; minute: number }[] = [];
  const colon = /^(\d{1,2})[:.](\d{2})$/.exec(input);
  if (colon) pairs.push({ hour: Number(colon[1]), minute: Number(colon[2]) });
  else {
    const words = input.split(/\s+/);
    if (words.length === 1) {
      const hour = spokenNumber(input);
      if (hour !== null) pairs.push({ hour: Number(hour), minute: 0 });
    } else
      for (let i = 1; i < words.length; i++) {
        const hour = spokenNumber(words.slice(0, i).join(" ")),
          minute = spokenNumber(words.slice(i).join(" "));
        if (
          hour !== null &&
          minute !== null &&
          Number(hour) < 24 &&
          Number(minute) < 60
        )
          pairs.push({ hour: Number(hour), minute: Number(minute) });
      }
  }
  const valid = pairs.filter(
    (pair) =>
      pair.hour >= 0 &&
      pair.hour < 24 &&
      pair.minute >= 0 &&
      pair.minute < 60 &&
      (!suffix || (pair.hour >= 1 && pair.hour <= 12)),
  );
  if (valid.length !== 1) return null;
  let { hour, minute } = valid[0];
  if (suffix) hour = (hour % 12) + (suffix === "pm" ? 12 : 0);
  try {
    return validObservationTime(
      String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0"),
    );
  } catch {
    return null;
  }
}
