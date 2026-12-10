import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { type DischargePatientItem } from "./discharge";
import { commonPrintHeaderHtml } from "../features/ipd/report-model";
import { loadInvestigationLetterhead } from "./ipd-orders";
import { request } from "../core/client";
import { ipdUrl } from "../config/ipd-api";

export interface DischargeReportOptions {
  patients: DischargePatientItem[];
  fromDate: string;
  toDate: string;
  statusLabel: string;
  payTypeLabel: string;
  searchQuery?: string;
  clinicName?: string;
  letterhead?: Record<string, unknown>;
}

/**
 * Standard DD-MM-YYYY date and timestamp formatting
 * Handles YYYY-MM-DD, ISO timestamps, Date objects, and existing strings
 */
export function formatDateDDMMYYYY(value: unknown, includeTime = false): string {
  if (!value) return "-";
  const str = String(value).trim();
  if (!str || str === "-" || str === "0" || str === "null" || str === "undefined") return "-";

  // Match ISO YYYY-MM-DD or YYYY/MM/DD with optional time
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(str);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, "0");
    const dd = isoMatch[3].padStart(2, "0");
    const timeStr = isoMatch[4]
      ? ` ${isoMatch[4].padStart(2, "0")}:${isoMatch[5]}${isoMatch[6] ? `:${isoMatch[6]}` : ""}`
      : "";
    return `${dd}-${mm}-${yyyy}${includeTime ? timeStr : ""}`;
  }

  // Match DMY DD-MM-YYYY or DD/MM/YYYY with optional time
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(str);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, "0");
    const mm = dmyMatch[2].padStart(2, "0");
    const yyyy = dmyMatch[3];
    const timeStr = dmyMatch[4]
      ? ` ${dmyMatch[4].padStart(2, "0")}:${dmyMatch[5]}${dmyMatch[6] ? `:${dmyMatch[6]}` : ""}`
      : "";
    return `${dd}-${mm}-${yyyy}${includeTime ? timeStr : ""}`;
  }

  // Date object or parseable string
  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime())) {
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    if (includeTime) {
      const hh = String(dt.getHours()).padStart(2, "0");
      const min = String(dt.getMinutes()).padStart(2, "0");
      const ss = String(dt.getSeconds()).padStart(2, "0");
      return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
    }
    return `${dd}-${mm}-${yyyy}`;
  }

  return str;
}

/**
 * Generate and share an Excel / CSV report for Discharge Dashboard
 * with DD-MM-YYYY date formats and metadata headers
 */
