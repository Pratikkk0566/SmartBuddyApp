import {
  isInternalTechnicalId,
  record,
  text,
  type RecordData,
} from "../../core/contracts";
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** Shared dynamic hospital/branch letterhead for every IPD print surface. */
export function commonPrintHeaderHtml(
  letterhead: RecordData = {},
  patient: RecordData = {},
) {
  const hospital =
      text(letterhead, "hospname", "hospitalName", "name") ||
      text(patient, "hospitalName", "clinicName") ||
      "SmartCare Hospital",
    subtitle = text(letterhead, "subtitle", "clinicName", "branchName"),
    address = text(letterhead, "address", "locationName", "city"),
    phone = [
      text(letterhead, "landlineNo", "landline", "contact_no"),
      text(letterhead, "contactNo", "contactNumber"),
    ]
      .filter(Boolean)
      .join(" / "),
    email = text(letterhead, "emailId", "email"),
    website = text(letterhead, "website"),
    contact = [phone, email, website].filter(Boolean).join(" · ");
  return `<header class="header"><div class="hospital">${escape(hospital)}</div>${subtitle ? `<div class="subtitle">${escape(subtitle)}</div>` : ""}${address ? `<div class="contact">${escape(address)}</div>` : ""}${contact ? `<div class="contact">${escape(contact)}</div>` : ""}</header>`;
}

export function ipdReportHtml(
  title: string,
  patient: RecordData,
  sections: { title: string; data: unknown }[],
  letterhead: RecordData = {},
) {
  function render(value: unknown, depth = 0): string {
    if (depth > 7) return "";
    if (Array.isArray(value))
      return value
        .map(
          (item) => '<div class="entry">' + render(item, depth + 1) + "</div>",
        )
        .join("");
    if (value && typeof value === "object")
      return Object.entries(record(value))
        .filter(
          ([key, v]) =>
            v != null &&
            v !== "" &&
            !/token|password|secret|accessinfo|configuration|fileDataUrl/i.test(
              key,
            ) &&
            !isInternalTechnicalId(key),
        )
        .map(
          ([key, v]) =>
            '<div class="row"><strong>' +
            escape(key.replace(/_/g, " ")) +
            "</strong>" +
            (typeof v === "object"
              ? render(v, depth + 1)
              : "<span>" +
                escape(
                  String(v)
                    .replace(/<[^>]*>/g, " ")
                    .replace(/&nbsp;/g, " "),
                ) +
                "</span>") +
            "</div>",
        )
        .join("");
    return escape(value);
  }
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' +
    escape(title) +
    "</title><style>@page{size:A4;margin:18mm}body{font-family:Arial,sans-serif;font-size:11px;color:#172343}.header{border-bottom:2px solid #252b88;padding-bottom:8px;margin-bottom:14px}.hospital{font-size:19px;font-weight:700}.subtitle{font-size:13px;font-weight:600;color:#34436a;margin-top:3px}.contact{font-size:10px;color:#586684;margin-top:3px}h1{color:#252b88}h2{font-size:14px;border-bottom:1px solid #ddd;padding-top:18px}.row{display:flex;gap:16px;margin:5px 0;break-inside:avoid}.row strong{min-width:150px;max-width:220px}.entry{border-bottom:1px solid #eee;padding:8px 0}span{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body>" +
    commonPrintHeaderHtml(letterhead, patient) +
    "<h1>" +
    escape(title) +
    "</h1><p>" +
    escape(text(patient, "patient_name", "patientname", "name")) +
    (text(patient, "uhid") ? " | UHID: " + escape(text(patient, "uhid")) : "") +
    (text(patient, "ipdseqno", "ipdno") ? " | IPD: " + escape(text(patient, "ipdseqno", "ipdno")) : "") +
    (text(patient, "admissionid", "admissionId", "addmission_id") ? " | Admission " + escape(text(patient, "admissionid", "admissionId", "addmission_id")) : "") +
    "</p>" +
    sections
      .map((s) => "<h2>" + escape(s.title) + "</h2>" + render(s.data))
      .join("") +
    "</body></html>"
  );
}

