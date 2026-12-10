import { isInternalTechnicalId, RecordData } from "../../core/contracts";

export type HrReportSection = {
  title: string;
  items: RecordData[];
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeKey(key: string) {
  return (
    !/token|password|secret|accessinfo|configuration|faceimage|base64|selfie|photo/i.test(
      key,
    ) && !isInternalTechnicalId(key)
  );
}

function reportEntries(
  value: unknown,
  prefix = "",
  depth = 0,
): [string, string][] {
  if (depth > 4 || value == null) return [];
  if (Array.isArray(value)) {
    if (value.every((item) => item === null || typeof item !== "object"))
      return prefix ? [[prefix, value.map(String).join(", ")]] : [];
    return value.flatMap((item, index) =>
      reportEntries(item, `${prefix || "Item"} ${index + 1}`, depth + 1),
    );
  }
  if (typeof value !== "object") return prefix ? [[prefix, String(value)]] : [];
  return Object.entries(value as RecordData).flatMap(([key, item]) => {
    if (!safeKey(key) || item == null) return [];
    const label = [
      prefix,
      key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "),
    ]
      .filter(Boolean)
      .join(" / ");
    if (typeof item === "object") return reportEntries(item, label, depth + 1);
    return [[label, String(item)] as [string, string]];
  });
}

export function buildHrReportHtml(
  title: string,
  sections: HrReportSection[],
  employeeName = "",
  employeeId = "",
  generatedAt = new Date(),
) {
  const renderedSections = sections
    .filter((section) => section.items.length > 0)
    .map((section) => {
      const entries = section.items.flatMap((item, index) => {
        const values = reportEntries(item);
        return values.map(([label, value]) => ({
          item: section.items.length > 1 ? `Record ${index + 1}` : "",
          label,
          value,
        }));
      });
      if (!entries.length) return "";
      return `<section><h2>${escapeHtml(section.title)}</h2><table><thead><tr><th>Record</th><th>Field</th><th>Value</th></tr></thead><tbody>${entries
        .map(
          (entry) =>
            `<tr><td>${escapeHtml(entry.item)}</td><td>${escapeHtml(entry.label)}</td><td>${escapeHtml(entry.value)}</td></tr>`,
        )
        .join("")}</tbody></table></section>`;
    })
    .filter(Boolean)
    .join("");
  if (!renderedSections)
    throw new Error("There is no My HR data available to print.");
  const generated = generatedAt.toLocaleString("en-IN");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>@page{size:auto;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172033;font-size:10pt;margin:0}header{border-bottom:2px solid #0f766e;padding-bottom:12px;margin-bottom:18px}h1{font-size:20pt;margin:0 0 7px}h2{font-size:13pt;margin:20px 0 8px;color:#0f766e}p,footer{font-size:9pt;color:#596579;margin:4px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #d8dee8;padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f1f5f9;font-weight:700}tr{break-inside:avoid}section{break-inside:auto}footer{margin-top:20px;text-align:right}@media print{h2{break-after:avoid}}</style></head><body><header><h1>${escapeHtml(title)}</h1>${employeeName ? `<p>Employee: ${escapeHtml(employeeName)}</p>` : ""}${employeeId ? `<p>Employee ID: ${escapeHtml(employeeId)}</p>` : ""}<p>Generated: ${escapeHtml(generated)}</p></header>${renderedSections}<footer>SmartBuddy · My HR</footer></body></html>`;
}