export async function exportDischargeExcel(options: DischargeReportOptions): Promise<boolean> {
  const { patients, fromDate, toDate, statusLabel, payTypeLabel, searchQuery, clinicName } = options;

  if (!patients || patients.length === 0) {
    throw new Error("No patient records to export.");
  }

  const escapeCsv = (str: unknown) => {
    if (str == null) return '""';
    const s = String(str).replace(/"/g, '""');
    return `"${s}"`;
  };

  const lines: string[] = [];

  // Header metadata block with DD-MM-YYYY dates
  lines.push(`${escapeCsv(clinicName || "SMARTCARE INPATIENT SYSTEM")} - DISCHARGE DASHBOARD REPORT`);
  lines.push(`Generated On,${escapeCsv(formatDateDDMMYYYY(new Date(), true))}`);
  lines.push(`Date Range,${escapeCsv(`${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}`)}`);
  lines.push(`Status Filter,${escapeCsv(statusLabel)}`);
  lines.push(`Payer Category,${escapeCsv(payTypeLabel)}`);
  if (searchQuery) {
    lines.push(`Search Query,${escapeCsv(searchQuery)}`);
  }
  lines.push(`Total Patients,${patients.length}`);
  lines.push(""); // Empty separator row

  // Table Column Headers matching web report
  const headers = [
    "Sr No",
    "IPD No",
    "UHID",
    "Patient Name",
    "Age",
    "Gender",
    "Pay By / Category",
    "Ward Name",
    "Bed Name",
    "Doctor / Consultant",
    "Discharge Form Status",
    "Discharge Form Time",
    "Pharmacy Clearance Status",
    "Pharmacy Clearance Time",
    "Billing Clearance Status",
    "Billing Clearance Time",
    "Nursing Advice Status",
    "Nursing Advice Time",
    "TAT (Turnaround Time)",
    "Discharge End Date/Time",
    "Discharge Date",
  ];
  lines.push(headers.map(escapeCsv).join(","));

  // Data rows with DD-MM-YYYY formatted dates and timestamps
  patients.forEach((item, index) => {
    const isFormDone = Number(item.disFormStatus) === 1;
    const isMedDone = Number(item.disMedicineStatus) === 1;
    const isBillDone = Number(item.disBillStatus) === 1;
    const isNurseDone = Number(item.disNursingStatus) === 1;

    const row = [
      index + 1,
      item.addmissionId || "",
      item.abrivationId || item.clientId || "",
      item.patientName || "",
      item.age || "",
      item.gender || "",
      item.payBy || item.whoPay || "",
      item.wardName || "",
      item.bedName || "",
      item.practitionerName || "",
      isFormDone ? "Completed" : "Pending",
      isFormDone && item.disFormTime ? formatDateDDMMYYYY(item.disFormTime, true) : "-",
      isMedDone ? "Cleared" : "Pending",
      isMedDone && item.disMdicineTime ? formatDateDDMMYYYY(item.disMdicineTime, true) : "-",
      isBillDone ? "Settled" : "Pending",
      isBillDone && item.disBillTime ? formatDateDDMMYYYY(item.disBillTime, true) : "-",
      isNurseDone ? "Cleared" : "Pending",
      isNurseDone && item.disNursingTime ? formatDateDDMMYYYY(item.disNursingTime, true) : "-",
      item.diffTime || "-",
      item.dischargeEndDate ? formatDateDDMMYYYY(item.dischargeEndDate, true) : "-",
      item.dischargeDate ? formatDateDDMMYYYY(item.dischargeDate, false) : "-",
    ];
    lines.push(row.map(escapeCsv).join(","));
  });

  const csvContent = "\uFEFF" + lines.join("\r\n"); // UTF-8 BOM for Excel compatibility

  const safeFrom = formatDateDDMMYYYY(fromDate).replace(/[^0-9a-zA-Z]/g, "-");
  const safeTo = formatDateDDMMYYYY(toDate).replace(/[^0-9a-zA-Z]/g, "-");
  const filename = `Discharge_Report_${safeFrom}_to_${safeTo}.csv`;

  // Browser / Web download handler
  if (Platform.OS === "web") {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  }

  // Native iOS / Android file share
  const fileUri = `${FileSystem.cacheDirectory}${filename}`;

  await FileSystem.writeAsStringAsync(fileUri, csvContent, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: "text/csv",
      dialogTitle: "Share Discharge Dashboard Excel / CSV Report",
      UTI: "public.comma-separated-values-text",
    });
    return true;
  }
  return false;
}

/**
 * Generate and share a high-quality PDF report for Discharge Dashboard
 * using the shared dynamic hospital letterhead and DD-MM-YYYY dates
 */
