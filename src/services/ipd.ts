import { ipdUrl, type ipdPaths } from "../config/ipd-api";
import {
  request,
  getSession,
  getSessionGeneration,
  assertSessionGeneration,
  resultObject,
} from "../core/client";
import { confirmedMutation } from "../core/mutations";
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
type Route = keyof typeof ipdPaths;
export function serverTime(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value))
    throw new Error("Enter time as HH:mm or HH:mm:ss.");
  return value.length === 5 ? value + ":00" : value;
}
export const numericId = (value: unknown, label: string) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new Error("A valid " + label + " is required.");
  return n;
};
export const amount = (value: unknown, label: string, positive = false) => {
  if (
    !/^\d+(?:\.\d+)?$/.test(String(value)) ||
    !Number.isFinite(Number(value)) ||
    (positive && Number(value) <= 0)
  )
    throw new Error("Enter a valid " + label + ".");
  return Number(value);
};
export function ipdSession() {
  const s = getSession();
  if (!s?.verified) throw new Error("Please sign in again.");
  numericId(s.branchId, "branch");
  return s;
}
export function checkScope(value: unknown, patient: RecordData) {
  const ctx = observationContext(patient),
    r = record(value);
  const p = text(r, "patientid", "patientId", "clientid", "clientId", "patient_id");
  const a = text(
    r,
    "admissionid",
    "admissionId",
    "addmissionid",
    "addmissionId",
    "ipdid",
    "patient_ipd_admissionid",
    "ipdId",
    "addmission_id",
    "admission_id",
  );

  const validPatientIds = new Set(
    [
      ctx.patientId,
      text(patient, "uhid", "UHID", "clientid", "clientId", "patientid", "patientId"),
    ]
      .filter(Boolean)
      .map((s) => s.trim().toLowerCase()),
  );

  const validAdmissionIds = new Set(
    [
      ctx.admissionId,
      text(
        patient,
        "ipdseqno",
        "ipdno",
        "ipdNo",
        "ipdabrivationid",
        "ipdid",
        "ipdId",
        "admissionid",
        "admissionId",
        "patient_ipd_admissionid",
      ),
    ]
      .filter(Boolean)
      .map((s) => s.trim().toLowerCase()),
  );

  const invalidPatient =
    Boolean(p && p !== "0" && !validPatientIds.has(p.trim().toLowerCase()));
  const invalidAdmission =
    Boolean(a && a !== "0" && !validAdmissionIds.has(a.trim().toLowerCase()));

  if (invalidPatient || invalidAdmission)
    throw new Error("The server returned a different patient or admission.");
  return r;
}
export function scopedRows(value: unknown, patient: RecordData) {
  checkScope(value, patient);
  checkScope(resultObject(value), patient);
  return rows(value).map((r) => checkScope(r, patient));
}
export async function ipdLookup(
  key: Route,
  suffix = "",
  body?: unknown,
  section?: string,
) {
  const result = await request(
    ipdUrl(key, suffix),
    body === undefined ? {} : { method: "POST", body },
  );
  const root = resultObject(result);
  if (section && !(section in root))
    throw new Error("The server did not return " + section + ".");
  return rows(section ? root[section] : result);
}
export async function ipdObject(key: Route, suffix = "", body?: unknown) {
  return resultObject(
    await request(
      ipdUrl(key, suffix),
      body === undefined ? {} : { method: "POST", body },
    ),
  );
}
export async function ipdWrite(
  key: Route,
  patient: RecordData,
  body: unknown,
  suffix = "",
  method = "POST",
  transactionId?: string,
  acceptPositiveScalar = false,
) {
  const context = observationContext(patient),
    generation = getSessionGeneration();
  ipdSession();
  const result = await confirmedMutation(
    "ipd:" + context.patientId + ":" + context.admissionId + ":" + key,
    async () => {
      const value = await request(ipdUrl(key, suffix), {
        method,
        body: method === "GET" ? undefined : body,
        patientId: context.patientId,
        transactionId,
      });
      if (
        acceptPositiveScalar &&
        ["number", "string"].includes(typeof value) &&
        Number.isSafeInteger(Number(value)) &&
        Number(value) > 0
      )
        return { success: true, id: Number(value), data: Number(value) };
      const row = record(value);
      if (
        value === true ||
        /success|shifted|saved|updated/i.test(text(row, "message", "response", "status")) ||
        row.success === true ||
        row.status === true
      )
        return { success: true, data: value, ...row };
      return value;
    },
  );
  assertSessionGeneration(generation);
  return result;
}
export async function loadIpdBoard(
  wardId = "",
  searchText = "",
  patientFrom = 0,
  showTpPatient = false,
) {
  const s = ipdSession();
  return rows(
    await request(ipdUrl("IPDWARDBED"), {
      method: "POST",
      body: {
        branchid: numericId(s.branchId, "branch"),
        filterWardId: wardId || "0",
        searchText,
        patientFrom,
        showTpPatient,
      },
    }),
  );
}
export async function loadAdmissionContext(
  patientId: string,
  admissionId = "",
): Promise<RecordData> {
  const list = await loadIpdBoard();
  const match = list.filter(
    (r) =>
      text(r, "clientid", "patientid", "patientId") === patientId &&
      (!admissionId || text(r, "admissionid", "admissionId") === admissionId),
  );
  if (match.length !== 1)
    throw new Error(
      "The selected admission could not be matched. Refresh the IPD board.",
    );
  return {
    ...match[0],
    patientid: patientId,
    admissionid: text(match[0], "admissionid", "admissionId"),
  };
}
export async function loadWardList() {
  return ipdLookup(
    "WARDLIST",
    encodeURIComponent(ipdSession().branchId),
    undefined,
    "wardlist",
  );
}
export async function loadDepartmentList() {
  return ipdLookup("DEPARTMENTNAMELIST");
}
export async function loadBedList(wardId: string) {
  numericId(wardId, "ward");
  return ipdLookup(
    "BEDINFOWARDWISE",
    encodeURIComponent(wardId),
    undefined,
    "bedlist",
  );
}
export function optionRow(list: RecordData[], id: string, label: string) {
  const found = list.filter((r) => text(r, "id", "value", "bedid") === id);
  if (found.length !== 1)
    throw new Error("Select a valid " + label + " from the loaded list.");
  return found[0];
}
export async function shiftBed(
  patient: RecordData,
  v: Record<string, string>,
  ward: RecordData,
) {
  const workflowGeneration = getSessionGeneration();

  const ctx = observationContext(patient),
    s = ipdSession();
  const beds = await loadBedList(v.wardId),
    bed = optionRow(beds, v.bedId, "available bed");
  if (Number(bed.active) === 1 || Number(bed.isUnderMaintainance) === 1)
    throw new Error("This bed is no longer available.");
  serverTime(v.time);
  assertSessionGeneration(workflowGeneration);
  return ipdWrite(
    "SHIFTIPDBED",
    patient,
    {
      patientid: ctx.patientId,
      addmissionid: ctx.admissionId,
      wardid: numericId(v.wardId, "ward"),
      wardname: text(ward, "wardname", "name"),
      bedid: numericId(v.bedId, "bed"),
      bedname: text(bed, "bedname", "name"),
      userid: s.userId,
      patientname: text(patient, "patient_name", "patientname", "patientName"),
      branch_id: s.branchId,
      sms_on_bedchange: v.sms === "true",
      shiftingTime: serverTime(v.time),
      whatsapp_on_bedchange: false,
    },
    "",
    "POST",
    undefined,
    true,
  );
}
export async function loadPatientIpdList(
  key:
    | "GETIPDPATIENTNOTIFICATONDATA"
    | "GETIPDPATIENTNURSINGDATA"
    | "GETIPDPATIENTINVESTIGATIONDATA",
  patient: RecordData,
) {
  const ctx = observationContext(patient);
  return scopedRows(
    await request(ipdUrl(key, encodeURIComponent(ctx.admissionId)), {
      patientId: ctx.patientId,
    }),
    patient,
  );
}
export async function markDose(
  patient: RecordData,
  parent: RecordData,
  dose: RecordData,
  nursing = false,
  remark = "",
) {
  const list = Array.isArray(parent.dosageList)
    ? parent.dosageList.map(record)
    : [];
  const id = text(dose, "id"),
    number = text(dose, "doseNumber");
  if (
    !id ||
    !number ||
    !list.some((d) => text(d, "id") === id && text(d, "doseNumber") === number)
  )
    throw new Error("Reload the administration schedule before updating.");
  const index = list.findIndex(
      (d) => text(d, "id") === id && text(d, "doseNumber") === number,
    ),
    pattern = text(parent, nursing ? "frequency" : "dosage").split("-");
  if (
    dose.flag === true ||
    dose.status === true ||
    pattern[index] === "0" ||
    ["1", "true"].includes(
      text(dose, "flag", "status", "isGiven").toLowerCase(),
    )
  )
    throw new Error("This scheduled dose is disabled or already completed.");
  return ipdWrite(
    nursing
      ? "UPDATEIPDPATIENTNURSINGFREQUENCYTIME"
      : "UPDATEIPDPATIENTPRESCRIPTIONTIME",
    patient,
    {
      userId: ipdSession().userId,
      id: numericId(id, "scheduled dose"),
      flag: true,
      doseNumber: numericId(number, "dose number"),
      ...(nursing ? {} : { remark }),
    },
  );
}
export async function stopPrescription(
  patient: RecordData,
  prescription: RecordData,
) {
  return ipdWrite("STOPPRESCRIPTION", patient, {
    removeUserId: ipdSession().userId,
    priscriptionId: numericId(
      text(prescription, "priscriptionId"),
      "prescription",
    ),
  });
}
export async function loadTreatment(
  patient: RecordData,
  from: string,
  to: string,
  type: string,
) {
  const ctx = observationContext(patient);
  validObservationDate(from);
  validObservationDate(to);
  if (from > to) throw new Error("Start date must be before end date.");
  if (!Array.from({ length: 18 }, (_, index) => String(index)).includes(type))
    throw new Error("Choose a valid treatment record type.");
  const result = await request(ipdUrl("GETTREATMENTRECORD"), {
    method: "POST",
    patientId: ctx.patientId,
    body: {
      patientId: ctx.patientId,
      addmissionId: ctx.admissionId,
      fromDate: from,
      toDate: to,
      recordType: Number(type),
    },
  });
  checkScope(result, patient);
  return checkScope(resultObject(result), patient);
}
export async function saveNursingRequest(
  patient: RecordData,
  v: Record<string, string>,
  category: RecordData,
  task: RecordData,
  frequency: RecordData,
) {
  const ctx = observationContext(patient),
    days = amount(v.days, "duration", true);
  if (!Number.isInteger(days)) throw new Error("Duration must be whole days.");
  const practitioner = numericId(
      text(patient, "practitionerid", "practitionerId"),
      "primary consultant",
    ),
    condition = Number(text(patient, "conditionid", "conditionId"));
  if (
    !text(patient, "conditionid", "conditionId") ||
    !Number.isSafeInteger(condition) ||
    condition < 0
  )
    throw new Error("Patient condition context is required.");
  const child = {
    category: text(category, "name"),
    taskname: text(task, "taskname", "name"),
    frequency: text(frequency, "name"),
    days,
    categoryid: numericId(text(category, "id"), "category"),
    patientid: ctx.patientId,
    practitionerid: practitioner,
    ipdid: ctx.admissionId,
    datetime: localDate() + " " + new Date().toTimeString().slice(0, 8),
    conditionid: condition,
  };
  return ipdWrite("SAVENURSINGCAREPLAN", patient, {
    conditionid: condition,
    ipdid: Number(ctx.admissionId),
    notes: v.notes || "",
    nursing_child_list: [child],
    patientid: numericId(ctx.patientId, "patient"),
    practitioner_id: practitioner,
  });
}
export async function saveNursingPlan(
  patient: RecordData,
  v: Record<string, string>,
) {
  const ctx = observationContext(patient);
  if (!v.diagnosis?.trim() || !v.planning?.trim() || !v.intervention?.trim())
    throw new Error("Enter diagnosis, planning and intervention.");
  return ipdWrite("SAVENURSEPLANDATA", patient, {
    diagnosis: v.diagnosis,
    evaluation: v.evaluation || "",
    id: 0,
    inference: null,
    intervention: v.intervention,
    addmissionId: ctx.admissionId,
    objective: v.objective || "",
    patientId: ctx.patientId,
    planning: v.planning,
    rationale: null,
    subjective: v.subjective || "",
  });
}
export async function saveConsultant(
  patient: RecordData,
  v: Record<string, string>,
  consultant: RecordData,
) {
  const ctx = observationContext(patient);
  const normalizedDate = validObservationDate(v.date);
  const normalizedTime = serverTime(v.time);
  return ipdWrite("REQUESTVISITINGCONSULTANT", patient, {
    date: normalizedDate,
    addmissionId: ctx.admissionId,
    patientId: ctx.patientId,
    fees: amount(consultant.fees, "consultant fees"),
    time: normalizedTime,
    visitBedId: numericId(text(patient, "bedid", "bedId"), "bed"),
    visitWardId: numericId(text(patient, "wardid", "wardId"), "ward"),
    visitingCounsultantId: numericId(text(consultant, "id"), "consultant"),
    id: v.id ? numericId(v.id, "consultant request") : 0,
  });
}
export async function loadConsultants(
  patient: RecordData,
  from = localDate(),
  to = localDate(),
) {
  const ctx = observationContext(patient);
  validObservationDate(from);
  validObservationDate(to);
  return scopedRows(
    await request(ipdUrl("VISITINGCONSULTANTDASHBOARDLIST"), {
      method: "POST",
      patientId: ctx.patientId,
      body: {
        addmissionId: ctx.admissionId,
        fromDate: from,
        toDate: to,
        searchText: "",
        consultantId: 0,
      },
    }),
    patient,
  );
}
export async function saveAllergy(
  patient: RecordData,
  v: Record<string, string>,
  original?: RecordData,
) {
  const ctx = observationContext(patient);
  if (original) checkScope(original, patient);
  if (!v.allergyName?.trim()) throw new Error("Enter an allergy name.");

  // Support DD/MM/YYYY and YYYY-MM-DD
  let ymdDate = (v.date || "").trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(ymdDate)) {
    const [d, m, y] = ymdDate.split("/");
    ymdDate = `${y}-${m}-${d}`;
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(ymdDate)) {
    ymdDate = localDate();
  }
  validObservationDate(ymdDate);

  const now = new Date();
  let timeStr = (v.time || "").trim();
  if (!timeStr || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(timeStr)) {
    timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
  }
  const formattedTime = serverTime(timeStr);

  return ipdWrite("SAVEALLERGIES", patient, {
    id: original ? numericId(original.id, "allergy record") : 0,
    clientid: ctx.patientId,
    ipdId: ctx.admissionId,
    opdId: 0,
    severity: v.severity || "",
    onSet: v.onSet || "",
    reaction: v.reaction || "",
    datetime: ymdDate + " " + formattedTime,
    allergyName: v.allergyName.trim(),
  });
}
export async function saveAssessment(
  patient: RecordData,
  v: Record<string, string>,
) {
  const ctx = observationContext(patient);
  const now = new Date();
  const curDate = localDate();
  const curTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:00`;

  const toServerDate = (val: string | undefined, fallback: string) => {
    const s = (val || fallback || "").trim();
    return validObservationDate(s);
  };

  const toServerTime = (val: string | undefined, fallback: string) => {
    const s = (val || fallback || "").trim();
    const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(s);
    if (match) {
      const hh = match[1];
      const mm = match[2];
      const ss = match[3] ?? "00";
      return `${hh}:${mm}:${ss}`;
    }
    return validObservationTime(s) + ":00";
  };

  const arrDate = toServerDate(v.arrivalDate, curDate);
  const arrTime = toServerTime(v.arrivalTime, curTime);

  const startDate = toServerDate(v.startDate, arrDate);
  const startTime = toServerTime(v.startTime, arrTime);

  const endDate = toServerDate(v.endDate, startDate);
  const endTime = toServerTime(v.endTime, startTime);

  const arrival = `${arrDate} ${arrTime}`;
  const start = `${startDate} ${startTime}`;
  const end = `${endDate} ${endTime}`;

  if (arrival > start || start > end)
    throw new Error(
      "Arrival, assessment start and end must be in chronological order.",
    );
  return ipdWrite("IPDASSESSMENTSLOG", patient, {
    id: null,
    arrivalDateTime: arrival,
    assesmentStartTime: start,
    assesmentEndTime: end,
    admissionId: ctx.admissionId,
  });
}
export async function loadDischarge(patient: RecordData) {
  const ctx = observationContext(patient);
  const result = await request(ipdUrl("IPDPATIENTDATA"), {
    method: "POST",
    patientId: ctx.patientId,
    body: {
      addmissionid: ctx.admissionId,
      clinicUserId: ipdSession().clinicId,
    },
  });
  const data = checkScope(resultObject(result), patient);
  if (
    !text(
      data,
      "addmission_id",
      "admissionid",
      "admissionId",
      "clientid",
      "patientid",
    )
  )
    throw new Error("Discharge patient data is missing.");
  return data;
}
export async function loadDischargeSteps(patient: RecordData) {
  const id = numericId(
    text(patient, "dischargeId", "dischargeid"),
    "discharge episode",
  );
  return scopedRows(
    await request(ipdUrl("DISCHARGEPROCESSLIST", String(id)), {
      patientId: observationContext(patient).patientId,
    }),
    patient,
  );
}
export async function dischargeStartStop(patient: RecordData, start: boolean) {
  return ipdWrite("DISCHARGESTARTSTOP", patient, {
    dischargeid: numericId(
      text(patient, "dischargeId", "dischargeid"),
      "discharge episode",
    ),
    userid: ipdSession().userId,
    flag: start ? 1 : 0,
    clientId: observationContext(patient).patientId,
  });
}
export async function updateDischargeChecklist(
  patient: RecordData,
  item: RecordData,
  status: boolean,
) {
  return ipdWrite("UPDATECHECKLIST", patient, {
    discharge_check_list: [
      {
        discharge_check_name_id_patient: numericId(
          item.discharge_check_name_id_patient,
          "checklist item",
        ),
        status: status ? 1 : 0,
        userid: ipdSession().userId,
      },
    ],
  });
}
export async function completeDischargeStep(patient: RecordData, step: number) {
  const workflowGeneration = getSessionGeneration();

  const steps = await loadDischargeSteps(patient),
    current = steps.find((s) => Number(s.stepid) === step);
  if (!current || ![1, 2, 3, 4].includes(step))
    throw new Error("Reload the discharge steps.");
  if (
    !Array.from({ length: step - 1 }, (_, i) => i + 1).every((n) =>
      steps.some((s) => Number(s.stepid) === n && String(s.status) === "1"),
    )
  )
    throw new Error("Complete the earlier discharge steps first.");
  const items = rows(current.discharge_checklist_name_array);
  if (items.some((s) => String(s.status) !== "1"))
    throw new Error("Complete every checklist item for this step first.");
  assertSessionGeneration(workflowGeneration);
  return ipdWrite("UPDATESTEPDISCHARGEPROCESS", patient, {
    process_number: step,
    status: 1,
    userid: ipdSession().userId,
    dischargeid: numericId(
      text(patient, "dischargeId", "dischargeid"),
      "discharge episode",
    ),
  });
}
export async function completeDischarge(patient: RecordData) {
  const workflowGeneration = getSessionGeneration();

  const ctx = observationContext(patient),
    steps = await loadDischargeSteps(patient);
  if (
    ![1, 2, 3, 4].every((step) =>
      steps.some((s) => Number(s.stepid) === step && String(s.status) === "1"),
    )
  )
    throw new Error("All four discharge clearance steps must be complete.");
  assertSessionGeneration(workflowGeneration);
  return ipdWrite("DISCHARGEPATIENT", patient, {
    dischargeid: numericId(
      text(patient, "dischargeId", "dischargeid"),
      "discharge episode",
    ),
    patientid: ctx.patientId,
    addmission_id: ctx.admissionId,
    bedid: numericId(text(patient, "bedid", "bedId"), "bed"),
    userid: ipdSession().userId,
  });
}

export async function loadThirdPartyMasters() {
  const response = await request(ipdUrl("THIRDPARTYLIST")),
    root = resultObject(response);
  if ("thirdpartylist" in root || "thirdpartytypelist" in root) {
    if (
      !Array.isArray(root.thirdpartylist) ||
      !Array.isArray(root.thirdpartytypelist)
    )
      throw new Error("The server returned incomplete third-party masters.");
    return {
      types: rows(root.thirdpartytypelist),
      parties: rows(root.thirdpartylist).map((r) => ({
        ...r,
        id: text(r, "third_party_id", "id"),
        name: text(r, "company_name", "name"),
      })),
    };
  }
  return {
    types: [] as RecordData[],
    parties: rows(response).map((r) => ({
      ...r,
      id: text(r, "third_party_id", "id"),
      name: text(r, "company_name", "name"),
    })),
  };
}