/**
 * Print-friendly Treatment Record matching SmartCare's daily treatment sheet.
 * The web sheet is a set of fixed clinical tables; keeping the same sections
 * here makes the native PDF useful to nursing staff instead of dumping JSON.
 */
export function treatmentReportHtml(
  patient: RecordData,
  source: unknown,
  letterhead: RecordData = {},
) {
  const data = record(source),
    from = reportDate(data.__from),
    to = reportDate(data.__to),
    patientName = reportValue(patient, "patient_name", "patientname", "name"),
    uhid = reportValue(patient, "uhid", "UHID"),
    ward = reportValue(patient, "wardname", "wardName"),
    bed = reportValue(patient, "bedname", "bedName"),
    address = reportValue(patient, "address"),
    contact = reportValue(patient, "contact_number", "contactNumber", "contact"),
    age = reportValue(patient, "age", "patient_age"),
    gender = reportValue(patient, "gender", "sex"),
    admissionDate = reportDate(text(patient, "admissiondate", "admissionDate"));
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const cell = (value: unknown) => reportRichText(value) || "-";
  const table = (headers: string[], body: string[][], empty = "No records for the selected range.") => {
    const rows = body.length
      ? body.map((row) => `<tr>${headers.map((_, i) => `<td>${cell(row[i])}</td>`).join("")}</tr>`).join("")
      : `<tr><td class="empty" colspan="${headers.length}">${reportEscape(empty)}</td></tr>`;
    return `<table class="grid"><thead><tr>${headers.map((h) => `<th>${reportEscape(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  };
  const medicine = list(data.prescriptionTreatementGivenList).map((item) => {
    const row = record(item), doses = list(row.dosageList);
    const doseCells = doses.flatMap((dose) => [text(record(dose), "doseGivenTime", "time"), text(record(dose), "userId", "userid")]);
    return [
      text(row, "saleProdctName", "medicineName") || "-",
      text(row, "saleQty", "requestedQuantity", "quantity") || "-",
      text(row, "dosage", "frequency") || "-",
      text(row, "frequency", "instruction") || "-",
      ...doseCells,
    ];
  });
  const medicineDoseCount = Math.max(1, ...list(data.prescriptionTreatementGivenList).map((item) => list(record(item).dosageList).length));
  const medicineHeaders = ["Medicine Name", "Qty", "Frequency", "Instruction", ...Array.from({ length: medicineDoseCount }, (_, i) => `Dose ${i + 1}`), ...Array.from({ length: medicineDoseCount }, (_, i) => `User ${i + 1}`)];
  const medicineRows = medicine.map((row) => {
    const fixed = row.slice(0, 4), doses = row.slice(4), cells: string[] = [...fixed];
    for (let i = 0; i < medicineDoseCount; i++) cells.push(doses[i * 2] || "-", doses[i * 2 + 1] || "-");
    return cells;
  });
  const investigation = list(data.investigationTreatementGivenList).map((item) => {
    const row = record(item), dates = list(row.requestedDate).map(String), values = list(row.observeValuesList);
    return `<h3>${reportEscape(text(row, "investigationTypeName", "name") || "Investigation")}</h3>${table(["Names", ...dates], list(values).map((value) => list(record(value).observeValuesList).map(String)))}`;
  }).join("") || table(["Names", "Date"], []);
  const nursing = list(data.nursingTreatmentGivenList).map((item) => {
    const row = record(item), doses = list(row.dosageList);
    return [text(row, "taskName", "taskname"), ...doses.flatMap((dose) => [text(record(dose), "doseGivenTime", "time"), text(record(dose), "userId", "userid")]), text(row, "notes")];
  });
  const nursingDoseCount = Math.max(1, ...list(data.nursingTreatmentGivenList).map((item) => list(record(item).dosageList).length));
  const nursingHeaders = ["Nursing Care", ...Array.from({ length: nursingDoseCount }, (_, i) => `Time ${i + 1}`), ...Array.from({ length: nursingDoseCount }, (_, i) => `User ${i + 1}`), "Notes"];
  const nursingRows = nursing.map((row) => { const cells = [row[0] || "-"]; for (let i = 0; i < nursingDoseCount; i++) cells.push(row[1 + i * 2] || "-", row[2 + i * 2] || "-"); cells.push(row[row.length - 1] || "-"); return cells; });
  const consultant = list(data.consultantList).map((item) => { const row = record(item); return [text(row, "consultantName", "name"), text(row, "time"), text(row, "fees"), text(row, "status") === "1" || text(row, "status").toLowerCase() === "true" ? "Visited" : "Not visited", text(row, "payment") === "1" || text(row, "payment").toLowerCase() === "true" ? "Paid" : "Not paid"]; });
  const transfer = list(data.ipdBedLog).map((item) => { const row = record(item); return [text(row, "wardname", "wardName") + " / " + text(row, "bedname", "bedName"), text(row, "fromDateTime"), text(row, "toDateTime"), text(row, "duaration", "duration"), text(row, "userID", "userId")]; });
  const plans = list(data.nursingPlanDTOs).map((item) => { const row = record(item); return [text(row, "subjective"), text(row, "objective"), text(row, "diagnosis"), text(row, "planning"), text(row, "intervention"), text(row, "evaluation")]; });
  const notes = list(data.dayToDayNotesList).map((item) => {
    const row = record(item);
    const dayVal = row.day !== undefined && row.day !== null && String(row.day).trim() !== "" ? String(row.day) : "null";
    const userNameVal = text(row, "userName", "username") || "null";
    const deptVal = text(row, "userDepartmentName", "departmentName", "department") || "null";
    const createdByVal = text(row, "createdByUserId", "createdBy") || "null";
    return [
      reportDate(row.date),
      dayVal,
      userNameVal,
      deptVal,
      createdByVal,
      text(row, "notes") || "-",
    ];
  });
  const observation = (value: unknown, label: string) => {
    const root = record(value),
      headers = list(root.patientVitalsHeader).map(String),
      body = list(root.patientVitalsDTOsBody).map((item) =>
        list(record(item).findings).map(String),
      );
    return `<h2>${label}</h2>${table(["Entry", ...headers], body)}`;
  };
  const selectedType = text(data, "__type") || "0";
  const hasVitals = list(record(data.patientVitalsDTO).patientVitalsDTOsBody).length > 0;
  const hasIntake = list(record(data.patientIntakeOutput).patientVitalsDTOsBody).length > 0;
  const hasInvestigation = list(data.investigationTreatementGivenList).length > 0;

  const sectionEntries: [string, string, boolean][] = [
    ["1", `<h2>Medicine Care</h2>${table(medicineHeaders, medicineRows)}`, medicineRows.length > 0],
    ["2", `<h2>Investigation</h2>${investigation}`, hasInvestigation],
    ["3", `<h2>Nursing Care</h2>${table(nursingHeaders, nursingRows)}`, nursingRows.length > 0],
    ["4", `<h2>Dietary Care</h2>${table(["Morning", "Breakfast", "Mid Morning", "Lunch", "After Lunch", "Tea Time", "Evening Snacks", "Dinner", "Bedtime"], [])}`, false],
    ["5", `<h2>Consultant Visited</h2>${table(["Consultant Visited", "Time", "Fees", "Status", "Payment"], consultant)}`, consultant.length > 0],
    ["6", `<h2>Blood Bank</h2>${table(["Blood Group", "Unit", "Allotted", "Allotted Time"], [])}`, false],
    ["7", `<h2>Transfer Advice</h2>${table(["Ward / Bed", "From Date", "To Date", "Duration", "User ID"], transfer)}`, selectedType === "0" || transfer.length > 0],
    ["8", observation(data.patientVitalsDTO, "Vitals"), hasVitals],
    ["9", observation(data.patientIntakeOutput, "Intake Assessment"), hasIntake],
    ["10", `<h2>Equipment Used</h2>${table(["Name", "Mode", "Ltr.", "Date Time", "User ID"], [])}`, false],
    ["11", `<h2>Catheter &amp; Tube Care</h2>${table(["Name", "Date Time", "User ID"], [])}`, false],
    ["12", `<h2>Intake / Output</h2>${table(["Field", "Value", "Date Time"], [])}` , false],
    ["13", `<h2>IV</h2>${table(["Name"], [])}`, false],
    ["14", `<h2>Ventilator</h2>${table(["Mode", "Date Time", "User ID"], [])}`, false],
    ["15", `<h2>Nursing Care Plan</h2>${table(["Subjective care", "Objective care", "Diagnosis care", "Planning care", "Intervention care", "Evaluation care"], plans)}`, plans.length > 0],
    ["16", `<h2>Medication Chart</h2>${table(medicineHeaders, medicineRows)}`, medicineRows.length > 0],
    ["17", `<h2>Day to Day Notes</h2>${table(["DateTime", "Day", "User Name", "Department", "Created By", "Notes"], notes)}`, notes.length > 0],
  ];

  const matchedSections = selectedType === "0"
    ? sectionEntries.filter(([, , hasRecords]) => hasRecords).map(([, html]) => html)
    : sectionEntries.filter(([type]) => selectedType === type).map(([, html]) => html);

  const sections = matchedSections.length
    ? matchedSections.join("")
    : `<div class="empty" style="padding:24px;border:1px dashed #cbd3df;margin-top:10px">No treatment records recorded for the selected range.</div>`;

  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Daily Treatment Record</title><style>
@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#172343;font-family:Arial,Helvetica,sans-serif;font-size:9.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{width:100%;max-width:190mm;margin:0 auto;background:#fff;padding:0}.header{border-bottom:2px solid #252b88;padding-bottom:6px;margin-bottom:8px}.hospital{font-size:16px;font-weight:700;color:#172343}.subtitle{font-size:11px;font-weight:600;color:#34436a;margin-top:2px}.contact{font-size:8.5px;color:#586684;margin-top:2px}.sub{text-align:center;color:#586684;font-size:9.5px;margin-top:3px}.title{text-align:center;font-size:14px;margin:4px 0 8px;color:#172343;letter-spacing:0.5px}.meta{display:grid;grid-template-columns:1fr 1fr;border:1px solid #aab4c4;margin-bottom:8px}.meta div{display:grid;grid-template-columns:105px 1fr;padding:3px 5px;border-bottom:1px solid #d9e0ea}.meta div:nth-last-child(-n+2){border-bottom:0}.meta b{font-size:8.5px;text-transform:uppercase;color:#405275}.meta span{font-weight:600;font-size:9px}.filters{display:flex;gap:20px;background:#f3f5f8;border:1px solid #d9e0ea;padding:5px 8px;margin-bottom:8px;font-size:9px}h2{font-size:11px;font-weight:700;color:#172343;margin:10px 0 3px;padding-bottom:2px;border-bottom:1.5px solid #252b88;break-after:avoid-page;page-break-after:avoid}h3{font-size:10px;font-weight:700;color:#252b88;margin:6px 0 2px}.grid{width:100%;border-collapse:collapse;margin:4px 0 8px;word-break:break-word}.grid th{background:#e9edf4;text-align:left;border:1px solid #aab4c4;padding:4px 6px;font-size:8.5px;font-weight:700}.grid td{border:1px solid #cbd3df;padding:4px 6px;vertical-align:top;font-size:8.5px}.grid tr:nth-child(even){background:#fbfcfe}.empty{text-align:center;color:#68758f;padding:8px}.footer{margin-top:14px;border-top:1px solid #cbd3df;padding-top:6px;display:flex;justify-content:space-between;color:#586684;font-size:8.5px}@media print{html,body{width:100%;margin:0;padding:0;background:#fff}.sheet{width:100%;max-width:100%;margin:0;padding:0}}
</style></head><body><main class="sheet">${commonPrintHeaderHtml(letterhead, patient)}<div class="sub">Daily inpatient treatment record</div><h1 class="title">DAILY TREATMENT RECORD</h1><section class="meta"><div><b>UHID</b><span>${reportEscape(uhid)}</span></div><div><b>Age / Gender</b><span>${reportEscape(age)} / ${reportEscape(gender)}</span></div><div><b>Patient Name</b><span>${reportEscape(patientName)}</span></div><div><b>Date</b><span>${reportEscape(admissionDate)}</span></div><div><b>Ward / Bed</b><span>${reportEscape(ward)} / ${reportEscape(bed)}</span></div><div><b>Contact</b><span>${reportEscape(contact)}</span></div><div><b>Address</b><span>${reportEscape(address)}</span></div><div><b>Admission</b><span>${reportEscape(text(patient, "admissionid"))}</span></div></section><div class="filters"><span><b>From:</b> ${reportEscape(from)}</span><span><b>To:</b> ${reportEscape(to)}</span><span><b>Record:</b> ${reportEscape(text(data, "__recordLabel") || "Select All")}</span></div>${sections}<footer class="footer"><span>Printed from SmartBuddy IPD</span><span>${reportEscape(new Date().toLocaleString("en-GB"))}</span></footer></main></body></html>`;
}

const reportEscape = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");

const reportRichText = (value: unknown) => {
  const plain = String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li|tr)>/gi, "\n")
    // Strip markup tags, but keep clinical values such as "<650>" as text.
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
  return reportEscape(plain).replace(/\n/g, "<br/>");
};

const reportValue = (row: RecordData, ...keys: string[]) => text(row, ...keys) || "-";

function reportDate(value: unknown) {
  const raw = String(value ?? "").trim();
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]} ${iso[4]}:${iso[5]}${iso[6] ? `:${iso[6]}` : ""}`;
  const dmy = /^(\d{2})[-/]?(\d{2})[-/]?(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw);
  if (dmy) return `${dmy[1]}/${dmy[2]}/${dmy[3]}${dmy[4] ? ` ${dmy[4]}:${dmy[5]}${dmy[6] ? `:${dmy[6]}` : ""}` : ""}`;
  return raw || "-";
}

/** A4 investigation report matching the SmartCare web report hierarchy. */
export function investigationReportHtml(
  patient: RecordData,
  report: RecordData,
  letterhead: RecordData = {},
  printedBy = "",
) {
  const parameters = Array.isArray(report.parameterlist)
    ? report.parameterlist.filter((item) => item && typeof item === "object") as RecordData[]
    : [];
  const patientName = text(report, "patientName", "patient_name") || text(patient, "patient_name", "patientname", "name") || "-";
  const hospital = text(letterhead, "hospname", "hospitalName", "name") || "SmartCare Hospital";
  const subtitle = text(letterhead, "subtitle", "clinicName");
  const address = text(letterhead, "address");
  const phone = [text(letterhead, "landlineNo", "landline", "contact_no"), text(letterhead, "contactNo", "contactNumber")].filter(Boolean).join(" / ");
  const email = text(letterhead, "emailId", "email");
  const website = text(letterhead, "website");
  const testName = text(report, "testName", "test_name") || text(patient, "investigationName") || "Investigation Report";
  const department = text(report, "sectionName", "section_name", "labName");
  const rows = parameters.length
    ? parameters.map((parameter, index) => {
        const name = reportValue(parameter, "parameterName", "parameter_name", "name", "testName");
        const result = reportValue(parameter, "totalObtainedValue", "result", "value", "findings");
        const unit = reportValue(parameter, "parameterUnit", "unit", "unitName");
        const range = reportValue(parameter, "normalValue", "referenceRange", "normalRange", "criticalValue", "adultCriticalValue");
        const specimen = reportValue(parameter, "specimen", "specimenName");
        const method = reportValue(parameter, "testParameterMethod", "method");
        return `<tr><td><strong>${reportEscape(name)}</strong></td><td>${reportRichText(result)}</td><td>${reportRichText(range)}</td><td>${reportEscape(unit)}</td><td>${reportEscape(specimen)}</td><td>${reportEscape(method)}</td></tr>`;
      }).join("")
    : `<tr><td colspan="6" class="empty">No parameter values were returned for this investigation.</td></tr>`;
  const remark = reportValue(report, "remark", "remarks", "findings");
  const specimen = parameters.length ? reportValue(parameters[0], "specimen") : reportValue(report, "specimen");
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${reportEscape(testName)} - Investigation Report</title><style>
@page{size:A4;margin:10mm}*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:#172343;font-family:Arial,Helvetica,sans-serif;font-size:10px}.sheet{width:100%;max-width:190mm;margin:0 auto;background:#fff;padding:9mm 10mm 8mm;display:flex;flex-direction:column}.header{border-bottom:2px solid #252b88;padding-bottom:7px;margin-bottom:8px}.hospital{font-size:18px;font-weight:700;color:#172343}.subtitle{font-size:12px;font-weight:600;color:#34436a;margin-top:3px}.contact{font-size:9px;color:#586684;margin-top:3px;line-height:1.35}.reportTitle{text-align:center;font-size:15px;font-weight:700;letter-spacing:.4px;color:#172343;margin:8px 0 7px;text-transform:uppercase}.meta{width:100%;border-collapse:separate;border-spacing:0;border:1px solid #b8c4d8;border-radius:8px;overflow:hidden;margin-bottom:12px;background:#fff;box-shadow:0 2px 5px rgba(27,48,91,.08)}.meta td{padding:6px 8px;border-bottom:1px solid #dfe6f1;vertical-align:middle;font-size:10.5px;line-height:1.35}.meta tr:last-child td{border-bottom:0}.meta td:nth-child(odd){width:18%;font-size:9px;font-weight:700;letter-spacing:.25px;text-transform:uppercase;color:#405275;background:#eef3ff}.meta td:nth-child(even){width:32%;font-weight:600;color:#172343;background:#fff}.meta tr:nth-child(even) td:nth-child(even){background:#fbfdff}.section{text-align:center;font-size:11px;font-weight:700;color:#172343;text-transform:uppercase;margin:6px 0}.machine{text-align:center;font-size:11px;font-weight:700;color:#172343;text-transform:uppercase;margin:3px 0}.testName{text-align:center;text-decoration:underline;font-size:12px;font-weight:700;margin:4px 0 7px}.results{width:100%;border-collapse:collapse;margin-top:3px}.results th{background:#e9edf4;color:#172343;font-weight:700;text-align:left;border:1px solid #aab4c4;padding:5px}.results td{border:1px solid #cbd3df;padding:5px;vertical-align:top}.results tr:nth-child(even){background:#fbfcfe}.empty{text-align:center;color:#68758f;padding:12px}.remark{margin-top:10px;border-top:1px solid #d9dee8;padding-top:7px;line-height:1.45;white-space:pre-wrap}.remark b{display:block;margin-bottom:3px}.footer{margin-top:14px;border-top:1px solid #cbd3df;padding-top:8px;display:flex;justify-content:space-between;gap:20px;line-height:1.45}.footer strong{color:#273657}.printed{text-align:right;color:#586684}@media print{body{background:#fff}.sheet{max-width:none;padding:0}.no-print{display:none}}
</style></head><body><main class="sheet"><header class="header"><div class="hospital">${reportEscape(hospital)}</div>${subtitle !== "-" ? `<div class="subtitle">${reportEscape(subtitle)}</div>` : ""}${address !== "-" ? `<div class="contact">${reportEscape(address)}</div>` : ""}${phone || email !== "-" || website !== "-" ? `<div class="contact">${reportEscape(phone)}${phone && email !== "-" ? " · " : ""}${reportEscape(email)}${website !== "-" ? ` · ${reportEscape(website)}` : ""}</div>` : ""}</header><h1 class="reportTitle">${reportEscape(reportValue(report, "labName") || "Investigation Report")}</h1><table class="meta"><tbody><tr><td>UHID</td><td>${reportEscape(reportValue(report, "uhid", "patientuhid") || reportValue(patient, "uhid"))}</td><td>Patient Name</td><td>${reportEscape(patientName)}</td></tr><tr><td>Age / Gender</td><td>${reportEscape((reportValue(report, "age", "patientAge") || reportValue(patient, "age")) + " / " + (reportValue(report, "gender") || reportValue(patient, "gender")))}</td><td>Payee</td><td>${reportEscape(reportValue(report, "payee", "whopay") || reportValue(patient, "whopay"))}</td></tr><tr><td>Contact</td><td>${reportEscape(reportValue(report, "contactNo", "contact_no") || reportValue(patient, "contact"))}</td><td>Practitioner</td><td>${reportEscape(reportValue(report, "practitionerName", "practitioner_name", "referalName"))}</td></tr><tr><td>Request No</td><td>${reportEscape(reportValue(report, "investigationrequestId", "investigationRequestId", "requestNo"))}</td><td>Requested On</td><td>${reportEscape(reportDate(report.requestedDate || report.request_date))}</td></tr><tr><td>Collected On</td><td>${reportEscape(reportDate(report.collectedDate || report.collected_date))}</td><td>Reported On</td><td>${reportEscape(reportDate(report.reportedDate || report.reported_date || report.completedDate || report.completed_date))}</td></tr><tr><td>Location / Ward</td><td>${reportEscape(reportValue(report, "patientType", "location") || reportValue(patient, "wardname"))}</td><td>Ward / Bed</td><td>${reportEscape(reportValue(report, "wardBed", "ward_bed") || reportValue(patient, "bedname", "bedName"))}</td></tr><tr><td>Specimen</td><td>${reportEscape(specimen)}</td><td>Investigation ID</td><td>${reportEscape(reportValue(report, "investigationId", "investigation_id"))}</td></tr><tr><td>Address</td><td colspan="3">${reportEscape(reportValue(report, "address") || reportValue(patient, "address"))}</td></tr></tbody></table>${department !== "-" ? `<div class="section">Department of ${reportEscape(department)}</div>` : ""}${text(report, "machineName", "machine_name") ? `<div class="machine">TEST DONE BY ${reportEscape(text(report, "machineName", "machine_name"))}</div>` : ""}<div class="testName">${reportEscape(testName)}</div><table class="results"><thead><tr><th>TEST PARAMETERS</th><th>OBSERVED VALUE</th><th>BIOLOGICAL REFERENCE RANGE</th><th>UNIT</th><th>SPECIMEN</th><th>METHOD</th></tr></thead><tbody>${rows}</tbody></table>${remark !== "-" ? `<div class="remark"><b>Remark :</b>${reportRichText(remark)}</div>` : ""}<footer class="footer"><div><div><strong>Sr. Technician:</strong> ${reportEscape(reportValue(report, "approvedByUserName", "approvedBy"))}</div><div>${reportEscape(reportDate(report.completedDate || report.completed_date || report.reportedDate || report.reported_date))}</div><div><strong>Completed By:</strong> ${reportEscape(reportValue(report, "completedByUserName", "completedBy"))}</div><div><strong>Approved By:</strong> ${reportEscape(reportValue(report, "firstVerifierName", "approvedByUserName", "approvedBy"))}</div></div><div class="printed"><strong>Printed By:</strong> ${reportEscape(printedBy || "Staff")}<br/>${reportEscape(new Date().toLocaleString("en-GB"))}</div></footer></main></body></html>`;
}