export async function exportDischargePDF(options: DischargeReportOptions): Promise<boolean> {
  const { patients, fromDate, toDate, statusLabel, payTypeLabel, searchQuery, clinicName } = options;

  if (!patients || patients.length === 0) {
    throw new Error("No patient records to export.");
  }

  // Load branch letterhead if not explicitly passed
  const letterhead =
    options.letterhead || (await loadInvestigationLetterhead().catch(() => ({})));

  const rowsHtml = patients
    .map((item, index) => {
      const isFormDone = Number(item.disFormStatus) === 1;
      const isMedDone = Number(item.disMedicineStatus) === 1;
      const isBillDone = Number(item.disBillStatus) === 1;
      const isNurseDone = Number(item.disNursingStatus) === 1;

      return `
        <tr class="${index % 2 === 1 ? "alt-row" : ""}">
          <td style="text-align: center; font-weight: bold;">${index + 1}</td>
          <td>
            <strong>IPD:</strong> ${item.addmissionId || "-"}<br/>
            <span class="subtext">UHID: ${item.abrivationId || item.clientId || "-"}</span>
          </td>
          <td>
            <strong>${item.patientName || "Patient"}</strong><br/>
            <span class="subtext">${item.age ? `${item.age} yrs` : ""} • ${item.gender || ""}</span>
          </td>
          <td>
            <strong>${item.wardName || "-"}</strong><br/>
            <span class="subtext">Bed: ${item.bedName || "-"}</span>
          </td>
          <td>
            ${item.practitionerName ? `Dr. ${item.practitionerName}` : "-"}<br/>
            <span class="badge ${item.payBy === "Self" ? "badge-self" : "badge-tpa"}">${item.payBy || "Self"}</span>
          </td>
          <td class="status-cell">
            <span class="pill ${isFormDone ? "pill-done" : "pill-pending"}">
              ${isFormDone ? "Done" : "Pending"}
            </span><br/>
            <span class="time-text">${isFormDone && item.disFormTime ? formatDateDDMMYYYY(item.disFormTime, true) : ""}</span>
          </td>
          <td class="status-cell">
            <span class="pill ${isMedDone ? "pill-done" : "pill-pending"}">
              ${isMedDone ? "Cleared" : "Pending"}
            </span><br/>
            <span class="time-text">${isMedDone && item.disMdicineTime ? formatDateDDMMYYYY(item.disMdicineTime, true) : ""}</span>
          </td>
          <td class="status-cell">
            <span class="pill ${isBillDone ? "pill-done" : "pill-pending"}">
              ${isBillDone ? "Settled" : "Pending"}
            </span><br/>
            <span class="time-text">${isBillDone && item.disBillTime ? formatDateDDMMYYYY(item.disBillTime, true) : ""}</span>
          </td>
          <td class="status-cell">
            <span class="pill ${isNurseDone ? "pill-done" : "pill-pending"}">
              ${isNurseDone ? "Cleared" : "Pending"}
            </span><br/>
            <span class="time-text">${isNurseDone && item.disNursingTime ? formatDateDDMMYYYY(item.disNursingTime, true) : ""}</span>
          </td>
          <td style="text-align: center; font-size: 10px;">
            <strong>${item.diffTime || "-"}</strong><br/>
            <span class="subtext">${item.dischargeDate ? formatDateDDMMYYYY(item.dischargeDate, false) : ""}</span>
          </td>
        </tr>
      `;
    })
    .join("");

  const commonHeaderHtml = commonPrintHeaderHtml(letterhead, { clinicName });

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Discharge Dashboard Report</title>
        <style>
          @page {
            size: A4 landscape;
            margin: 10mm 8mm;
          }
          * {
            box-sizing: border-box;
          }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #172343;
            margin: 0;
            padding: 0;
            font-size: 10px;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          /* Standard Common Header Styles matching IPD print surfaces */
          .header {
            border-bottom: 2px solid #252b88;
            padding-bottom: 6px;
            margin-bottom: 10px;
          }
          .hospital {
            font-size: 18px;
            font-weight: 700;
            color: #172343;
            letter-spacing: -0.3px;
          }
          .subtitle {
            font-size: 11.5px;
            font-weight: 600;
            color: #34436a;
            margin-top: 2px;
          }
          .contact {
            font-size: 8.5px;
            color: #586684;
            margin-top: 2px;
          }
          /* Report Title & Metadata Bar */
          .report-bar {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-bottom: 8px;
          }
          .report-title {
            font-size: 13px;
            font-weight: 700;
            color: #252b88;
            margin: 0;
            letter-spacing: 0.3px;
          }
          .report-sub {
            font-size: 9px;
            color: #586684;
            margin-top: 2px;
          }
          .report-meta-right {
            text-align: right;
            font-size: 8.5px;
            color: #586684;
            line-height: 1.4;
          }
          /* Active Filters Summary Box */
          .meta-box {
            background: #f3f5f8;
            border: 1px solid #d9e0ea;
            border-radius: 4px;
            padding: 6px 10px;
            margin-bottom: 10px;
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 6px;
            font-size: 9.5px;
          }
          .meta-item strong {
            color: #405275;
            display: block;
            font-size: 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 1px;
          }
          .meta-item span {
            color: #172343;
            font-weight: 600;
          }
          /* Data Table */
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 4px;
            word-break: break-word;
          }
          th {
            background: #e9edf4;
            color: #172343;
            font-weight: 700;
            font-size: 8.5px;
            text-align: left;
            padding: 5px 6px;
            border: 1px solid #aab4c4;
            text-transform: uppercase;
            letter-spacing: 0.3px;
          }
          td {
            padding: 4px 6px;
            border: 1px solid #cbd3df;
            vertical-align: top;
            font-size: 9px;
          }
          .alt-row {
            background-color: #fbfcfe;
          }
          .subtext {
            color: #586684;
            font-size: 8px;
          }
          .status-cell {
            text-align: center;
          }
          .pill {
            display: inline-block;
            padding: 1px 5px;
            border-radius: 3px;
            font-size: 8px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .pill-done {
            background: #dcfce7;
            color: #15803d;
            border: 1px solid #86efac;
          }
          .pill-pending {
            background: #f1f5f9;
            color: #64748b;
            border: 1px solid #cbd5e1;
          }
          .badge {
            display: inline-block;
            padding: 1px 4px;
            border-radius: 3px;
            font-size: 8px;
            font-weight: 600;
            margin-top: 2px;
          }
          .badge-self {
            background: #fef3c7;
            color: #b45309;
          }
          .badge-tpa {
            background: #e0e7ff;
            color: #4338ca;
          }
          .time-text {
            font-size: 7.5px;
            color: #586684;
            display: block;
            margin-top: 1px;
          }
          .footer {
            margin-top: 10px;
            padding-top: 5px;
            border-top: 1px solid #cbd3df;
            display: flex;
            justify-content: space-between;
            color: #586684;
            font-size: 8px;
          }
        </style>
      </head>
      <body>
        ${commonHeaderHtml}

        <div class="report-bar">
          <div>
            <div class="report-title">INPATIENT (IPD) DISCHARGE DASHBOARD REPORT</div>
            <div class="report-sub">Clearance Pipeline, Department Status &amp; Turnaround Times</div>
          </div>
          <div class="report-meta-right">
            <div><strong>Generated:</strong> ${formatDateDDMMYYYY(new Date(), true)}</div>
            <div><strong>Active Range:</strong> ${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}</div>
          </div>
        </div>

        <div class="meta-box">
          <div class="meta-item">
            <strong>Date Range (DD-MM-YYYY)</strong>
            <span>${formatDateDDMMYYYY(fromDate)} to ${formatDateDDMMYYYY(toDate)}</span>
          </div>
          <div class="meta-item">
            <strong>Workflow Status</strong>
            <span>${statusLabel}</span>
          </div>
          <div class="meta-item">
            <strong>Payer Category</strong>
            <span>${payTypeLabel}</span>
          </div>
          <div class="meta-item">
            <strong>Total Records</strong>
            <span style="color: #252b88; font-weight: 700;">${patients.length} Patient${patients.length !== 1 ? "s" : ""}</span>
          </div>
          ${
            searchQuery
              ? `
          <div class="meta-item" style="grid-column: span 4;">
            <strong>Active Search Filter</strong>
            <span>"${searchQuery}"</span>
          </div>`
              : ""
          }
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 25px; text-align: center;">#</th>
              <th style="width: 85px;">IPD / UHID</th>
              <th style="width: 140px;">Patient Details</th>
              <th style="width: 95px;">Ward &amp; Bed</th>
              <th style="width: 110px;">Doctor &amp; Pay</th>
              <th style="width: 80px; text-align: center;">1. Form</th>
              <th style="width: 80px; text-align: center;">2. Pharmacy</th>
              <th style="width: 80px; text-align: center;">3. Billing</th>
              <th style="width: 80px; text-align: center;">4. Nursing</th>
              <th style="width: 80px; text-align: center;">TAT / Date</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="footer">
          <div>SmartCare Clinical &amp; Hospital Operations • Inpatient Discharge Automation</div>
          <div>Printed from SmartBuddy IPD • Confidential Medical Record</div>
        </div>
      </body>
    </html>
  `;

  // Browser / Web print and save dialog
  if (Platform.OS === "web") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      throw new Error("Popup was blocked. Please allow popups to view and print the PDF report.");
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
    return true;
  }

  const printResult = await Print.printToFileAsync({
    html,
    base64: true,
  });

  const base64 = printResult?.base64;
  const uri = printResult?.uri;

  const safeFrom = formatDateDDMMYYYY(fromDate).replace(/[^0-9a-zA-Z]/g, "-");
  const safeTo = formatDateDDMMYYYY(toDate).replace(/[^0-9a-zA-Z]/g, "-");
  const pdfFilename = `Discharge_Report_${safeFrom}_to_${safeTo}.pdf`;
  const targetUri = `${FileSystem.cacheDirectory}${pdfFilename}`;

  // Write through FileSystem cache to guarantee Android scoped-storage share permission
  if (base64) {
    await FileSystem.writeAsStringAsync(targetUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  const shareUri = base64
    ? targetUri
    : uri && uri.startsWith("file://")
      ? uri
      : `file://${uri || ""}`;

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: "application/pdf",
      dialogTitle: "Share Discharge Dashboard PDF Report",
      UTI: "com.adobe.pdf",
    });
    return true;
  }
  return false;
}

