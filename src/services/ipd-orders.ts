import {
  request,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import {
  record,
  rows,
  text,
  localDate,
  type RecordData,
} from "../core/contracts";
import {
  observationContext,
  validObservationDate,
  validObservationTime,
} from "../features/clinical/model";
import { ipdUrl } from "../config/ipd-api";
import {
  amount,
  numericId,
  ipdSession,
  ipdLookup,
  ipdObject,
  ipdWrite,
  checkScope,
} from "./ipd";
import { enabled, loadIpdSettings } from "./ipd-admission";
import { commonPrintHeaderHtml } from "../features/ipd/report-model";
export type MedicineDraft = {
  master: RecordData;
  values: Record<string, string>;
  /** Resolved inventory/product ID returned by ADDMEDICINEDETAILS. */
  medicineId?: string;
};
export type MedicineAccessFlags = {
  flag: boolean;
  fromNewInventory: boolean;
  hideMedicineSubCategory: boolean;
};
export function medicineAccessFlags(access: { [key: string]: unknown } = {}): MedicineAccessFlags {
  const flag = enabled(access.inventory_medicine_list);
  return {
    flag,
    fromNewInventory: !flag && enabled(access.new_prescription_list),
    hideMedicineSubCategory: enabled(access.hideMedicineSubCategory),
  };
}
export async function loadMedicineAccessFlags() {
  const settings = await loadIpdSettings();
  return medicineAccessFlags(settings.access);
}
function medicineLabel(row: RecordData, access: MedicineAccessFlags) {
  const type = access.hideMedicineSubCategory ? "" : text(row, "type");
  const name = text(row, "medicine_name", "medicineName", "name");
  const generic = text(row, "genericname", "genericName");
  return `${type ? type + " " : ""}${name}${generic ? ` (${generic})` : ""}`.trim();
}
export async function searchMedicines(
  query: string,
  access: Partial<MedicineAccessFlags> = {},
) {
  if (!query.trim()) return [];
  const flags = { ...medicineAccessFlags(access), ...access };
  const result = await ipdLookup("MEDICINENAMELIST", "", {
    text: query.trim(),
    flag: flags.flag,
    fromNewInventory: flags.fromNewInventory,
  });
  return result.map((row) => ({
    ...row,
    fullMedicineName: text(row, "fullMedicineName") || medicineLabel(row, flags),
  }));
}

export async function loadPrescriptionLocations() {
  const response = await request(ipdUrl("FETCHRETAILER"), { method: "GET" });
  return rows(response).filter(
    (row) => text(row, "retailerType", "retailer_type").toUpperCase() === "SALE",
  );
}


export async function loadMedicineDetails(
  medicine: RecordData,
  weight = "0",
  access: Partial<MedicineAccessFlags> = {},
) {
  const id = numericId(text(medicine, "id", "medicine_id"), "medicine");
  const flags = { ...medicineAccessFlags(access), ...access };
  return record(await request(ipdUrl("ADDMEDICINEDETAILS"), {
    method: "POST",
    body: {
      id,
      weight: weight || "0",
      flag: flags.flag,
      medicine_name: text(medicine, "medicine_name", "medicineName", "name"),
      fromNewInventory: flags.fromNewInventory,
    },
  }));
}
function followUpValue(value: string | undefined) {
  const normalized = (value || "").trim();
  if (!normalized) return { count: 0, date: "" };
  if (/^sos$/i.test(normalized)) return { count: 0, date: "SOS" };
  return { count: amount(normalized, "follow-up days"), date: normalized };
}
export function prescriptionPayload(
  patient: RecordData,
  items: MedicineDraft[],
  v: Record<string, string>,
) {
  const ctx = observationContext(patient),
    s = ipdSession(),
    practitioner = numericId(
      text(patient, "practitionerid", "practitionerId"),
      "prescribing consultant",
    );
  if (!items.length) throw new Error("Add at least one medicine.");
  const dateTime = localDate() + " " + new Date().toTimeString().slice(0, 8);
  const medicines = items.map(({ master, values: m, medicineId }, index) => {
    const id = numericId(medicineId || text(master, "id", "medicine_id"), "medicine"),
      days = amount(m.days, "medicine duration", true),
      qty = amount(m.qty, "medicine quantity", true);
    if (!Number.isInteger(days))
      throw new Error("Medicine duration must be whole days.");
    if (!/^\d+(?:-\d+){0,5}$/.test((m.dosage || "").trim()))
      throw new Error("Enter an explicit dosage using whole numbers, for example 1 or 1-0-1.");
    if (!m.frequency?.trim() || !m.route?.trim())
      throw new Error("Frequency and route are required.");
    return {
      caldose: m.mgPerDose || 0,
      iswbd: m.weightBased === "true" ? 1 : 0,
      categoryid: 0,
      code: text(master, "code"),
      datetime: dateTime,
      days,
      deliver_statuss: 0,
      deliverd_datetime: "",
      deliverd_userid: "",
      dispriscsrno: "",
      dosage: m.dosage,
      dose: m.dosage,
      dr_qty: qty,
      frequency: m.frequency,
      frequency_id: 0,
      frequency_name: m.frequency,
      id: 0,
      instructions: m.instructions || "",
      intreatmentgiven: 0,
      ipdremovedt: "",
      ipdremoveuserid: "",
      ipdtimeshow: "",
      isipdremove: 0,
      isnurseprisc: 0,
      masterdose: m.dosage,
      medicine_id: id,
      medicinename: text(
        master,
        "fullMedicineName",
        "medicine_name",
        "medicineName",
        "name",
      ),
      nurse_qty: qty,
      nurseuserid: "",
      parentid: 0,
      patientid: ctx.patientId,
      practitionerid: practitioner,
      priscdurationtype: "",
      route: m.route,
      specializationid: 0,
      sqno: index + 1,
      total: "",
      type: text(master, "type"),
      strength: m.strength || "",
      unitextension: m.unit || "",
      remark: m.remark || "",
      productMasterId: id,
    };
  });
  const language = (v.language || "English").toLowerCase();
  const followUp = followUpValue(v.followUp);
  return {
    admission: "",
    admission_id: ctx.admissionId,
    billno: 0,
    remark: v.remark || "",
    weight: v.weight ? amount(v.weight, "patient weight", true) : 0,
    userInitiatedFlag: v.userInitiated === "true" ? 1 : 0,
    department: 0,
    discharge: v.context && v.context !== "ward" ? 1 : 0,
    dosenotes: "",
    dstatus: 0,
    english: language === "english" ? 1 : 0,
    followupcount: followUp.count,
    followupdate: followUp.date,
    followupstype: "",
    fromtreatmentgiven: v.context === "treatment-given" ? 1 : 0,
    hindi: language === "hindi" ? 1 : 0,
    lastmodified: dateTime,
    location_s: 0,
    locationid: numericId(v.locationId, "pharmacy location"),
    opd_appointmentid: 0,
    patientid: ctx.patientId,
    pending_datetime: "",
    pending_userid: "",
    postpay: 0,
    practitionerid: practitioner,
    prisc_status: 0,
    regional: language === "marathi" ? 1 : 0,
    specializationid: 0,
    userid: s.userId,
    tpId: 0,
    wardId: Number(text(patient, "wardid")) || 0,
    bedId: Number(text(patient, "bedid")) || 0,
    priscriptionmedicinelist: medicines,
    request_from: 0,
    surgeonList: [],
    nursing: false,
    prgnancyWeek: 0,
    icdCodeList: [],
    allergyIdList: [],
    isFinalSave: true,
  };
}
export async function savePrescription(
  patient: RecordData,
  items: MedicineDraft[],
  v: Record<string, string>,
) {
  return ipdWrite(
    "SAVEPRESCRIPTIONRECORD",
    patient,
    prescriptionPayload(patient, items, v),
  );
}

export async function savePrescriptionTemplate(
  patient: RecordData,
  name: string,
  items: MedicineDraft[],
  language = "English",
) {
  const ctx = observationContext(patient);
  const templateName = name.trim();
  if (!templateName) throw new Error("Enter a template name.");
  if (!items.length) throw new Error("Add at least one medicine before saving a template.");
  const practitioner = numericId(
    text(patient, "practitionerid", "practitionerId"),
    "prescribing consultant",
  );
  const templateChildList = items.map(({ master, values: m, medicineId }) => ({
    medicineId: numericId(medicineId || text(master, "id", "medicine_id"), "medicine"),
    medicineName: text(
      master,
      "fullMedicineName",
      "medicine_name",
      "medicineName",
      "name",
    ),
    dose: m.frequency || m.dosage || "",
    frequency: m.instructions || "",
    days: Number(m.days) || 0,
    tempDrQuantity: Number(m.qty) || 0,
    notes: m.route || "",
    practionerId: practitioner,
    conditionId: 0,
    clientid: ctx.patientId,
  }));
  return ipdWrite("SAVEPRESCRIPTIONTEMPLATE", patient, {
    templateName,
    practionerId: practitioner,
    conditionId: 0,
    language: (language || "English").toLowerCase(),
    clientId: ctx.patientId,
    departmentId: 0,
    templateChildList,
  });
}

export async function saveMedicineMaster(v: Record<string, string>) {
  const name = v.medicineName?.trim();
  if (!name) throw new Error("Enter a product name.");
  return request(ipdUrl("SAVEMEDICINEDETAILS"), {
    method: "POST",
    body: {
      caldose: v.mgPerDose || 0,
      catalogueid: Number(v.catalogueId) || 0,
      days: Number(v.days) || 0,
      dosage: v.mgPerDose || 0,
      dose: v.instructions || null,
      frequencyid: Number(v.frequencyId) || 0,
      genericname: v.genericName || "",
      id: Number(v.id) || 0,
      iswbd: v.weightBased === "true" ? 1 : 0,
      medicine_name: name,
      qty: Number(v.qty) || 0,
      remark: v.remark || "",
      route: v.route || "",
      strength: v.strength || 0,
      medicineUnit: v.unit || "",
      dosefreq: v.frequency || null,
      type: v.medicineType || "",
      bottleQty: v.bottleQty || "",
    },
  });
}

function htmlEscape(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function prescriptionPrintHtml(
  patient: RecordData,
  items: MedicineDraft[],
  v: Record<string, string>,
  letterhead: RecordData = {},
) {
  const rows = items
    .map(
      ({ master, values: m }, index) =>
        "<tr><td>" +
        (index + 1) +
        "</td><td>" +
        htmlEscape(
          text(master, "fullMedicineName", "medicine_name", "medicineName", "name"),
        ) +
        "</td><td>" +
        htmlEscape(m.dosage) +
        "</td><td>" +
        htmlEscape(m.unit) +
        "</td><td>" +
        htmlEscape(m.strength) +
        "</td><td>" +
        htmlEscape(m.frequency) +
        "</td><td>" +
        htmlEscape(m.route) +
        "</td><td>" +
        htmlEscape(m.days) +
        "</td><td>" +
        htmlEscape(m.qty) +
        "</td><td>" +
        htmlEscape(m.instructions) +
        "</td><td>" +
        htmlEscape(m.remark) +
        "</td></tr>",
    )
    .join("");
  return "<!doctype html><html><head><meta charset='utf-8'><title>Prescription</title><style>" +
    "body{font-family:Arial,sans-serif;color:#17233c;padding:24px}.header{border-bottom:2px solid #252b88;padding-bottom:8px;margin-bottom:14px}.hospital{font-size:19px;font-weight:700}.subtitle{font-size:13px;font-weight:600;color:#34436a;margin-top:3px}.contact{font-size:10px;color:#586684;margin-top:3px}" +
    "p{margin:4px 0 14px;color:#526079}table{width:100%;border-collapse:collapse;font-size:11px}" +
    "th,td{border:1px solid #d9dfeb;padding:7px;text-align:left}th{background:#eef2ff}" +
    "</style></head><body>" + commonPrintHeaderHtml(letterhead, patient) + "<h1>Prescription</h1><p>Patient: " +
    htmlEscape(text(patient, "patient_name", "patientname", "patientName")) +
    " | UHID: " +
    htmlEscape(text(patient, "uhid", "patientuhid")) +
    "</p><p>Doctor: " +
    htmlEscape(text(patient, "practitioner_name", "practitionername")) +
    " | Follow-up: " +
    htmlEscape(v.followUp || "Not set") +
    " days</p><table><thead><tr><th>#</th><th>Medicine</th><th>Dosage</th><th>Unit</th><th>Strength</th><th>Frequency</th><th>Route</th><th>Days</th><th>Qty</th><th>Instruction</th><th>Remark</th></tr></thead><tbody>" +
    rows +
    "</tbody></table></body></html>";
}

async function investigationParameterRequest(patient: RecordData, test: RecordData) {
  const testId = numericId(text(test, "id"), "investigation test"),
    age = amount(text(patient, "age"), "patient age");
  const gender = text(patient, "gender", "sex");
  if (!gender)
    throw new Error(
      "Patient gender is required to load investigation parameters.",
    );
  const ageType = text(patient, "ageType", "agetype") || "YY";
  const childGender = age >= 0 && age <= 17 ? "Child" : gender;
  let genderWise = true;
  try {
    const settings = await loadIpdSettings();
    genderWise = settings.clinic.isgenderwiseparameter === undefined
      ? true
      : enabled(settings.clinic.isgenderwiseparameter);
  } catch {
    // The web defaults to the newer gender/age POST contract when clinic
    // configuration is unavailable.
  }
  return genderWise
    ? ipdLookup("INVESTIGATIONNEWPARAMETERLIST", "", {
        testId,
        minAge: age,
        ageType,
        gender: childGender,
        isgenderwiseparameter: true,
      })
    : ipdLookup(
        "INVESTIGATIONPARAMETERLIST",
        `${testId}/${encodeURIComponent(childGender)}`,
      );
}

async function investigationChargeRequest(patient: RecordData, test: RecordData) {
  const testId = numericId(text(test, "id"), "investigation test");
  let access: RecordData = {};
  try {
    access = (await loadIpdSettings()).access;
  } catch {
    // Parameter loading still follows the newer API when permissions cannot
    // be read; charge lookup below has the same safe fallback.
  }
  const chargeUsesNewBilling = enabled(access.requestingNewBilling);
  const chargeResponse = chargeUsesNewBilling
    ? request(ipdUrl("GETINVESTIGATIONCHARGE"), {
        method: "POST",
        patientId: observationContext(patient).patientId,
        body: {
          thirdPartyId: Number(text(patient, "tpid", "thirdparty_id")) || 0,
          investigationId: testId,
          wardId: Number(text(patient, "wardid", "wardId")) || 0,
          name: text(test, "name", "testTypeName"),
        },
      })
    : request(ipdUrl("GETINVESTIGATIONCHARGES"), {
        method: "POST",
        patientId: observationContext(patient).patientId,
        body: {
          tpId: Number(text(patient, "tpid", "thirdparty_id")) || 0,
          investigationId: testId,
          wardId: Number(text(patient, "wardid", "wardId")) || 0,
          name: text(test, "name", "testTypeName"),
        },
      });
  const resolvedChargeResponse = await chargeResponse;
  const chargeRoot = record(resolvedChargeResponse);
  const charge = chargeRoot.data ?? chargeRoot.charge ?? chargeRoot.amount;
  if (charge === undefined || charge === null)
    throw new Error("The server did not return the investigation charge.");
  return amount(charge, "configured investigation charge");
}

/** Parameters are exposed separately so the mobile form can render/check them
 * as soon as the web-equivalent parameter request completes. */
export async function loadInvestigationParameters(
  patient: RecordData,
  test: RecordData,
) {
  return investigationParameterRequest(patient, test);
}

export async function loadInvestigationCharge(
  patient: RecordData,
  test: RecordData,
) {
  return investigationChargeRequest(patient, test);
}

export async function loadInvestigationDefinition(
  patient: RecordData,
  test: RecordData,
) {
  const [parameters, charge] = await Promise.all([
    investigationParameterRequest(patient, test),
    investigationChargeRequest(patient, test),
  ]);
  return { parameters, charge };
}

export type InvestigationLookups = {
  locations: RecordData[];
  categories: RecordData[];
  packages: RecordData[];
  templates: RecordData[];
  practitioners: RecordData[];
};

function lookupList(value: unknown, keys: string[] = []): RecordData[] {
  const root = record(value);
  for (const key of keys) {
    if (root[key] !== undefined) {
      try { return rows(root[key]); } catch {
        const nested = record(root[key]);
        if (Object.keys(nested).length) {
          const result: RecordData[] = lookupList(nested, keys.filter((candidate) => candidate !== key));
          if (result.length) return result;
        }
      }
    }
  }
  try { return rows(value); } catch { /* continue with recursive envelopes */ }
  // Some SmartCare deployments return {result:{data:{obj:[...]}}} or use a
  // resource-specific property not present in the common list envelope. Walk
  // nested objects so the same master data is available as in the web app.
  for (const child of Object.values(root)) {
    if (Array.isArray(child)) {
      try {
        const result = rows(child);
        if (result.length) return result;
      } catch { /* not a list */ }
    }
    if (child && typeof child === "object") {
      const result = lookupList(child, []);
      if (result.length) return result;
    }
  }
  return [];
}

/** The same master lists used by SaveRequestInvestigationMain on the web. */
export async function loadInvestigationLookups(): Promise<InvestigationLookups> {
  const session = ipdSession();
  const results = await Promise.allSettled([
    request(ipdUrl("DEPARTMENTLOCATION"), { method: "GET" }),
    request(ipdUrl("INVESTIGATIONJOBTITLE"), { method: "GET" }),
    request(ipdUrl("INVESTIGATIONPACKAGELIST"), { method: "GET" }),
    request(ipdUrl("INVESTIGATIONTEMPLATE"), { method: "GET" }),
    request(ipdUrl("PRACTITIONERLIST"), {
      method: "POST",
      body: { branchid: session.branchId, specializationid: 0, isVisitingConsultant: 1 },
    }),
  ]);
  const valueAt = (index: number) =>
    results[index]?.status === "fulfilled" ? results[index].value : [];
  const [locationResponse, categoryResponse, packageResponse, templateResponse, practitionerResponse] =
    [0, 1, 2, 3, 4].map(valueAt);
  const categories = lookupList(categoryResponse).filter((row) =>
    ["pathlab", "radiology", "cardiology", "other"].includes(
      text(row, "jobtitle", "jobTitle").toLowerCase(),
    ),
  );
  return {
    locations: lookupList(locationResponse).map((row) => ({
      ...row,
      displayName: text(row, "displayName") ||
        [text(row, "name", "locationName"), text(row, "cityname", "cityName")]
          .filter(Boolean).join(" ( ") +
        (text(row, "cityname", "cityName") ? " )" : ""),
    })),
    categories,
    packages: lookupList(packageResponse, ["packageList", "data", "items", "content"]),
    templates: lookupList(templateResponse, ["templateList", "data", "items", "content"]),
    practitioners: lookupList(practitionerResponse, ["practitionerList", "data"]),
  };
}

export async function loadInvestigationTemplate(id: string) {
  const templateId = numericId(id, "investigation template");
  const response = await request(
    ipdUrl("INVESTIGATIONTEMPLATE", "/" + encodeURIComponent(String(templateId))),
    { method: "GET" },
  );
  const root = record(response);
  const data = record(root.data);
  if (Array.isArray(root.data)) return rows(root.data);
  return lookupList(root, ["investigationList"]).concat(
    lookupList(data, ["investigationList"]),
  );
}

/** Load the complete server-side report used by the SmartCare investigation print view. */
export async function loadInvestigationPrintData(
  patient: RecordData,
  investigation: RecordData,
) {
  const context = observationContext(patient);
  const rawId = text(
    investigation,
    "investigationId",
    "investigation_id",
    "investigationrequestId",
    "investigation_request_id",
    "id",
  );
  if (!rawId) throw new Error("Investigation report ID is unavailable.");
  const numeric = Number(rawId);
  const report = await request(ipdUrl("PRINTINVESTIGATION"), {
    method: "POST",
    patientId: context.patientId,
    body: {
      investigationParentId: Number.isSafeInteger(numeric) ? numeric : rawId,
      gender: text(investigation, "gender") || text(patient, "gender"),
    },
  });
  const root = record(report);
  const data = record(root.data ?? report);
  if (!Object.keys(data).length) throw new Error("The investigation report is empty.");
  return data;
}

/** Load the branch letterhead used by the web investigation report. */
export async function loadInvestigationLetterhead() {
  const session = ipdSession();
  const response = await request(
    ipdUrl("CHANGELETTERHEAD", encodeURIComponent(session.branchId)),
    { method: "GET" },
  );
  const root = record(response);
  const nestedData = record(root.data);
  const details = root.letterheadDetails ?? nestedData.letterheadDetails ?? root.data;
  if (Array.isArray(details)) return record(details[0]);
  return record(details);
}
export type InvestigationDraft = {
  test: RecordData;
  parameters: RecordData[];
  charge: number;
  values: Record<string, string>;
};
function generateNanoId() {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-";
  let id = "";
  for (let i = 0; i < 21; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

export function investigationPayload(
  patient: RecordData,
  items: InvestigationDraft[],
) {
  const ctx = observationContext(patient),
    s = ipdSession();
  if (!items.length)
    throw new Error("Add an investigation and its parameters.");
  return {
    patientId: ctx.patientId,
    somantiqIntegration: false,
    testList: items.map(({ test, parameters, charge, values: v }) => {
      const testId = numericId(text(test, "id"), "test");
      const testName = text(test, "name", "testTypeName");
      if (!parameters.length)
        throw new Error("Select at least one investigation parameter.");
      const requestedDate = (() => {
        const selected = text(v, "requestedDate");
        const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(selected);
        return match
          ? `${match[3]}-${match[2]}-${match[1]} ${new Date().toTimeString().slice(0, 8)}`
          : selected || localDate() + " " + new Date().toTimeString().slice(0, 8);
      })();

      const language = (v.language || "English").toLowerCase();
      const adviceInEnglish = language === "english" ? 1 : 0;
      const adviceInHindi = language === "hindi" ? 1 : 0;
      const adviceInRegional = (language === "marathi" || language === "regional") ? 1 : 0;

      const practitioner = text(v, "practitionerId", "practitionerid") ||
        text(patient, "practitionerid", "practitionerId") || "0";

      const mappedParameters = parameters.map((p, pIndex) => {
        const paramId = Number(text(p, "parameterId", "parameterid", "id")) || 0;
        const paramName = text(p, "parameterName", "name");
        const normalVal = text(p, "normalValue", "normal_value");
        const paramUnit = text(p, "parameterUnit", "unit");
        const method = text(p, "methodName", "test_parameter_method") || text(test, "machineName") || paramName;
        return {
          client_test_parameter_id: 0,
          datetime: requestedDate,
          findings: "",
          id: testId,
          investigationId: paramId,
          investigationCode: "",
          normalValue: normalVal,
          obtained_value: "",
          parameterUnit: paramUnit,
          specimen: text(p, "specimen"),
          test_parameter_method: "",
          name: testName,
          parameterId: paramId,
          parameterid: paramId,
          parameterName: paramName,
          normal_value: normalVal,
          parameterType: text(p, "parameterType"),
          urgent: v.urgent === "true" ? 1 : 0,
          methodName: method,
          defParameterId: `${paramId}${pIndex}`,
        };
      });

      // Web sets root level parameter properties from the last selected parameter
      const lastParam = mappedParameters[mappedParameters.length - 1];
      const lastParamId = lastParam ? lastParam.parameterId : testId;
      const lastParamName = lastParam ? lastParam.parameterName : "";
      const lastNormalVal = lastParam ? lastParam.normalValue : "";
      const lastUnit = lastParam ? lastParam.parameterUnit : "";
      const lastParamType = lastParam ? lastParam.parameterType : "";

      const userNumeric = String(s.empId || s.staffId || "1");

      return {
        advice: v.advice || "",
        adviceInEnglish,
        adviceInHindi,
        adviceInRegional,
        indications: v.indications || "",
        investigationCode: "",
        investigation_request_id: 0,
        jobtitle: text(v, "categoryName") || text(test, "jobtitle", "testTypeDepartmentName") || "Pathlab",
        packageId: Number(text(v, "packageId", "package_id")) || 0,
        parameterlist: mappedParameters,
        patient_investigation_id: 0,
        patient_ipd_admissionid: numericId(ctx.admissionId, "admission"),
        patient_opd_id: 0,
        practitionerSpecializationId:
          Number(text(v, "practitionerSpecializationId", "specializationid")) ||
          Number(text(patient, "specialization_id", "specializationid")) || 0,
        practitionerId: String(practitioner),
        reportType: text(test, "reportType", "report_type"),
        requestedDate,
        testTypeDepartmentId:
          Number(text(v, "categoryId", "testTypeDepartmentId")) ||
          Number(text(test, "test_type_department_id", "testTypeDepartmentId", "department")) || 0,
        testTypeId: testId,
        testTypeName: testName,
        userAlphaNumericId: s.userId,
        userNumericId: userNumeric,
        client_test_parameter_id: 0,
        findings: "",
        id: lastParamId,
        investigationId: lastParamId,
        normalValue: lastNormalVal,
        obtained_value: "",
        unit: lastUnit,
        specimen: "",
        test_parameter_method: "",
        name: testName,
        parameterid: lastParamId,
        parametername: lastParamName,
        parameterType: lastParamType,
        urgent: v.urgent === "true" ? 1 : 0,
        remark: v.remark || text(test, "defaultRemark") || "",
        nanoid: generateNanoId(),
        branchId: String(s.branchId || "1"),
        invChargeAmount: amount(charge, "investigation charge"),
        sectionId: Number(text(test, "sectionId", "sectionid")) || 0,
        machineName: text(test, "machineName"),
      };
    }),
  };
}
export async function saveInvestigations(
  patient: RecordData,
  items: InvestigationDraft[],
) {
  return ipdWrite(
    "NEWSAVEINVESTIGATION",
    patient,
    investigationPayload(patient, items),
  );
}
export async function loadCharges(
  patient: RecordData,
  from: string,
  to: string,
) {
  validObservationDate(from);
  validObservationDate(to);
  if (from > to) throw new Error("Choose a valid charge date range.");
  const ctx = observationContext(patient);
  const result = await request(ipdUrl("GETALLCHARGES"), {
    method: "POST",
    patientId: ctx.patientId,
    body: { ipdId: ctx.admissionId, fromDate: from, toDate: to },
  });
  checkScope(result, patient);
  return result;
}
export async function loadChargeMasters(
  patient: RecordData,
  typeId: string,
  searchKey = "",
) {
  return ipdLookup(
    "DETAILEDCHARGENAMELIST",
    "",
    {
      chargeTypeId: typeId ? numericId(typeId, "charge type") : null,
      practitionerid: null,
      showWard: false,
      thirdPartyId: Number(text(patient, "tpid", "thirdparty_id")) || 0,
      wardid: numericId(text(patient, "wardid", "wardId"), "ward"),
      searchKey,
      campId: Number(text(patient, "campid")) || 0,
    },
    "list",
  );
}
export async function loadAppliedPackage(patient: RecordData) {
  return ipdObject("PACKAGEEXIST", "", {
    patientid: observationContext(patient).patientId,
    datetime: localDate() + " " + new Date().toTimeString().slice(0, 8),
  });
}
export async function applyPackage(
  patient: RecordData,
  pkg: RecordData,
  v: Record<string, string>,
) {
  const workflowGeneration = getSessionGeneration();

  const ctx = observationContext(patient),
    s = ipdSession();
  validObservationDate(v.from);
  validObservationDate(v.to);
  validObservationTime(v.time);
  if (v.from > v.to) throw new Error("Choose a valid package date range.");
  const existing = await loadAppliedPackage(patient);
  if (Number(existing.id) > 0)
    throw new Error(
      "A package is already applied. Review it before adding another.",
    );
  assertSessionGeneration(workflowGeneration);
  return ipdWrite("APPLYPACKAGE", patient, {
    addmisionid: ctx.admissionId,
    amount: amount(pkg.amount, "package amount"),
    applied_by_userid: s.userId,
    apply_at_chargetype_level:
      pkg.chargeTypeBased === true || String(pkg.chargeTypeBased) === "1",
    days: amount(pkg.days, "package duration"),
    fromdate_time: v.from + " " + v.time + ":00",
    packageid: numericId(pkg.id, "package"),
    patientid: ctx.patientId,
    todate_time: v.to + " " + v.time + ":00",
    packagename: text(pkg, "name"),
    patientname: text(patient, "patient_name", "patientname"),
    practitioner_name: text(patient, "practitioner_name", "practitionername"),
    practitionerid: numericId(text(patient, "practitionerid"), "consultant"),
    branchid: s.branchId,
    opd_appointmentid: 0,
  });
}
export function chargeTotals(master: RecordData, v: Record<string, string>) {
  const price = amount(master.amount, "configured charge amount"),
    qty = amount(v.qty, "quantity", true),
    subtotal = Math.round(price * qty * 100) / 100;
  const type = v.discountType || "NONE",
    discount = type === "NONE" ? 0 : amount(v.discount || "0", "discount");
  if (
    !["NONE", "PERCENT", "AMOUNT"].includes(type) ||
    (type === "PERCENT" && discount > 100) ||
    (type === "AMOUNT" && discount > subtotal)
  )
    throw new Error("Discount cannot exceed the charge amount.");
  const discountAmount =
    Math.round(
      (type === "PERCENT"
        ? (subtotal * discount) / 100
        : type === "AMOUNT"
          ? discount
          : 0) * 100,
    ) / 100;
  return {
    price,
    qty,
    subtotal,
    type,
    discount,
    discountAmount,
    total: Math.round((subtotal - discountAmount) * 100) / 100,
  };
}
export async function saveCharge(
  patient: RecordData,
  master: RecordData,
  type: RecordData,
  v: Record<string, string>,
  transactionId: string,
  associate?: RecordData,
) {
  const workflowGeneration = getSessionGeneration();

  const ctx = observationContext(patient),
    s = ipdSession();
  validObservationDate(v.date);
  validObservationTime(v.time);
  if (!/^[0-9a-f-]{36}$/i.test(transactionId))
    throw new Error("A transaction ID is required.");
  const { loadIpdSettings, requireIpdPermission, enabled } =
      await import("./ipd-admission"),
    settings = await loadIpdSettings();
  requireIpdPermission(settings.access, "ipd_addcharges_sclyte");
  const t = chargeTotals(master, v),
    date = v.date,
    dateTime = date + " " + v.time + ":00",
    practitioner = Number(text(patient, "practitionerid")) || 0;
  if (enabled(settings.access.disable_zeroamt) && t.total === 0)
    throw new Error("Your account cannot create a zero amount charge.");
  const configured = Number(master.chargeDiscount || 0);
  if (
    configured > 0 &&
    (t.type !== "PERCENT" || t.discount !== configured) &&
    !enabled(settings.access.indv_discount)
  )
    throw new Error(
      "The configured discount cannot be changed by this account.",
    );
  let teamId = 0,
    approver = 0;
  if (t.discountAmount > 0) {
    const teams = await ipdLookup("DISCOUNTTEAMLIST");
    const team = teams.find((r) => text(r, "id") === v.teamId);
    if (!team) throw new Error("Select a discount approval team.");
    teamId = numericId(team.id, "discount team");
    const users = await ipdLookup("DISCOUNTTEAMUSERLIST", String(teamId));
    const user = users.find((r) => text(r, "id") === v.approverId);
    if (!user)
      throw new Error("Select an approver from the selected discount team.");
    approver = numericId(user.id, "discount approver");
  }
  if (enabled(settings.configuration.show_assoconsultant) && !associate)
    throw new Error("A service consultant is required for this hospital.");
  const applied = await loadAppliedPackage(patient),
    associateId = associate ? numericId(associate.id, "service consultant") : 0;
  const child = {
    chargeAmount: t.price,
    chargeDiscountAmount: t.discountAmount,
    chargeId: numericId(master.id, "charge"),
    chargeName: text(master, "name"),
    chargePractitionerId: practitioner,
    chargePractitionerName: text(
      patient,
      "practitioner_name",
      "practitionername",
    ),
    chargePractitionerSpecializationId:
      Number(text(patient, "specialization_id")) || 0,
    chargeType: text(type, "name"),
    chargeTypeId: numericId(type.id, "charge type"),
    chargeUnitPrice: t.price,
    date,
    dateTime: date + " : " + v.time + ":00",
    discount: t.discount,
    discountApproverId: 0,
    discountPercent: t.type === "PERCENT" ? t.discount : 0,
    discountTeamId: teamId,
    discountTeamUserId: approver,
    discountType: t.type,
    investigationPackageId: 0,
    investigationParentId: 0,
    investigationRequestid: "",
    manualCharge: false,
    markAppointment: true,
    masterPackageId: 0,
    qty: t.qty,
    referralID: 0,
    chargeCode: text(master, "code"),
    originalChargeAmount: t.price,
    associateConsultantId: associateId,
    associateConsultantName: text(associate || {}, "practitionername", "name"),
  };
  assertSessionGeneration(workflowGeneration);
  return ipdWrite(
    "NEWCREATECHARGE",
    patient,
    {
      opdId: 0,
      branchId: s.branchId,
      date,
      dateTime,
      discountGrpId: Number(text(patient, "charge_discount_grp_id")) || 0,
      discountTeamId: teamId,
      discountTeamUserid: approver,
      investigationParentId: "",
      investigationRequestId: 0,
      packageidAppliedId: Number(applied.id) || 0,
      patientId: ctx.patientId,
      patientName: text(patient, "patient_name", "patientname"),
      specializationId: 0,
      standardChargeDate: date,
      standardChargeId: 0,
      thirdPartyId: Number(text(patient, "tpid", "thirdparty_id")) || 0,
      userId: s.userId,
      childListDTO: [child],
      practitionerID: practitioner,
      practitionerName: text(patient, "practitioner_name", "practitionername"),
      opdCompleted: false,
    },
    "",
    "POST",
    transactionId,
  );
}
export async function loadPrescriptionImports(patient: RecordData) {
  const ctx = observationContext(patient),
    [repeat, master] = await Promise.all([
      request(ipdUrl("REPEATPRESCRIPTIONLIST"), {
        method: "POST",
        patientId: ctx.patientId,
        body: {
          practid: numericId(text(patient, "practitionerid"), "consultant"),
          clientid: ctx.patientId,
        },
      }),
      ipdObject("PRESCRIPTIONMASTERLIST"),
    ]);
  const root = record(repeat);
  return {
    repeats: rows(root.repeatPriscriptionListByClientid ?? repeat),
    templates: rows(master.templatenamelist ?? []),
  };
}
export async function importPrescriptionItems(
  id: string,
  template = false,
): Promise<MedicineDraft[]> {
  numericId(id, template ? "prescription template" : "repeat prescription");
  const list = await ipdLookup(
    template ? "REQUESTPRISCRIPTIONDATA" : "REPEATPRESCRIPTIONDATA",
    id,
  );
  return list.map((row) => ({
    master: {
      id: numericId(
        text(row, "medicine_id", "medicineid", "medicineId"),
        "medicine",
      ),
      medicine_name: text(row, "drug", "medicinename"),
    },
    values: {
      dosage: text(row, "dose", "dosage"),
      unit: text(row, "unitextension"),
      strength: text(row, "strength"),
      frequency: text(row, "frequency", "dose"),
      route: text(row, "routes", "notes") || "ORAL",
      days: text(row, "days", "duration"),
      qty: text(row, "temp_dr_qty", "qty"),
      instructions: text(row, "frequencyNote", "instructions"),
      remark: text(row, "remark"),
    },
  }));
}