/**
 * Print or share the individual patient's comprehensive Discharge Summary Card / Slip
 * Matching web DischargeCardPrint.js formatting and clinical data structure.
 */
export async function printOrShareDischargeCard(
  admissionId: string | number,
  fallbackPatient?: any,
  action: "print" | "share" = "print",
): Promise<boolean> {
  let cardData: any = {};
  try {
    const res = await request(ipdUrl("DISCHARGECARDPRINT", String(admissionId)));
    if (res && typeof res === "object") {
      cardData = (res as any).data || res;
    }
  } catch (err) {
    console.warn("DISCHARGECARDPRINT endpoint error, using fallback data:", err);
    cardData = fallbackPatient || {};
  }

  const patient = {
    ...fallbackPatient,
    ...cardData,
  };

  const letterhead = await loadInvestigationLetterhead().catch(() => ({}));
  const commonHeaderHtml = commonPrintHeaderHtml(letterhead as any);

  // Extract Patient Info
  const patientName =
    patient.patient_name ||
    patient.patientName ||
    patient.name ||
    "Patient";
  const uhid =
    patient.uhid ||
    patient.patientUhid ||
    patient.abrivationId ||
    patient.clientId ||
    "-";
  const ipdNo =
    patient.ipd_number ||
    patient.ipdNumber ||
    patient.addmissionId ||
    patient.admissionId ||
    String(admissionId);
  const age = patient.patient_age || patient.age || "-";
  const gender = patient.gender || patient.sex || "-";
  const wardName = patient.ward_name || patient.wardName || "-";
  const bedName = patient.bed_name || patient.bedName || "-";
  const consultant =
    patient.seenByDrName ||
    patient.practitioner_name ||
    patient.practitionerName ||
    patient.consultant_details?.doctor_name ||
    "-";
  const rmoName =
    patient.rmo_details?.doctor_name ||
    patient.rmoName ||
    "-";
  const admissionDate = formatDateDDMMYYYY(
    patient.admission_date || patient.admissionDate,
    true,
  );
  const dischargeDate = formatDateDDMMYYYY(
    patient.discharge_date || patient.dischargeDate || new Date(),
    true,
  );

  // Extract Clinical Fields
  const diagnosis =
    patient.final_diagnosis_text ||
    patient.diagnosis ||
    patient.provisional_diagnosis ||
    "-";
  const complaints =
    patient.chief_complaints ||
    patient.complaints ||
    patient.admission_summary ||
    "";
  const presentIllness = patient.presentillness || "";
  const pastHistory = patient.treatment_history || patient.pasthistory || "";
  const hospitalCourse = patient.hospitalcourse || "";
  const treatmentGiven = patient.treatment_given || "";
  const investigations = patient.investigation || "";
  const operativeNotes = patient.operative_notes || patient.operative_procedure || "";
  const dischargeAdvice = patient.discharge_adv_notes || patient.care_on_discharge || "";
  const dietAdvice = patient.dietary_advice || "";
  const physioAdvice = patient.physiotherapy_advice || "";
  const emergencyInfo = patient.emergencydetail || patient.when_to_get_help || "";
  const followUp =
    patient.call_for_appointment ||
    (patient.followUpDate ? `Next follow-up on ${formatDateDDMMYYYY(patient.followUpDate)}` : "");

  // Vitals on Discharge
  const vitals = [
    patient.vitals_temprature ? `Temp: ${patient.vitals_temprature} °F` : null,
    patient.vitals_heart_rate ? `Pulse: ${patient.vitals_heart_rate} bpm` : null,
    patient.vitals_systolic_bp && patient.vitals_diastolic_bp
      ? `BP: ${patient.vitals_systolic_bp}/${patient.vitals_diastolic_bp} mmHg`
      : null,
    patient.vitals_respiratory_rate ? `RR: ${patient.vitals_respiratory_rate} /min` : null,
    patient.vitals_oxygen_saturation ? `SpO2: ${patient.vitals_oxygen_saturation} %` : null,
    patient.wtdischarge || patient.wt_on_discharge
      ? `Weight: ${patient.wtdischarge || patient.wt_on_discharge} kg`
      : null,
  ].filter(Boolean);

  // Prescriptions List
  const rawPrescriptions =
    patient.drug_on_discharge_priscription ||
    patient.prescriptions ||
    patient.medicines ||
    [];
  const prescriptions = Array.isArray(rawPrescriptions) ? rawPrescriptions : [];

  const cleanText = (str: unknown) => {
    if (!str) return "";
    return String(str)
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .trim();
  };

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Discharge Summary - ${patientName}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 14mm 12mm 14mm 12mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #1a2238;
            margin: 0;
            padding: 0;
            font-size: 11px;
            line-height: 1.45;
          }
          .card-header {
            text-align: center;
            border-bottom: 2px solid #252b88;
            padding-bottom: 8px;
            margin-bottom: 12px;
          }
          .card-title {
            font-size: 16px;
            font-weight: 800;
            color: #252b88;
            text-transform: uppercase;
            letter-spacing: 0.8px;
          }
          .card-subtitle {
            font-size: 11px;
            color: #586684;
            font-weight: 500;
            margin-top: 2px;
          }
          .patient-box {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            background: #f8fafc;
            padding: 8px 12px;
            margin-bottom: 14px;
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px 16px;
          }
          .p-row {
            display: flex;
            justifyContent: space-between;
            font-size: 10.5px;
            border-bottom: 1px dashed #e2e8f0;
            padding-bottom: 2px;
          }
          .p-label {
            color: #64748b;
            font-weight: 600;
          }
          .p-val {
            color: #0f172a;
            font-weight: 700;
            text-align: right;
          }
          .section {
            margin-bottom: 12px;
            page-break-inside: avoid;
          }
          .section-title {
            font-size: 12px;
            font-weight: 700;
            color: #252b88;
            border-bottom: 1.5px solid #e2e8f0;
            padding-bottom: 3px;
            margin-bottom: 6px;
            text-transform: uppercase;
            letter-spacing: 0.4px;
          }
          .section-content {
            font-size: 10.5px;
            color: #1e293b;
            white-space: pre-wrap;
            line-height: 1.5;
            background: #ffffff;
            padding: 2px 4px;
          }
          .vitals-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-bottom: 6px;
          }
          .vital-pill {
            background: #edf0ff;
            border: 1px solid #c7d2fe;
            color: #1e1b4b;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
          }
          table.med-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
            margin-top: 4px;
          }
          table.med-table th {
            background: #252b88;
            color: #ffffff;
            text-align: left;
            padding: 6px 8px;
            font-weight: 700;
          }
          table.med-table td {
            border-bottom: 1px solid #e2e8f0;
            padding: 6px 8px;
            color: #1e293b;
          }
          table.med-table tr:nth-child(even) td {
            background: #f8fafc;
          }
          .signatures {
            margin-top: 36px;
            display: flex;
            justifyContent: space-between;
            page-break-inside: avoid;
          }
          .sign-box {
            text-align: center;
            width: 200px;
            border-top: 1px solid #1e293b;
            padding-top: 6px;
            font-size: 10.5px;
            font-weight: 700;
            color: #1e293b;
          }
          .sign-sub {
            font-size: 9px;
            color: #64748b;
            font-weight: 500;
            margin-top: 1px;
          }
          .footer-note {
            margin-top: 24px;
            border-top: 1px solid #cbd5e1;
            padding-top: 6px;
            font-size: 9px;
            color: #64748b;
            text-align: center;
          }
        </style>
      </head>
      <body>
        ${commonHeaderHtml}

        <div class="card-header">
          <div class="card-title">DISCHARGE SUMMARY CARD</div>
          <div class="card-subtitle">Inpatient Medical &amp; Clinical Summary</div>
        </div>

        <div class="patient-box">
          <div class="p-row">
            <span class="p-label">Patient Name:</span>
            <span class="p-val">${patientName}</span>
          </div>
          <div class="p-row">
            <span class="p-label">UHID:</span>
            <span class="p-val">${uhid}</span>
          </div>
          <div class="p-row">
            <span class="p-label">Age / Gender:</span>
            <span class="p-val">${age} / ${gender}</span>
          </div>
          <div class="p-row">
            <span class="p-label">IPD No:</span>
            <span class="p-val">${ipdNo}</span>
          </div>
          <div class="p-row">
            <span class="p-label">Ward / Bed:</span>
            <span class="p-val">${wardName} / ${bedName}</span>
          </div>
          <div class="p-row">
            <span class="p-label">Treating Consultant:</span>
            <span class="p-val">${consultant}</span>
          </div>
          <div class="p-row">
            <span class="p-label">Admission Date:</span>
            <span class="p-val">${admissionDate}</span>
          </div>
          <div class="p-row">
            <span class="p-label">Discharge Date:</span>
            <span class="p-val">${dischargeDate}</span>
          </div>
        </div>

        ${
          diagnosis && diagnosis !== "-"
            ? `
          <div class="section">
            <div class="section-title">Final Diagnosis</div>
            <div class="section-content" style="font-weight: 700; color: #1e1b4b;">${cleanText(diagnosis)}</div>
          </div>`
            : ""
        }

        ${
          vitals.length > 0
            ? `
          <div class="section">
            <div class="section-title">Condition on Discharge / Vitals</div>
            <div class="vitals-grid">
              ${vitals.map((v) => `<div class="vital-pill">${v}</div>`).join("")}
            </div>
          </div>`
            : ""
        }

        ${
          complaints
            ? `
          <div class="section">
            <div class="section-title">Chief Complaints &amp; Admission Reason</div>
            <div class="section-content">${cleanText(complaints)}</div>
          </div>`
            : ""
        }

        ${
          presentIllness
            ? `
          <div class="section">
            <div class="section-title">History of Present Illness</div>
            <div class="section-content">${cleanText(presentIllness)}</div>
          </div>`
            : ""
        }

        ${
          pastHistory
            ? `
          <div class="section">
            <div class="section-title">Past Medical &amp; Surgical History</div>
            <div class="section-content">${cleanText(pastHistory)}</div>
          </div>`
            : ""
        }

        ${
          hospitalCourse
            ? `
          <div class="section">
            <div class="section-title">Hospital Course &amp; Progress</div>
            <div class="section-content">${cleanText(hospitalCourse)}</div>
          </div>`
            : ""
        }

        ${
          operativeNotes
            ? `
          <div class="section">
            <div class="section-title">Operative / Procedure Notes</div>
            <div class="section-content">${cleanText(operativeNotes)}</div>
          </div>`
            : ""
        }

        ${
          treatmentGiven
            ? `
          <div class="section">
            <div class="section-title">Treatment Given in Hospital</div>
            <div class="section-content">${cleanText(treatmentGiven)}</div>
          </div>`
            : ""
        }

        ${
          investigations
            ? `
          <div class="section">
            <div class="section-title">Investigation Summary (Lab &amp; Radiology)</div>
            <div class="section-content">${cleanText(investigations)}</div>
          </div>`
            : ""
        }

        ${
          prescriptions.length > 0
            ? `
          <div class="section">
            <div class="section-title">Medications on Discharge</div>
            <table class="med-table">
              <thead>
                <tr>
                  <th style="width: 30px;">#</th>
                  <th>Medicine Name</th>
                  <th style="width: 80px;">Dosage</th>
                  <th style="width: 90px;">Frequency</th>
                  <th style="width: 60px;">Days</th>
                  <th>Instructions</th>
                </tr>
              </thead>
              <tbody>
                ${prescriptions
                  .map(
                    (med: any, idx: number) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${med.fullMedicineName || med.medicine_name || med.name || med.medicineName || "Medicine"}</strong></td>
                    <td>${med.dosage || med.dose || "-"}</td>
                    <td>${med.frequency || "-"}</td>
                    <td>${med.days || med.duration || "-"}</td>
                    <td>${med.instructions || med.instruction || "-"}</td>
                  </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`
            : ""
        }

        ${
          dischargeAdvice || dietAdvice || physioAdvice
            ? `
          <div class="section">
            <div class="section-title">Discharge Advice &amp; Lifestyle Instructions</div>
            <div class="section-content">
              ${dischargeAdvice ? `<div><strong>Care Advice:</strong> ${cleanText(dischargeAdvice)}</div>` : ""}
              ${dietAdvice ? `<div><strong>Dietary Advice:</strong> ${cleanText(dietAdvice)}</div>` : ""}
              ${physioAdvice ? `<div><strong>Activity / Physiotherapy:</strong> ${cleanText(physioAdvice)}</div>` : ""}
            </div>
          </div>`
            : ""
        }

        ${
          emergencyInfo
            ? `
          <div class="section">
            <div class="section-title">When to Seek Urgent Medical Help</div>
            <div class="section-content" style="color: #b91c1c;">${cleanText(emergencyInfo)}</div>
          </div>`
            : ""
        }

        ${
          followUp
            ? `
          <div class="section">
            <div class="section-title">Follow-up Consultation</div>
            <div class="section-content" style="font-weight: 700; color: #252b88;">${cleanText(followUp)}</div>
          </div>`
            : ""
        }

        <div class="signatures">
          <div class="sign-box">
            <div>${rmoName || "Resident Medical Officer"}</div>
            <div class="sign-sub">RMO Signature</div>
          </div>
          <div class="sign-box">
            <div>${consultant || "Treating Consultant"}</div>
            <div class="sign-sub">Consultant Signature</div>
          </div>
        </div>

        <div class="footer-note">
          This is an electronically generated and certified Discharge Summary from SmartCare Hospital Information System.<br />
          For emergency assistance, please contact hospital casualty / emergency department.
        </div>
      </body>
    </html>
  `;

  if (Platform.OS === "web") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      throw new Error("Popup blocked. Please allow popups to view and print discharge card.");
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
    return true;
  }

  if (action === "print") {
    await Print.printAsync({ html });
    return true;
  }

  const printResult = await Print.printToFileAsync({
    html,
    base64: true,
  });

  const base64 = printResult?.base64;
  const uri = printResult?.uri;

  const safePatient = patientName.replace(/[^0-9a-zA-Z]/g, "_");
  const pdfFilename = `Discharge_Summary_${safePatient}_${ipdNo}.pdf`;
  const targetUri = `${FileSystem.cacheDirectory}${pdfFilename}`;

  if (base64) {
    await FileSystem.writeAsStringAsync(targetUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  const shareUri = base64
    ? targetUri
    : uri && uri.startsWith("file://")
      ? uri
      : `file://${uri || ""}`;

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: "application/pdf",
      dialogTitle: `Share Discharge Summary for ${patientName}`,
      UTI: "com.adobe.pdf",
    });
    return true;
  }

  // Fallback to in-app direct print
  await Print.printAsync({ html });
  return true;
}
