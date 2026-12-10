import { opdUrl } from "../config/opd-api";
import { assertSessionGeneration, getSession, getSessionGeneration, getUserInformation, request, resultObject } from "../core/client";
import { employeeProfileFromUserInformation, ensureUserInformation } from "../core/user-information";
import { confirmedMutation } from "../core/mutations";
import { record, rows, text, type RecordData } from "../core/contracts";
import type {
  BookOpdAppointmentInput,
  OpdAppointmentSlot,
  OpdAppointmentStatus,
  OpdDoctorOption,
  OpdLocationOption,
  OpdSpecializationOption,
  OpdPatientInfo,
  OpdVitalsData,
  SaveOpdVitalsInput,
  OpdChargeDraft,
  OpdClinicalNoteInput,
  OpdDiaryInput,
  OpdDiarySlot,
  OpdFollowUpInput,
  OpdPatientEditInput,
} from "../features/opd/types";

function parseStatus(statusCode: unknown): OpdAppointmentStatus {
  const s = String(statusCode ?? "").trim().toLowerCase();
  if (s === "0" || s === "booked" || s === "new" || s === "unbooked") return "Booked";
  if (s === "1" || s === "arrived" || s === "checked in" || s === "waiting") return "Arrived";
  if (s === "2" || s === "being seen" || s === "in consultation") return "Being Seen";
  if (s === "3" || s === "4" || s === "completed") return "Completed";
  if (s === "cancelled" || s === "cancel") return "Cancelled";
  if (s === "dna" || s === "did not attend") return "DNA";
  return "Booked";
}

export function normalizeOpdPatient(row: RecordData): OpdPatientInfo {
  const patientId = text(row, "patientid", "patientId", "clientid", "clientId", "patient_id");
  const uhid = text(row, "uhid", "UHID", "patientUhid");
  const initial = text(row, "initial");
  const firstName = text(row, "patient_firstname", "firstname", "firstName");
  const middleName = text(row, "patient_middlename", "middlename", "middleName");
  const lastName = text(row, "patient_surname", "surname", "lastname", "lastName");

  const computedName = [initial, firstName, middleName, lastName].filter(Boolean).join(" ").trim();
  const name =
    text(row, "patient_name", "patientname", "name") ||
    computedName ||
    "Patient #" + (uhid || patientId);

  const rawAge = row.age ?? row.childAge;
  const age = rawAge ? String(rawAge) : text(row, "age", "childAge");

  const rawThirdPartyId =
    row.third_party_name_id ??
    row.third_party_type_id ??
    row.tpid ??
    row.thirdPartyId ??
    row.thirdparty_id ??
    0;
  const thirdPartyId = Number(rawThirdPartyId) > 0 ? Number(rawThirdPartyId) : 0;
  const rawCampId = row.campid ?? row.campId ?? 0;
  const campId = Number(rawCampId) > 0 ? Number(rawCampId) : 0;

  const defaultWhoPay = thirdPartyId > 0 ? "Third Party" : "Patient (Self)";
  const whoPay = text(row, "whopay", "whoPay", "payee") || defaultWhoPay;

  return {
    patientId: patientId || uhid,
    uhid: uhid || patientId,
    name,
    firstName,
    middleName,
    lastName,
    age: age ? (Number(age) > 5 ? age + " Y" : age) : "—",
    gender: text(row, "gender", "sex", "patientGender") || "—",
    contactNumber: text(row, "patient_phone_mobile", "contact_number", "mobile", "phone"),
    address: text(row, "patient_address", "address", "patientaddress"),
    bloodGroup: text(row, "blood_group", "bloodGroup"),
    whoPay,
    thirdPartyCompanyName: text(row, "thirdparty_companyname", "thirdPartyCompanyName", "tpCompanyName"),
    thirdPartyId,
    campId,
    email: text(row, "email"),
    raw: row,
  };
}

/** Safe helper to unpack list arrays from varied SmartCare API wrappers */
function extractList(response: unknown): RecordData[] {
  if (!response) return [];
  if (Array.isArray(response)) return rows(response);
  const obj = record(response);
  const subData = record(obj.data ?? obj.result);

  // Check common SmartCare list properties on both root and data/result
  const listKeys = [
    "practitionerList",
    "practionerList",
    "doctorList",
    "diarySlots",
    "dashboardlist",
    "appointmentList",
    "dataList",
    "data",
    "result",
    "records",
    "items",
    "list",
    "patientList",
    "patients",
  ];

  for (const source of [obj, subData]) {
    for (const k of listKeys) {
      if (Array.isArray(source[k])) {
        return rows(source[k]);
      }
    }
  }

  // Try default rows() unwrap
  try {
    return rows(response);
  } catch {
    return [];
  }
}

export function normalizeOpdSlot(row: RecordData): OpdAppointmentSlot {
  const appointmentId = text(row, "appointment_id", "appointmentId", "id", "apmslotid");
  const patientId = text(row, "patient_id", "patientid", "clientid", "clientId");
  const uhid = text(row, "uhid", "UHID", "patientUhid");
  const rawPatientName = text(row, "patient_name", "patientname", "name", "clientName").trim();
  const rawPatientId = text(row, "patient_id", "patientid", "clientid", "clientId").trim();
  const isFreeSlot = (!rawPatientName || rawPatientName === "") && (!rawPatientId || rawPatientId === "0");
  const statusNum = row.appointment_staus ?? row.appointment_status ?? row.status ?? row.apmt_status;

  const startTime = text(row, "appointment_start_time", "starttime", "slotTime", "appointment_time");
  const endTime = text(row, "appointment_end_time", "endtime");
  const slotTime =
    startTime && endTime ? startTime + " - " + endTime : startTime || "—";

  const rawDoctorName = text(
    row,
    "practitionername",
    "parctitionerName",
    "practitioner_name",
    "doctorName",
    "doctor_name",
    "practitionerName",
    "formal_name",
    "name",
  ).trim();
  const practitionerName = rawDoctorName
    ? (/^dr\.?\s+/i.test(rawDoctorName) ? rawDoctorName.replace(/^dr\.?\s+/i, "Dr. ") : `Dr. ${rawDoctorName}`)
    : "Assigned Doctor";

  const status: OpdAppointmentStatus = isFreeSlot ? "Free" : parseStatus(statusNum);
  const paymentStatus = Number(row.payment_status ?? row.paymentstatus ?? 0);
  const appointmentAs = text(row, "appointment_as", "appointmentAs", "type") || "In-Person";

  return {
    appointmentId,
    patientId: isFreeSlot ? "" : patientId,
    uhid: isFreeSlot ? "" : uhid,
    patientName: isFreeSlot ? "" : (rawPatientName || "Patient #" + (uhid || patientId)),
    gender: isFreeSlot ? "—" : (text(row, "gender", "sex", "patientGender") || "—"),
    age: isFreeSlot ? "—" : (text(row, "age", "childAge") || "—"),
    contactNumber: isFreeSlot ? "" : text(row, "contact_number", "patient_phone_mobile", "mobile", "phone"),
    address: isFreeSlot ? "" : text(row, "patient_address", "address", "patientaddress"),
    whoPay: isFreeSlot ? "" : (text(row, "whopay", "whoPay", "payee") || "Self"),
    thirdPartyCompanyName: text(row, "thirdparty_companyname", "thirdPartyCompanyName", "tpCompanyName"),
    practitionerId: text(row, "practitionerid", "practitioner_id", "practitionerId", "doctor_id", "doctorId"),
    practitionerName,
    doctorQualification: text(row, "practitonerQualification", "owner_qualification", "doctorQualification", "qualification", "degree"),
    appointmentDate: text(row, "appointment_date", "date"),
    startTime,
    endTime,
    slotTime,
    sequenceNumber: text(row, "token_id", "opdSequenceNumber", "sequenceNumber", "token", "token_no", "tokenNo", "sequence_number") || (isFreeSlot ? "" : "—"),
    status,
    paymentStatus,
    chargeName: text(row, "chargename", "charge_name", "chargeName", "item_name"),
    chargeAmount: Number(row.charge_amount ?? row.amount ?? row.rate ?? 0),
    appointmentAs,
    paymentDate: text(row, "paymentDate", "payment_date", "paymentDateTime"),
    raw: row,
  };
}

/** Search patients by name, mobile, UHID, or Barcode via smartcaremain/patient/fetchlist */
export async function searchOpdPatients(term: string, page = 0): Promise<OpdPatientInfo[]> {
  const session = getSession();
  const branchId = Number(session?.branchId || 1);

  const response = await request(opdUrl("MAINPATIENTLIST"), {
    method: "POST",
    body: {
      searchText: term.trim(),
      limit: `${page * 50},50`,
      from_patient_panle: 0,
      branchid: branchId,
      lastmodified: "",
    },
  });

  const list = extractList(response);
  return list
    .filter((item) => {
      const pid = text(item, "patientid", "patientId", "clientid");
      return Boolean(pid || text(item, "uhid"));
    })
    .map(normalizeOpdPatient);
}

/** Looks up patient information by Client ID / UHID / Barcode */
export async function lookupOpdPatient(idOrBarcode: string): Promise<OpdPatientInfo> {
  const clean = idOrBarcode.trim();
  if (!clean) throw new Error("Barcode or patient identifier is empty.");

  // If clean is purely numeric or looks like client ID, try direct patient information lookup first
  try {
    const directRes = await request(opdUrl("PATIENTINFO", encodeURIComponent(clean)), {
      patientId: clean,
    });
    const body = record(record(directRes).data ?? directRes);
    const info = body.patient_information ?? body.patientInformation ?? body;
    if (info && (typeof info === "object" && !Array.isArray(info) && Object.keys(info).length > 0)) {
      return normalizeOpdPatient(record(info));
    }
    if (Array.isArray(info) && info.length > 0) {
      return normalizeOpdPatient(record(info[0]));
    }
  } catch {
    // Fall back to searching by UHID / Barcode / Text
  }

  // Fallback: search via fetchlist
  const results = await searchOpdPatients(clean, 0);
  if (results.length > 0) {
    // Look for exact UHID or patient ID match first
    const exact = results.find(
      (p) =>
        p.uhid.toLowerCase() === clean.toLowerCase() ||
        p.patientId.toLowerCase() === clean.toLowerCase()
    );
    return exact || results[0];
  }

  throw new Error("No patient found matching identifier: " + clean);
}

/** Load OPD appointments / dashboard list by date and practitioner */
export async function loadOpdAppointments(params: {
  date?: string; // YYYY-MM-DD
  doctorId?: number | string;
  locationId?: number | string;
}): Promise<OpdAppointmentSlot[]> {
  const session = getSession();
  const branchId = Number(session?.branchId || 1);
  const today = new Date().toISOString().split("T")[0];
  const appointmentDate = params.date || today;
  const practitionerId = Number(params.doctorId || 0);
  const locationId = Number(params.locationId || 1);

  let appointments: OpdAppointmentSlot[] = [];

  try {
    const response = await request(opdUrl("OPDDASHBOARDLIST"), {
      method: "POST",
      body: {
        appointment_date: appointmentDate,
        branch_id: branchId,
        location_id: locationId,
        locationDepatrment: locationId,
        practitioner_id: practitionerId,
      },
    });

    const list = extractList(response);
    appointments = list.map(normalizeOpdSlot);
  } catch (err: any) {
    if (__DEV__) {
      console.warn("[loadOpdAppointments OPDDASHBOARDLIST]", err?.message || err);
    }
  }

  // Also load from GETOPDSLOTQUEUE (matching web OpdQueue.js)
  try {
    const queueRes = await request(opdUrl("GETOPDSLOTQUEUE"), {
      method: "POST",
      body: {
        fromDate: appointmentDate,
        toDate: appointmentDate,
      },
    });
    const queueList = extractList(queueRes);
    if (queueList.length > 0) {
      const mappedQueue: OpdAppointmentSlot[] = queueList.map((r, idx) => {
        const appointmentId = text(r, "id", "slotId", "appointmentId") || `q-${idx}`;
        const patientName = (text(r, "patientName", "name") || "").replace(/\s+/g, " ").trim();
        const rawDoctorId = text(r, "practitionerId", "doctorId");
        const statusVal = text(r, "status") || (r.status === 1 ? "Booked" : "Booked");

        return {
          appointmentId,
          patientId: text(r, "patientId", "id"),
          uhid: text(r, "uhid") || text(r, "patientId", "id"),
          patientName: patientName || "Patient",
          gender: text(r, "gender") || "—",
          age: text(r, "age") || "—",
          contactNumber: text(r, "mobile", "contact_number", "phone"),
          address: text(r, "address"),
          whoPay: text(r, "whoPay") || "Self",
          thirdPartyCompanyName: text(r, "thirdPartyCompanyName"),
          practitionerId: rawDoctorId,
          practitionerName: text(r, "doctor", "practitionerName") || (rawDoctorId ? `Doctor #${rawDoctorId}` : "Assigned Doctor"),
          doctorQualification: "",
          appointmentDate: text(r, "visitDate", "date") || appointmentDate,
          startTime: text(r, "slotTime", "time"),
          endTime: "",
          slotTime: text(r, "slotTime") || "—",
          sequenceNumber: text(r, "sequenceNumber", "token", "id") || String(idx + 1),
          status: parseStatus(statusVal),
          paymentStatus: 0,
          chargeName: text(r, "chargeName", "remark"),
          chargeAmount: 0,
          raw: r,
        };
      });

      // Merge avoiding duplicates by appointmentId / patientId + time
      const seen = new Set(appointments.map((a) => `${a.appointmentId}_${a.patientId}`));
      for (const q of mappedQueue) {
        if (!seen.has(`${q.appointmentId}_${q.patientId}`)) {
          // If specific doctor is selected, filter queue by practitionerId
          if (practitionerId > 0 && String(q.practitionerId) !== String(practitionerId)) {
            continue;
          }
          appointments.push(q);
          seen.add(`${q.appointmentId}_${q.patientId}`);
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return appointments;
}

/** Load OPD Vitals for patient */
export async function loadOpdVitals(patientId: string | number): Promise<OpdVitalsData | null> {
  const id = String(patientId);
  try {
    const response = await request(opdUrl("PATIENTVITALS", encodeURIComponent(id)), {
      patientId: id,
    });
    const body = record(record(response).data ?? response);
    if (!Object.keys(body).length) return null;

    return {
      id: text(body, "id"),
      dateTime: text(body, "date_time", "dateTime", "vital_date"),
      temperature: text(body, "temprature", "tempr", "temp"),
      sysBp: text(body, "sysbp", "sysBp"),
      diaBp: text(body, "diabp", "diaBp"),
      pulse: text(body, "pulse"),
      spo2: text(body, "spo", "spo2"),
      rbs: text(body, "rbs", "randomBloodSugar"),
      fastingSugar: text(body, "sugarfasting", "sugarFasting"),
      postMealSugar: text(body, "sugarpostmeal", "sugarPostMeal"),
      respiratoryRate: text(body, "respiratoryRate", "respiratoryrate", "rr"),
      heartRate: text(body, "heartRate", "heartrate"),
      height: text(body, "height"),
      weight: text(body, "weight"),
      bmi: text(body, "bmi"),
      raw: body,
    };
  } catch {
    return null;
  }
}

/** Load the complete OPD vitals history used by the web statistics report. */
export async function loadOpdVitalsHistory(patientId: string | number): Promise<OpdVitalsData[]> {
  const id = String(patientId);
  const normalize = (row: RecordData, fallbackDate = ""): OpdVitalsData => ({
    id: text(row, "id", "vitalsid", "vitalId"),
    dateTime: text(row, "date_time", "dateTime", "vital_date", "datetime") || fallbackDate,
    temperature: text(row, "temprature", "tempr", "temp"),
    sysBp: text(row, "sysbp", "sysBp"),
    diaBp: text(row, "diabp", "diaBp"),
    pulse: text(row, "pulse"),
    spo2: text(row, "spo", "spo2"),
    rbs: text(row, "rbs", "randomBloodSugar"),
    fastingSugar: text(row, "sugarfasting", "sugarFasting"),
    postMealSugar: text(row, "sugarpostmeal", "postmeal", "sugarPostMeal"),
    respiratoryRate: text(row, "respiratoryRate", "respiratoryrate", "rr"),
    heartRate: text(row, "heartRate", "heartrate", "hr"),
    height: text(row, "height"),
    weight: text(row, "weight"),
    bmi: text(row, "bmi"),
    raw: row,
  });

  const hasVitalValues = (v: OpdVitalsData) =>
    Boolean(v.temperature || v.sysBp || v.diaBp || v.pulse || v.spo2 || v.rbs || v.weight || v.bmi);

  try {
    const response = await request(opdUrl("PATIENTVITALSLIST", encodeURIComponent(id)), { patientId: id });
    const listRows = extractList(response);
    if (!listRows.length) {
      const current = await loadOpdVitals(id);
      return current ? [current] : [];
    }

    // Order newest first (PATIENTVITALSLIST often returns oldest-first)
    const reversed = [...listRows].reverse().slice(0, 20);

    // Check if PATIENTVITALSLIST already includes values; if not, fetch PATIENTVITALSHISTORY per vitalId (1:1 Web PatientEmr.js)
    const enriched = await Promise.all(
      reversed.map(async (item) => {
        const base = normalize(item);
        if (hasVitalValues(base)) return base;
        const vitalId = text(item, "vitalId", "vitalsid", "id");
        if (!vitalId) return base;
        try {
          const histRes = await request(opdUrl("PATIENTVITALSHISTORY"), {
            method: "POST",
            patientId: "0",
            body: {
              clientid: id,
              id: Number(vitalId) || vitalId,
            },
          });
          const histRows = extractList(histRes);
          const detail = histRows[0] ?? record(record(histRes).data ?? histRes);
          if (detail && Object.keys(detail).length > 0) {
            return normalize(detail, base.dateTime);
          }
        } catch {
          // keep base row with dateTime
        }
        return base;
      }),
    );

    const valid = enriched.filter((row) => Object.values(row).some(Boolean));
    if (valid.length > 0) return valid;
    const current = await loadOpdVitals(id);
    return current ? [current] : [];
  } catch {
    try {
      const response = await request(opdUrl("PATIENTVITALSHISTORY"), {
        method: "POST",
        patientId: "0",
        body: { clientid: id, id: 0 },
      });
      const list = extractList(response).map((r) => normalize(r)).filter((row) => Object.values(row).some(Boolean));
      if (list.length > 0) return list;
    } catch {
      // fall through
    }
    const current = await loadOpdVitals(id);
    return current ? [current] : [];
  }
}

/** Check the same active-admission guard used by SmartCare before OPD-to-IPD conversion. */
export async function isOpdPatientAdmitted(patientId: string | number): Promise<boolean> {
  const id = String(patientId);
  const response = await request(opdUrl("IPDPATIENTADMITCHECK", encodeURIComponent(id)), { patientId: id });
  if (typeof response === "boolean") return response;
  if (typeof response === "number") return response > 0;
  if (typeof response === "string") return ["1", "true", "yes", "active"].includes(response.trim().toLowerCase());
  const obj = record(response);
  const value = obj.data ?? obj.result ?? obj.admitted ?? obj.active ?? obj.isAdmitted;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  if (typeof value === "string") return ["1", "true", "yes", "active"].includes(value.trim().toLowerCase());
  return Number(text(obj, "admissionId", "admissionid", "id")) > 0;
}

/** Update the editable patient fields without dropping the server's existing record fields. */
export async function updateOpdPatient(input: OpdPatientEditInput, existing: RecordData = {}) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const mobile = input.mobile.trim();
  if (!firstName || !lastName) throw new Error("Enter the patient's first and last name.");
  if (!/^[6-9]\d{9}$/.test(mobile) && !/^\d{7,14}$/.test(mobile)) throw new Error("Enter a valid mobile number.");
  if (!["Male", "Female", "Other"].includes(input.gender)) throw new Error("Choose gender.");
  if (!input.address.trim()) throw new Error("Enter the patient's address.");
  const patientId = opdNumber(input.patientId, "patient");
  return opdWrite("UPDATEPATIENT", patientId, {
    ...existing,
    patientid: patientId,
    patient_id: patientId,
    firstname: firstName.toUpperCase(),
    middlename: (input.middleName || "").trim().toUpperCase(),
    lastname: lastName.toUpperCase(),
    fullname: [firstName, input.middleName, lastName].filter(Boolean).join(" ").trim().toUpperCase(),
    mobile_number: mobile,
    contact_number: mobile,
    gender: input.gender,
    address: input.address.trim(),
    mailid: input.email?.trim() || "",
    email: input.email?.trim() || "",
    userid: getSession()?.userId || "",
    branch_id: Number(getSession()?.branchId || 1),
  });
}

/** Save OPD Vitals to server */
export async function saveOpdVitals(data: SaveOpdVitalsInput): Promise<boolean> {
  const now = new Date();
  const dateStr = now.toISOString().split("T")[0];
  const timeStr = now.toTimeString().split(" ")[0];
  const dateTime = `${dateStr} ${timeStr}`;

  // Calculate BMI if height & weight provided
  let bmi = data.bmi || "";
  const h = Number(data.height);
  const w = Number(data.weight);
  if (!bmi && h > 0 && w > 0) {
    const hMeter = h / 100;
    bmi = String(Math.round((w / (hMeter * hMeter)) * 100) / 100);
  }

  const payload = {
    id: 0,
    patientid: Number(data.patientId),
    opd_appointmentid: Number(data.appointmentId || 0),
    date_time: dateTime,
    temprature: data.temperature || "",
    sysbp: data.sysBp || "",
    diabp: data.diaBp || "",
    pulse: data.pulse || "",
    spo: data.spo2 || "",
    rbs: data.rbs || "",
    sugarfasting: data.fastingSugar || "",
    sugarpostmeal: data.postMealSugar || "",
    respiratoryRate: data.respiratoryRate || "",
    heartRate: data.heartRate || "",
    height: data.height || "",
    weight: data.weight || "",
    bmi,
    head_cir: "",
    stepsCounter: "",
    sleepDuration: "",
    caloriesBurned: "",
    bodyFatMass: "",
    bloodGlucose: "",
    caloriesIntake: "",
    fluidIntake: "",
    dietType: "",
    tobacoSmockingStatus: "",
    alcholStatus: "",
    ageOfMearche: "",
    ageOfMenopause: "",
    lastMenstrualPeriod: "",
  };

  const response = await request(opdUrl("SAVEPATIENTVITALS"), {
    method: "POST",
    patientId: String(data.patientId),
    body: payload,
  });

  return Boolean(response);
}

/** Update OPD appointment activity status (Arrived, Being Seen, Completed, Cancelled, DNA) */
function toServerCommencing(dateStr?: string, startTime?: string): string {
  const now = new Date();
  const timePart = (startTime || now.toTimeString().slice(0, 5)).slice(0, 5);
  let datePart = (dateStr || "").trim();
  const ddmmyyyy = datePart.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmmyyyy) {
    datePart = `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    datePart = now.toISOString().split("T")[0];
  }
  return `${datePart} ${timePart}:00`;
}

export async function updateOpdAppointmentActivity(params: {
  appointmentId: string | number;
  patientId: string | number;
  status: "Arrived" | "Being Seen" | "Completed" | "Cancelled" | "DNA";
  doctorId?: string | number;
  doctorName?: string;
  chargeName?: string;
  patientName?: string;
  appointmentDate?: string;
  startTime?: string;
  commencing?: string;
  dnaReason?: string;
  dnaNotes?: string;
  dnaDate?: string;
  treatmentEpisodeId?: string | number;
}): Promise<boolean> {
  const session = getSession();
  const now = new Date();
  const startTime = (params.startTime || now.toTimeString().slice(0, 5)).slice(0, 5);
  const todayIso = now.toISOString().split("T")[0];
  const commencing =
    params.commencing && /^\d{4}-\d{2}-\d{2}/.test(params.commencing)
      ? params.commencing
      : toServerCommencing(params.appointmentDate, startTime);

  const payload: Record<string, unknown> = {
    id: Number(params.appointmentId),
    patient_id: Number(params.patientId),
    patientname: params.patientName || "",
    appointment_status: params.status,
    practitioner_id: Number(params.doctorId || 0),
    practitioner_name: params.doctorName || "",
    charge_name: params.chargeName || "",
    added_by: session?.userId || "",
    branch_id: 0,
    starttime: startTime,
    notes: params.dnaNotes || "notes",
    cancel: params.status === "Cancelled" ? 1 : 0,
    anesthesia_id: 0,
    anidoctorfees: 0,
    apmslotid: 0,
    apmt_as: "",
    appointment_charge: "",
    assistaffcharge: 0,
    charge_id: 0,
    commencing,
    condition_id: 0,
    dept: "",
    duration: "",
    endtime: "",
    ipdno: 0,
    location_name: "",
    opdbooktime: "",
    ot_type: "",
    otid: 0,
    panetcharge: 0,
    procedures: "",
    psurcharge: 0,
    reqdatetime: "",
    room: "",
    sic: 0,
    surgeon_id: 0,
    treatmentEpisodeId: Number(params.treatmentEpisodeId || 0),
    wardid: 0,
    whopay: "",
    invoice_id: "",
    ...(params.status === "DNA"
      ? {
          date_dna: params.dnaDate || todayIso,
          dnaReason: params.dnaReason || "Patient did not attend",
          dna_status: 1,
          dnanotes: params.dnaNotes || "",
        }
      : {}),
  };

  const response = await request(opdUrl("OPDRECORDACTIVITYLOG"), {
    method: "POST",
    patientId: String(params.patientId),
    body: payload,
  });

  return Boolean(response);
}

export function normalizeOpdDoctor(item: RecordData): OpdDoctorOption | null {
  const id = text(
    item,
    "id",
    "practitioner_id",
    "practitionerid",
    "practitionerId",
    "userid",
    "userId",
    "doctor_id",
    "doctorId",
    "practid",
    "value",
  );

  const rawName = text(
    item,
    "practitionername",
    "practitionerName",
    "practionername",
    "practionerName",
    "parctitionerName",
    "parctitionername",
    "practitioner_name",
    "doctorName",
    "doctor_name",
    "docName",
    "doc_name",
    "formal_name",
    "name",
    "fullName",
    "userName",
    "username",
    "empName",
    "employee_name",
    "label",
    "title",
    "text",
  ).trim();

  const firstName = text(item, "firstName", "first_name", "firstname").trim();
  const lastName = text(item, "lastName", "last_name", "lastname", "surname").trim();
  const combinedName = [firstName, lastName].filter(Boolean).join(" ").trim();

  const effectiveName = rawName || combinedName;

  // Filter out SmartCare placeholder items like "Select Practitioner" or empty id="0"
  if (
    id === "0" ||
    /^select\b/i.test(effectiveName) ||
    /^none\b/i.test(effectiveName)
  ) {
    return null;
  }

  if (!id && !effectiveName) return null;

  // Clean "Dr." or "Dr" prefix and standardize to "Dr. <Name>"
  let cleanName = effectiveName;
  if (cleanName) {
    const stripped = cleanName.replace(/^dr\.?\s+/i, "").trim();
    cleanName = stripped ? `Dr. ${stripped}` : (id ? `Doctor #${id}` : "Assigned Consultant");
  } else {
    cleanName = id ? `Doctor #${id}` : "Assigned Consultant";
  }

  const qualification = text(
    item,
    "owner_qualification",
    "qualification",
    "degree",
    "practitonerQualification",
    "doctorQualification",
    "doc_qualification",
  ).trim();

  const specialization = text(
    item,
    "specialization_name",
    "specialization",
    "speciality",
    "speciality_name",
    "departmentName",
    "dept_name",
    "department",
    "specializationName",
  ).trim();

  const specializationId = text(
    item,
    "specializationid",
    "specialization_id",
    "specializationId",
    "dept_id",
    "departmentId",
    "condition_id",
  ).trim();

  return {
    id: id || cleanName,
    name: cleanName,
    qualification,
    specialization,
    specializationId,
  };
}

/** Load Locations for OPD / Billing */
export async function loadOpdLocations(): Promise<OpdLocationOption[]> {
  try {
    const res = await request(opdUrl("DEPARTMENTLOCATION"), {
      method: "GET",
    });
    const items = extractList(res);
    const mapped = items.map((r) => {
      const cityName = text(r, "cityname", "cityName", "city");
      const baseName = text(r, "name", "location_name", "departmentname") || "Main Clinic";
      const fullName = text(r, "fullname") || (cityName ? `${baseName} ( ${cityName} )` : baseName);
      return {
        id: text(r, "id", "location_id", "departmentlocationid") || "1",
        name: fullName,
      };
    });
    return mapped.length > 0 ? mapped : [{ id: "1", name: "Main Clinic Location" }];
  } catch {
    return [{ id: "1", name: "Main Clinic Location" }];
  }
}

/** Load Medical Specializations */
export async function loadOpdSpecializations(): Promise<OpdSpecializationOption[]> {
  try {
    const res = await request(opdUrl("SPECIALIZATIONLIST"), {
      method: "GET",
    });
    const obj = record(res);
    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(obj.specializationList)
      ? obj.specializationList
      : extractList(res);
    const mapped = rows(rawList).map((r) => ({
      id: text(r, "id", "specializationid", "specialization_id") || "0",
      name: text(r, "name", "specializationname", "specialization_name") || "General",
    }));
    return mapped.length > 0 ? mapped : [];
  } catch {
    return [];
  }
}

/** Load Doctors / Consultants list with OPD diary */
export async function loadOpdPractitioners(params?: {
  withDiaryOnly?: boolean;
  specializationId?: string | number;
  date?: string;
}): Promise<OpdDoctorOption[]> {
  const session = getSession();
  const branchId = Number(session?.branchId || 1);
  const targetDate = params?.date || new Date().toISOString().split("T")[0];
  const specId = Number(params?.specializationId || 0);

  function mapDoctorList(rawItems: RecordData[]): OpdDoctorOption[] {
    const result: OpdDoctorOption[] = [];
    const seenIds = new Set<string>();

    for (const item of rawItems) {
      const doc = normalizeOpdDoctor(item);
      if (doc && !seenIds.has(doc.id)) {
        seenIds.add(doc.id);
        result.push(doc);
      }
    }
    return result;
  }

  // If user requests withDiaryOnly, check PRACTITIONERLISTWITHDIARY first
  if (params?.withDiaryOnly) {
    try {
      const resWithDiary = await request(opdUrl("PRACTITIONERLISTWITHDIARY"), {
        method: "POST",
        body: {
          branchid: branchId,
          specializationid: specId,
          date: targetDate,
        },
      });
      const items = extractList(resWithDiary);
      const mapped = mapDoctorList(items);
      if (mapped.length > 0) return mapped;
    } catch {
      // Continue to fallback
    }
  }

  // 1. Try PRACTITIONERLIST (POST with branchid, specializationid)
  try {
    const resList = await request(opdUrl("PRACTITIONERLIST"), {
      method: "POST",
      body: {
        branchid: branchId,
        specializationid: specId,
      },
    });
    const items = extractList(resList);
    const mapped = mapDoctorList(items);
    if (mapped.length > 0) return mapped;
  } catch {
    // Continue to next attempt
  }

  // 2. Try PRACTITIONERLISTWITHDIARY
  try {
    const resWithDiary = await request(opdUrl("PRACTITIONERLISTWITHDIARY"), {
      method: "POST",
      body: {
        branchid: branchId,
        specializationid: specId,
        date: targetDate,
      },
    });
    const items = extractList(resWithDiary);
    const mapped = mapDoctorList(items);
    if (mapped.length > 0) return mapped;
  } catch {
    // Continue to fallback
  }

  // 3. Fallback: try GET request for PRACTITIONERLIST
  try {
    const resGetList = await request(opdUrl("PRACTITIONERLIST"), {
      method: "GET",
    });
    const items = extractList(resGetList);
    const mapped = mapDoctorList(items);
    if (mapped.length > 0) return mapped;
  } catch {
    // Continue
  }

  // 4. Fallback: try GET request for PRACTITIONERLISTWITHDIARY
  try {
    const resGet = await request(opdUrl("PRACTITIONERLISTWITHDIARY"), {
      method: "GET",
    });
    const items = extractList(resGet);
    const mapped = mapDoctorList(items);
    if (mapped.length > 0) return mapped;
  } catch {
    // Continue
  }

  return [];
}

/** Load OPD Investigation Types */
export async function loadOpdInvestigationTypes(jobTitleId = 0): Promise<{ id: string; name: string }[]> {
  try {
    const res = await request(opdUrl("INVESTIGATIONTYPELIST", `${jobTitleId}/0`), {
      method: "GET",
    });
    const items = extractList(res);
    return items.map((r) => ({
      id: text(r, "id", "investigationTypeId", "typeId") || "1",
      name: text(r, "name", "investigationTypeName", "typeName") || "Pathology",
    }));
  } catch {
    return [
      { id: "1", name: "Pathology" },
      { id: "2", name: "Radiology" },
      { id: "3", name: "Biochemistry" },
      { id: "4", name: "Haematology" },
      { id: "5", name: "Microbiology" },
    ];
  }
}

/** Search OPD Investigation test names */
export async function searchOpdInvestigationTests(typeId?: string | number, term = ""): Promise<RecordData[]> {
  try {
    const res = await request(opdUrl("INVESTIGATIONNEWPARAMETERLIST"), {
      method: "POST",
      body: {
        investigationTypeId: Number(typeId || 0),
        searchKey: term.trim(),
      },
    });
    return extractList(res);
  } catch {
    return [];
  }
}

/** Save an Investigation request for an OPD patient */
export async function saveOpdInvestigationRequest(params: {
  patient: OpdPatientInfo;
  appointmentId?: string | number;
  doctorId?: string | number;
  doctorName?: string;
  tests: { testId: string | number; testName: string; investigationTypeId?: string | number; priority?: string; indication?: string }[];
  remarks?: string;
}) {
  if (!params.tests.length) throw new Error("Select at least one investigation test.");
  const patientId = opdNumber(params.patient.patientId, "patient");
  const practitionerId = opdNumber(params.doctorId || 0, "practitioner");
  const now = nowServer();

  const testList = params.tests.map((t, idx) => ({
    advice: params.remarks || t.indication || "",
    adviceInEnglish: 1,
    adviceInHindi: 0,
    adviceInRegional: 0,
    categoryName: "",
    commonInstruction: "",
    date: todayLocal(),
    dateTime: now,
    discountAmount: 0,
    discountType: 0,
    doctorId: practitionerId,
    id: Number(t.testId || 0),
    investigationDate: todayLocal(),
    investigationId: Number(t.testId || 0),
    investigationName: t.testName,
    investigationTypeId: Number(t.investigationTypeId || 1),
    isPackage: 0,
    opdAppointmentId: Number(params.appointmentId || 0),
    patientId,
    practitionerId,
    practitionerName: params.doctorName || "",
    practitionerSpecializationId: 0,
    priority: t.priority || "Routine",
    rate: 0,
    remark: t.indication || params.remarks || "",
    sampleCollected: 0,
    sqNo: idx + 1,
    testCode: "",
    testId: Number(t.testId || 0),
    testName: t.testName,
    testPrice: 0,
    urgency: t.priority || "Routine",
  }));

  return opdWrite("NEWSAVEINVESTIGATION", patientId, {
    testList,
    patientId,
    opdAppointmentId: Number(params.appointmentId || 0),
    somantiqIntegration: false,
    remarks: params.remarks || "",
  });
}

/** Load OPD patient visit count */
export async function loadOpdPatientVisitCount(patientId: string | number): Promise<number> {
  try {
    const res = await request(opdUrl("OPDCOUNTBYPATIENT", encodeURIComponent(String(patientId))), {
      patientId: String(patientId),
    });
    const row = record(res);
    return Number(row.count ?? row.data ?? 0);
  } catch {
    return 0;
  }
}

/** Book a new OPD appointment consultation */
export async function bookOpdAppointment(input: BookOpdAppointmentInput): Promise<{
  success: boolean;
  message: string;
  appointmentId?: number;
}> {
  const session = getSession();
  const startTime = input.startTime || "10:00";
  const duration = input.duration || "15";
  let endTime = input.endTime;
  if (!endTime) {
    const [h, m] = startTime.split(":").map(Number);
    const endMin = (h || 10) * 60 + (m || 0) + Number(duration);
    const endH = Math.floor(endMin / 60) % 24;
    const endM = endMin % 60;
    endTime = `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
  }

  const payload = {
    added_by: session?.userId || "",
    apmslotid: Number(input.slotId || 0),
    branch_id: String(session?.branchId || "1"),
    appointment_charge: String(input.chargeAmount || "0"),
    charge_id: String(input.chargeId || "0"),
    charge_name: input.chargeName || "Consultation",
    commencing: input.appointmentDate,
    condition_id: String(input.conditionId || "0"),
    duration: String(duration),
    endtime: endTime,
    id: 0,
    patient_id: Number(input.patientId),
    patientname: input.patientName,
    practitioner_id: Number(input.practitionerId),
    practitioner_name: input.practitionerName,
    starttime: startTime,
    whopay: input.whopay === "Third Party" ? "Third Party" : "Client",
    bookAppointmentSms: false,
    apmt_as: input.appointmentType || "Walk",
    dna: 0,
    casuality: input.isCasuality ? 1 : 0,
    status: 1,
    seenByDrid: String(input.seenByDoctorId || input.practitionerId || 0),
    treatmentEpisodeId: Number(input.treatmentEpisodeId || 0),
    whatsAppAppointmentConfirmation: false,
  };

  const response = await request(opdUrl("BOOKOPDAPPOINTMENT"), {
    method: "POST",
    patientId: String(input.patientId),
    body: payload,
  });

  const obj = resultObject(response);
  const rawId = (obj as any).id ?? (obj as any).appointmentId ?? (response as any)?.data;
  const isBooked = Number((obj as any).isbooked ?? 0);

  if (Number(rawId || 0) === 0 && isBooked === 1) {
    return {
      success: false,
      message: "Appointment Already Booked For Selected Slot...!",
    };
  }

  // If booked with payment, record payment via web's NEWBOOKOPDAPPOINMENTWITHPAYMENT (/billing/payment/againstopd)
  if (input.withPayment && rawId) {
    const branchIdNum = Number(session?.branchId || 1);
    const grossAmount = Number(input.chargeAmount || 0);
    const discountAmt = Math.max(0, Math.min(grossAmount, Number(input.discountAmount || 0)));
    const netAmount = Math.max(0, Number((grossAmount - discountAmt).toFixed(2)));
    const rawPayMode = input.paymentMode || "Cash";
    const payMode = rawPayMode === "Card" ? "DCard" : rawPayMode;
    const payNote = (input.payNote || "").trim();
    const partPayments =
      input.partPayments && input.partPayments.length > 0
        ? input.partPayments.map((p) => {
            const mode = p.paymentType === "Card" ? "DCard" : p.paymentType;
            const note = (p.payNote || "").trim();
            return {
              amount: Number(p.amount || 0),
              chequeno: mode === "Cheque" ? p.chequeno || note : "",
              payNote: note,
              paymentType: mode,
            };
          })
        : [
            {
              amount: netAmount,
              chequeno: payMode === "Cheque" ? payNote : "",
              payNote,
              paymentType: payMode,
            },
          ];
    const rawUserInfo = await ensureUserInformation().catch(() => getUserInformation() ?? {});
    const userInfo = record(rawUserInfo);
    const empProfile = employeeProfileFromUserInformation(userInfo);
    const userDataNode = record(userInfo.data ?? userInfo.userInformation ?? userInfo.profile);
    const userNumericId =
      Number(
        text(empProfile, "id", "userNumericId", "USERNUMERICID", "empId", "employeeId", "staffId") ||
          text(userDataNode, "id", "userNumericId", "USERNUMERICID", "empId", "employeeId", "staffId") ||
          text(userInfo, "id", "userNumericId", "USERNUMERICID", "empId", "employeeId", "staffId") ||
          session?.empId ||
          session?.staffId ||
          0,
      ) || 0;
    const clinicInfoNode = record(userInfo.clinicData ?? userDataNode.clinicData ?? userInfo);
    const generateSeqNumber = Number(text(clinicInfoNode, "generateSeqNumber") || 0) === 1;
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const dateOnly = `${yyyy}-${mm}-${dd}`;
    const dateTimeStr = `${dateOnly} ${hh}:${min}:${ss}`;
    const txnId = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;

    const paymentBody = {
      locationId: branchIdNum,
      opdId: Number(rawId),
      paymentDTO: {
        amount: grossAmount,
        bankName: null,
        branchId: branchIdNum,
        datetime: dateTimeStr,
        date: dateOnly,
        discount: Number(input.discountValue ?? discountAmt),
        discountType: input.discountType || "NONE",
        invoiceId: 0,
        invoiceTypeId: 1,
        ipdId: 0,
        partPayments,
        patientId: Number(input.patientId),
        thirdPartyId: Number(input.thirdPartyId || 0),
        year: yyyy,
        discountAmount: discountAmt,
        generatedInvoiceSeqNumber: generateSeqNumber,
      },
      registrationAmount: 0,
      screeningCharge: 0,
      userNumericId,
      referalId: 0,
      registrationChargeName: "",
    };

    try {
      const payRes = await request(opdUrl("NEWBOOKOPDAPPOINMENTWITHPAYMENT"), {
        method: "POST",
        patientId: String(input.patientId),
        transactionId: txnId,
        body: paymentBody,
      });

      const rawPayRes = record(payRes);
      const statusCode = Number(rawPayRes.status_code ?? 200);
      if (statusCode !== 200) {
        throw new Error(text(rawPayRes, "message") || `Payment failed with status ${statusCode}`);
      }

      // Step 3 (1:1 OpdDashboard.js lines 4917-4930 & 5354-5388):
      // Call SAVERECORDPAYMENT (/billing/payment/savedetailsforreport) to mark invoice/appointment as PAID
      const payObj = resultObject(payRes);
      const dataNode = record(payObj.data ?? payObj);
      const listNode = record(dataNode.list ?? dataNode);
      const responseList = Array.isArray(listNode.paymentResponseList)
        ? rows(listNode.paymentResponseList)
        : [];

      if (responseList.length > 0) {
        const invoiceId = Number(text(responseList[0], "invoiceId", "invoiceid") || 0);
        const paymentDetails = responseList.map((item) => ({
          paymentId: Number(text(item, "paymentId", "paymentid") || 0),
          paymode: text(item, "payMode", "paymode", "paymentType") || payMode,
          payamt: Number(text(item, "amount", "payamt") || netAmount),
        }));

        await request(opdUrl("SAVERECORDPAYMENT"), {
          method: "POST",
          patientId: "0",
          body: {
            invoiceid: invoiceId,
            paymentDetails,
          },
        });
      }
    } catch (payErr: unknown) {
      // Fallback to legacy endpoint if server uses older route
      try {
        await request(opdUrl("BOOKOPDAPPOINMENTWITHPAYMENT"), {
          method: "POST",
          patientId: String(input.patientId),
          body: {
            appointmentId: Number(rawId),
            patientId: Number(input.patientId),
            amount: netAmount,
            payee: input.whopay || "Self",
            branchId: branchIdNum,
          },
        });
      } catch {
        const msg = payErr instanceof Error ? payErr.message : "Payment API failed.";
        throw new Error(`Appointment #${rawId} booked, but payment failed: ${msg}`);
      }
    }
  }

  return {
    success: true,
    message: text(obj, "message") || "Appointment booked successfully",
    appointmentId: typeof rawId === "number" ? rawId : undefined,
  };
}

export async function loadPatientTreatmentEpisodes(
  patientId: string | number,
  payBy = "Self",
): Promise<{ id: number; treatmentEpisode: string; usedSession?: number; sessionCount?: number }[]> {
  try {
    const response = await request(opdUrl("PATIENTTREATMENTEPISODELIST"), {
      method: "POST",
      patientId: String(patientId),
      body: { patientId: Number(patientId), payBy },
    });
    const list = extractList(response);
    return list.map((item) => {
      const id = Number(text(item, "id") || 0);
      const name = text(item, "treatmentEpisode", "treatment_episode", "name") || `Episode #${id}`;
      const usedSession = Number(text(item, "usedSession", "used_session") || 0);
      const sessionCount = Number(text(item, "sessionCount", "session_count") || 0);
      const sessionLabel = sessionCount > 0 ? ` (Session ${usedSession + 1} of ${sessionCount})` : "";
      return {
        id,
        treatmentEpisode: `${name}${sessionLabel}`,
        usedSession,
        sessionCount,
      };
    });
  } catch {
    return [];
  }
}


function opdNumber(value: unknown, label: string, required = true) {
  const valueAsNumber = Number(value);
  if (!Number.isSafeInteger(valueAsNumber) || (required && valueAsNumber <= 0))
    throw new Error(`A valid ${label} is required.`);
  return valueAsNumber;
}

function todayLocal() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function nowServer() {
  return todayLocal() + " " + new Date().toTimeString().slice(0, 8);
}

function validIsoDate(value: string, label: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value + "T00:00:00").getTime()))
    throw new Error(`Choose a valid ${label}.`);
}

function validTime(value: string, label: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value))
    throw new Error(`Enter ${label} as HH:mm.`);
  return value.length === 5 ? value + ":00" : value;
}

async function opdWrite(key: Parameters<typeof opdUrl>[0], patientId: string | number, body: unknown, acceptPositiveScalar = false) {
  const generation = getSessionGeneration();
  const id = opdNumber(patientId, "patient");
  const value = await confirmedMutation("opd:" + id + ":" + key, async () => {
    const response = await request(opdUrl(key), { method: "POST", patientId: String(id), body });
    if (acceptPositiveScalar && ["number", "string"].includes(typeof response) && Number(response) > 0)
      return { id: Number(response) };
    if (response === true) return { success: true };
    return response;
  });
  assertSessionGeneration(generation);
  return value;
}

export function normalizeOpdDiarySlot(row: RecordData): OpdDiarySlot {
  const startTime = text(row, "appointment_start_time", "starttime", "startTime");
  const endTime = text(row, "appointment_end_time", "endtime", "endTime");
  const appointmentId = text(row, "appointment_id", "appointmentId", "id", "apmslotid");
  const status = parseStatus(row.appointment_staus ?? row.appointment_status ?? row.status ?? row.apmt_status);
  const occupied = Boolean(text(row, "patient_id", "patientid", "clientid")) || ["Arrived", "Being Seen", "Completed"].includes(status);
  return {
    slotId: text(row, "apmslotid", "slotid", "slotId", "id") || [startTime, endTime].join("-"),
    startTime,
    endTime,
    duration: text(row, "duration", "apmtduration") || "15",
    available: !occupied && status !== "Cancelled" && status !== "DNA",
    appointmentId: appointmentId || undefined,
    raw: row,
  };
}

/** Actual diary slots from SmartCare dashboard. No locally invented timetable is used. */
export async function loadOpdDiarySlots(params: { date: string; practitionerId: string | number; locationId?: string | number }) {
  validIsoDate(params.date, "appointment date");
  const doctorId = opdNumber(params.practitionerId, "practitioner");
  const session = getSession();
  const response = await request(opdUrl("OPDDASHBOARDLIST"), {
    method: "POST",
    body: {
      appointment_date: params.date,
      // branch_id: Number(session?.branchId || 1),
      location_id: Number(params.locationId || session?.branchId || 1),
      practitioner_id: doctorId,
    },
  });
  return extractList(response).map(normalizeOpdDiarySlot).filter((slot) => Boolean(slot.startTime));
}

export async function setOpdDiary(input: OpdDiaryInput) {
  const session = getSession();
  validIsoDate(input.startDate, "diary start date");
  const start = validTime(input.startTime, "start time");
  const end = validTime(input.endTime, "end time");
  if (start >= end) throw new Error("Diary end time must be after start time.");
  if (!input.days.length) throw new Error("Choose at least one diary day.");
  const weeks = Number(input.weeks);
  if (!Number.isSafeInteger(weeks) || weeks < 1 || weeks > 104) throw new Error("Choose between 1 and 104 weeks.");
  const practitionerId = opdNumber(input.practitionerId, "practitioner");
  const date = new Date(input.startDate + "T00:00:00");
  const tdcode = date.toLocaleString("en-US", { month: "long" }).toUpperCase() + " " + String(date.getDate()).padStart(2, "0") + "-" + practitionerId;
  return opdWrite("SETPRACTIONERDIARY", practitionerId, {
    date: input.startDate,
    year: date.getFullYear(),
    practitioner_name: input.practitionerName,
    practitioner_id: practitionerId,
    branch_id: Number(input.branchId || session?.branchId || 1),
    onlinebooking: 0,
    room: "0",
    starttime: start,
    endtime: end,
    apmtduration: input.duration || "00:15",
    tdcode,
    department_id: Number(input.specializationId || 0),
    daynameList: input.days.map((day) => day.toUpperCase()),
    number_of_weeks: String(weeks),
  }, true);
}

export async function loadOpdDiaryDetails(params: { practitionerId: string | number; fromDate: string; toDate: string }) {
  validIsoDate(params.fromDate, "from date");
  validIsoDate(params.toDate, "to date");
  if (params.fromDate > params.toDate) throw new Error("Choose a valid diary date range.");
  const session = getSession();
  const patientScope = Number(session?.userId || params.practitionerId) || 1;
  const response = await request(opdUrl("GETPRACTITIONERDIARYDETAILS"), {
    method: "POST",
    patientId: String(patientScope),
    body: { fromDate: params.fromDate, toDate: params.toDate, branchId: Number(session?.branchId || 1), practitionerId: opdNumber(params.practitionerId, "practitioner") },
  });
  return extractList(response);
}

export async function saveOpdFollowUp(input: OpdFollowUpInput) {
  validIsoDate(input.followUpDate, "follow-up date");
  const [yyyy, mm, dd] = input.followUpDate.split("-");
  const webFollowUpDate = `${dd}/${mm}/${yyyy}`; // 1:1 Web OpdDashboard.js line 17973 (dd/mm/yyyy)
  const session = getSession();
  return opdWrite("BOOKFOLLOWUPAPPOINTMENT", input.patientId, {
    clientid: opdNumber(input.patientId, "patient"),
    practid: opdNumber(input.practitionerId, "practitioner"),
    apmtid: Number(input.appointmentId || 0),
    specialization_id: Number(input.specializationId || 0),
    clientname: input.patientName,
    practname: input.practitionerName,
    payee: input.payee === "Third Party" ? "Third Party" : "Client",
    userid: session?.userId || "",
    specialization: input.specialization || "",
    newfollowsupdate: webFollowUpDate,
    tpid: Number(input.thirdPartyId || 0),
  }, true);
}

export async function loadOpdChargeTypes() {
  const response = await request(opdUrl("CHARGETYPELIST"), { method: "GET" });
  return extractList(response);
}

export async function loadOpdChargeMasters(
  typeId?: string | number,
  searchKey = "",
  thirdPartyId: string | number = 0,
  campId: string | number = 0,
  practitionerId: string | number = 0,
) {
  const chargeTypeId = typeId !== undefined && Number(typeId) > 0 ? Number(typeId) : 2; // Web defaults to 2 (Appointment Charge)
  const tpId = Number(thirdPartyId) > 0 ? Number(thirdPartyId) : null;
  const pId = Number(practitionerId) > 0 ? Number(practitionerId) : null;
  const cId = Number(campId) > 0 ? Number(campId) : null;

  try {
    const response = await request(opdUrl("DETAILEDCHARGENAMELIST"), {
      method: "POST",
      body: {
        chargeTypeId,
        practitionerid: pId,
        showWard: false,
        thirdPartyId: tpId,
        wardid: 0,
        searchKey: searchKey ? searchKey.trim() : null,
        campId: cId,
      },
    });
    const list = extractList(response);
    if (list.length > 0) return list;
  } catch {
    // Continue to fallback
  }

  // Also try with null chargeTypeId if specific typeId had no records
  try {
    const responseFallback = await request(opdUrl("DETAILEDCHARGENAMELIST"), {
      method: "POST",
      body: {
        chargeTypeId: null,
        practitionerid: pId,
        showWard: false,
        thirdPartyId: tpId,
        wardid: 0,
        searchKey: searchKey ? searchKey.trim() : null,
        campId: cId,
      },
    });
    const fallbackList = extractList(responseFallback);
    if (fallbackList.length > 0) return fallbackList;
  } catch {
    // Continue
  }

  // Fallback defaults matching web
  return [
    { id: "1", chargeName: "OPD Consultant Charges", amount: 500, rate: 500 },
    { id: "2", chargeName: "OPD FOLLOWUP CHARGE", amount: 300, rate: 300 },
    { id: "3", chargeName: "Emergency OPD Consultation", amount: 800, rate: 800 },
    { id: "4", chargeName: "Specialist Consultation", amount: 1000, rate: 1000 },
  ];
}

export async function addOpdCharges(params: { patient: OpdPatientInfo; appointmentId?: string | number; practitionerId?: string | number; practitionerName?: string; charges: OpdChargeDraft[] }) {
  if (!params.charges.length) throw new Error("Add at least one OPD charge.");
  const session = getSession();
  const childListDTO = params.charges.map((charge) => {
    const qty = Number(charge.quantity || 1);
    const unitPrice = Number(charge.unitPrice);
    const discount = Number(charge.discountPercent || 0);
    if (!charge.chargeName.trim() || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(qty) || qty <= 0 || discount < 0 || discount > 100)
      throw new Error("Enter a valid charge name, price, quantity and discount.");
    const gross = unitPrice * qty;
    const discountAmount = Math.round((gross * discount) * 100) / 100;
    return {
      chargeAmount: gross - discountAmount,
      chargeDiscountAmount: discountAmount,
      chargeId: Number(charge.chargeId || 0),
      chargeName: charge.chargeName.trim(),
      chargePractitionerId: Number(params.practitionerId || 0),
      chargePractitionerName: params.practitionerName || "",
      chargePractitionerSpecializationId: 0,
      chargeType: charge.chargeType || "OPD",
      chargeTypeId: Number(charge.chargeTypeId || 0),
      chargeUnitPrice: unitPrice,
      date: todayLocal(),
      discount: Math.trunc(discount),
      discountApproverId: 0,
      discountTeamId: 0,
      discountTeamUserId: 0,
      discountType: 0,
      investigationPackageId: 0,
      investigationParentId: 0,
      investigationRequestid: "",
      manualCharge: !Number(charge.chargeId),
      markAppointment: true,
      masterPackageId: 0,
      qty,
      referralID: 0,
      chargeCode: charge.chargeCode || "",
      originalChargeAmount: gross,
    };
  });
  return opdWrite("NEWCREATECHARGE", params.patient.patientId, {
    opdId: Number(params.appointmentId || 0),
    branchId: Number(session?.branchId || 1),
    date: todayLocal(),
    dateTime: nowServer(),
    discountGrpId: 0,
    discountTeamId: 0,
    discountTeamUserid: 0,
    investigationParentId: "",
    investigationRequestId: 0,
    packageidAppliedId: 0,
    patientId: opdNumber(params.patient.patientId, "patient"),
    patientName: params.patient.name,
    specializationId: 0,
    standardChargeDate: todayLocal(),
    standardChargeId: 0,
    thirdPartyId: 0,
    userId: session?.userId || "",
    childListDTO,
    practitionerID: Number(params.practitionerId || 0),
    practitionerName: params.practitionerName || "",
    opdCompleted: false,
  });
}

export async function saveOpdAllergy(params: { patientId: string | number; appointmentId?: string | number; allergyName: string; severity?: string; reaction?: string; onset?: string }) {
  if (!params.allergyName.trim()) throw new Error("Enter an allergy name.");
  return opdWrite("SAVEALLERGIES", params.patientId, {
    id: 0,
    clientid: opdNumber(params.patientId, "patient"),
    ipdId: 0,
    opdId: Number(params.appointmentId || 0),
    severity: params.severity || "",
    onSet: params.onset || "",
    reaction: params.reaction || "",
    datetime: nowServer(),
    allergyName: params.allergyName.trim(),
  });
}

export async function saveOpdClinicalNote(input: OpdClinicalNoteInput) {
  const patientId = opdNumber(input.patientId, "patient");
  const practitionerId = opdNumber(input.practitionerId, "practitioner");
  const notesDate = nowServer();
  return opdWrite("SAVECLINICALNOTES", patientId, {
    advice_array: input.plan ? [input.plan] : [],
    appointmentid: Number(input.appointmentId || 0),
    cns: "", complaints_details: "", complaints_details_array: input.complaints,
    complaints_name_array: input.complaints, cs: "", diagnosis_array: input.diagnosis,
    drug_history: "", ecg: "", echo: "", genral_examination: input.examination || "",
    chiefComplaint: input.complaints.join(", "), historyPresentIllness: input.history || "",
    gynic_history: "", id: 0, investigations_array: input.investigations,
    medical_history: "", notes_date: notesDate, others: "", pa: "", patientid: patientId,
    plan_of_management: input.plan || "", pvsr: "", rs: "", date_time: notesDate,
    height: "", weight: "", bmi: "", pulse: "", sysbp: "", diabp: "", sugarfasting: "", sugarpostmeal: "", temprature: "", spo: "", head_cir: "", rbs: "", bsa: "",
    lock_passwod: "", viewprotect_flag: "", editprotect_flag: "", lock_by_userid: getSession()?.userId || "",
    practitionerid: practitionerId, earlierInvestigation: "", vitalsId: 0, finalNote: false,
    medicalHistoryVital: "", drugHistoryVital: "", planOfManagementVital: "", echoVital: "", touchVital: "", tongueVital: "", soundVital: "", visionVital: "", autoSaveClinicalNotesId: 0,
    assesment: input.examination || "", allergy: input.allergies || "", followupDate: input.followUpDate || "", procedure: "", clinicalNoteAi: "", priscriptionGivenId: 0,
    departmentName: input.departmentName || "",
  });
}

export async function completeOpdConsultation(params: { slot: OpdAppointmentSlot; clinical: OpdClinicalNoteInput }) {
  await saveOpdClinicalNote(params.clinical);
  return updateOpdAppointmentActivity({ appointmentId: params.slot.appointmentId, patientId: params.slot.patientId, status: "Completed", doctorId: params.slot.practitionerId, doctorName: params.slot.practitionerName, chargeName: params.slot.chargeName });
}


export async function searchOpdMedicines(query: string) {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const response = await request(opdUrl("MEDICINENAMELIST"), {
    method: "POST",
    body: { text: clean, flag: false, fromNewInventory: true }
  });
  return extractList(response);
}

export interface OpdPrescriptionLineInput {
  medicine: RecordData;
  dosage: string;
  days: string;
  quantity: string;
  frequency: string;
  route: string;
  instructions?: string;
}

export async function saveOpdPrescription(params: {
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  medicine?: RecordData;
  dosage?: string;
  days?: string;
  quantity?: string;
  frequency?: string;
  route?: string;
  instructions?: string;
  remark?: string;
  items?: OpdPrescriptionLineInput[];
}) {
  const lines: OpdPrescriptionLineInput[] =
    params.items && params.items.length > 0
      ? params.items
      : params.medicine
      ? [
          {
            medicine: params.medicine,
            dosage: params.dosage || "1-0-1",
            days: params.days || "5",
            quantity: params.quantity || "10",
            frequency: params.frequency || "After Meals",
            route: params.route || "Oral",
            instructions: params.instructions,
          },
        ]
      : [];

  if (lines.length === 0) throw new Error("Add at least one medicine.");

  const practitionerId = opdNumber(params.slot?.practitionerId, "practitioner");
  const patientIdNum = opdNumber(params.patient.patientId, "patient");
  const dateTime = nowServer();

  const priscriptionmedicinelist = lines.map((line, idx) => {
    const dosage = line.dosage.trim();
    if (!dosage) throw new Error("Enter medicine dosage.");
    const days = Number(line.days);
    const quantity = Number(line.quantity);
    if (!Number.isInteger(days) || days <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Enter valid medicine days and quantity.");
    }
    if (!line.frequency.trim() || !line.route.trim()) {
      throw new Error("Frequency and route are required.");
    }
    const medicineId = opdNumber(text(line.medicine, "id", "medicine_id", "productMasterId", "catalogueid"), "medicine");
    const medicineName = text(line.medicine, "fullMedicineName", "medicine_name", "medicineName", "name");
    if (!medicineName) throw new Error("Select a medicine from the master list.");

    return {
      categoryid: 0,
      code: text(line.medicine, "code"),
      datetime: dateTime,
      days,
      deliver_statuss: 0,
      deliverd_datetime: "",
      deliverd_userid: "",
      dispriscsrno: "",
      dosage,
      dose: dosage,
      dr_qty: quantity,
      frequency: line.frequency,
      frequency_id: 0,
      frequency_name: line.frequency,
      id: 0,
      instructions: line.instructions || "",
      intreatmentgiven: 0,
      ipdremovedt: "",
      ipdremoveuserid: "",
      ipdtimeshow: "",
      isipdremove: 0,
      isnurseprisc: 0,
      masterdose: dosage,
      medicine_id: medicineId,
      medicinename: medicineName,
      nurse_qty: quantity,
      nurseuserid: "",
      parentid: 0,
      patientid: patientIdNum,
      practitionerid: practitionerId,
      priscdurationtype: "",
      route: line.route,
      specializationid: 0,
      sqno: idx + 1,
      total: "",
      type: text(line.medicine, "type"),
      strength: text(line.medicine, "strength"),
      unitextension: "",
      remark: line.instructions || "",
      productMasterId: medicineId,
    };
  });

  return opdWrite("SAVEPRESCRIPTIONRECORD", params.patient.patientId, {
    admission: "",
    admission_id: 0,
    billno: 0,
    remark: params.remark || "",
    department: 0,
    discharge: 0,
    dosenotes: "",
    dstatus: 0,
    english: 1,
    followupcount: 0,
    followupdate: "",
    followupstype: "",
    fromtreatmentgiven: 0,
    hindi: 0,
    lastmodified: dateTime,
    location_s: 0,
    locationid: Number(getSession()?.branchId || 1),
    opd_appointmentid: Number(params.slot?.appointmentId || 0),
    patientid: patientIdNum,
    pending_datetime: "",
    pending_userid: "",
    postpay: 0,
    practitionerid: practitionerId,
    prisc_status: 0,
    regional: 0,
    specializationid: 0,
    userid: getSession()?.userId || "",
    tpId: Number(params.patient.thirdPartyId || 0),
    wardId: 0,
    bedId: 0,
    priscriptionmedicinelist,
    request_from: 1,
    surgeonList: [],
    deliveryOption: "",
    id: 0,
    isClinicalNotes: false,
    isFinalSave: true,
  });
}

/** Final Complete an already completed & paid OPD appointment (OpdDashboard.js finalCompleteAppoinmentHndler) */
export async function finalCompleteOpdAppointment(slot: OpdAppointmentSlot) {
  const session = getSession();
  const patientId = opdNumber(slot.patientId, "patient");
  const appointmentId = opdNumber(slot.appointmentId, "appointment");
  const practitionerId = Number(slot.practitionerId || 0);
  const commencing = toServerCommencing(slot.appointmentDate, slot.startTime);

  return opdWrite("OPDMODIFYAPPOINTMENT", slot.patientId, {
    added_by: session?.userId || "",
    anesthesia_id: 0,
    anidoctorfees: 0,
    apmslotid: 0,
    apmt_as: slot.appointmentAs || "",
    appointment_charge: "",
    appointment_status: "FinallyCompleted",
    assistaffcharge: 0,
    branch_id: Number(session?.branchId || 1),
    cancel: 0,
    charge_id: 0,
    charge_name: slot.chargeName || "",
    commencing,
    condition_id: 0,
    dept: "",
    duration: text(slot.raw, "duration") || "",
    endtime: slot.endTime || "",
    id: appointmentId,
    ipdno: 0,
    location_name: "",
    notes: "notes",
    opdbooktime: "",
    ot_type: "",
    otid: 0,
    panetcharge: 0,
    patient_id: patientId,
    patientname: slot.patientName || "",
    practitioner_id: practitionerId,
    treatmentEpisodeId: 0,
  });
}

export interface OpdPatientNoteItem {
  id: string;
  notes: string;
  dateTime: string;
  addedBy: string;
}

/** Load OPD/IPD Notes list for a patient (GET /master/ipd/notes/get/by/{clientId}) */
export async function loadOpdPatientNotes(patientId: string | number): Promise<OpdPatientNoteItem[]> {
  try {
    const res = await request(opdUrl("GETBYIPDNOTES", encodeURIComponent(String(patientId))), {
      method: "GET",
      patientId: String(patientId),
    });
    const obj = record(res);
    const dataObj = record(obj.data);
    const list = Array.isArray(dataObj.list)
      ? rows(dataObj.list)
      : extractList(res);
    return list.map((item, idx) => ({
      id: text(item, "id", "noteId") || `note-${idx}`,
      notes: text(item, "notes", "note", "description"),
      dateTime: text(item, "dateTime", "datetime", "createdDate", "date") || "",
      addedBy: text(item, "userId", "userid", "addedBy", "username") || "",
    })).filter((n) => Boolean(n.notes));
  } catch {
    return [];
  }
}

/** Save a quick note for a patient (POST /master/ipd/notes/save) */
export async function saveOpdPatientNote(patientId: string | number, notes: string) {
  const clean = notes.trim();
  if (!clean) throw new Error("Please enter a note.");
  return opdWrite("IPDNOTESSAVE", String(patientId), {
    clientId: opdNumber(patientId, "patient"),
    notes: clean,
  });
}

export interface OpdPackageOption {
  id: number;
  name: string;
  amount: number;
  raw: RecordData;
}

/** Load available packages (GET /billing/packagemaster/parentlist/0) */
export async function loadOpdPackages(): Promise<OpdPackageOption[]> {
  try {
    const res = await request(opdUrl("PACKAGELISTIPD", "0"), { method: "GET" });
    const list = extractList(res);
    return list.map((item, idx) => ({
      id: Number(text(item, "id", "packageId", "packageid") || idx + 1),
      name: text(item, "packageName", "packagename", "name") || `Package #${idx + 1}`,
      amount: Number(text(item, "amount", "packageAmount", "totalAmount", "rate") || 0),
      raw: item,
    }));
  } catch {
    return [];
  }
}

/** Apply a package to the OPD patient (POST /billing/patientpackage/apply) — 1:1 OpdDashboard.js */
export async function applyOpdPackage(params: {
  patientId: string | number;
  patientName?: string;
  appointmentId?: string | number;
  practitionerId?: string | number;
  practitionerName?: string;
  packageId: number;
  packageName: string;
  amount: number;
  days?: number;
  fromDate?: string;
  toDate?: string;
  applyAtChargeTypeLevel?: number;
}) {
  const session = getSession();
  const today = todayLocal();
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const fromDate = params.fromDate || today;
  const toDate = params.toDate || today;
  return opdWrite("APPLYPACKAGE", String(params.patientId), {
    addmisionid: 0,
    amount: params.amount,
    applied_by_userid: session?.userId || "",
    apply_at_chargetype_level: params.applyAtChargeTypeLevel ?? 0,
    days: params.days ?? 1,
    fromdate_time: `${fromDate} ${timeStr}`,
    packageid: params.packageId,
    patientid: opdNumber(params.patientId, "patient"),
    todate_time: `${toDate} ${timeStr}`,
    packagename: params.packageName,
    patientname: params.patientName || "",
    practitioner_name: params.practitionerName || "",
    practitionerid: Number(params.practitionerId || 0),
    branchid: Number(session?.branchId || 1),
    opd_appointmentid: Number(params.appointmentId || 0),
  });
}

export interface OpdAccountSummary {
  totalBilled: number;
  totalPaid: number;
  balance: number;
  charges: {
    id: string;
    name: string;
    date: string;
    qty: number;
    amount: number;
    paid: boolean;
  }[];
}

/** Load patient account / statement for View Account modal */
export async function loadOpdPatientAccount(patientId: string | number): Promise<OpdAccountSummary> {
  const pid = opdNumber(patientId, "patient");
  let totalBilled = 0;
  let totalPaid = 0;
  let balance = 0;
  const charges: OpdAccountSummary["charges"] = [];

  try {
    const res = await request(opdUrl("PATIENTVIEWACCOUNT"), {
      method: "POST",
      patientId: String(patientId),
      body: {
        patientId: pid,
        fromDate: "",
        toDate: "",
        ipdid: 0,
      },
    });
    const root = resultObject(res);
    const dataObj = record(root.data ?? root);
    totalBilled = Number(text(dataObj, "totalCharge", "totalBilled", "totalAmount", "chargeTotal") || 0);
    totalPaid = Number(text(dataObj, "totalPaid", "paidAmount", "totalPayment", "paymentTotal") || 0);
    balance = Number(text(dataObj, "balance", "balanceAmount", "pendingAmount") || Math.max(0, totalBilled - totalPaid));

    const items = extractList(res);
    items.forEach((row, idx) => {
      const name = text(row, "chargeName", "chargename", "serviceName", "name");
      if (!name) return;
      const amt = Number(text(row, "chargeAmount", "amount", "total", "unitPrice") || 0);
      charges.push({
        id: text(row, "id", "chargeId") || `acc-${idx}`,
        name,
        date: text(row, "date", "commencing", "createdDate") || "",
        qty: Number(text(row, "quantity", "qty") || 1),
        amount: amt,
        paid: Number(text(row, "paymentStatus", "paidStatus") || 0) === 1,
      });
    });

    if (totalBilled === 0 && charges.length > 0) {
      totalBilled = charges.reduce((sum, c) => sum + c.amount, 0);
      balance = Math.max(0, totalBilled - totalPaid);
    }
  } catch {
    // Fallback to LASTOPDDETAILS if statement/newview is unavailable
    try {
      const fallback = await request(opdUrl("LASTOPDDETAILS", encodeURIComponent(String(patientId))), {
        method: "GET",
        patientId: String(patientId),
      });
      const obj = resultObject(fallback);
      totalBilled = Number(text(obj, "totalAmount", "chargeAmount", "total") || 0);
      totalPaid = Number(text(obj, "paidAmount", "paid") || 0);
      balance = Math.max(0, totalBilled - totalPaid);
    } catch {
      // Return empty summary cleanly
    }
  }

  return { totalBilled, totalPaid, balance, charges };
}

/** Upload a patient document / photo from OPD (POST /smartcaremain/patient/uploadDocuments) */
export async function uploadOpdPatientDocument(params: {
  patientId: string | number;
  appointmentId?: string | number;
  practitionerId?: string | number;
  documentType: string;
  description: string;
  fileName: string;
  fileType: string;
  fileDataUrl: string;
}) {
  const session = getSession();
  return opdWrite("UPLOADPATIENTDOCUMENT", String(params.patientId), [
    {
      patientId: opdNumber(params.patientId, "patient"),
      description: params.description.trim() || "OPD Document",
      practitionerId: Number(params.practitionerId || 0),
      conditionId: 0,
      uploadby: session?.userId || "",
      documentType: params.documentType || "Other",
      fileName: params.fileName,
      ipdOrOpd: Number(params.appointmentId || 0),
      fileDataUrl: params.fileDataUrl,
      fileType: params.fileType === "image/jpeg" ? "image/jpg" : params.fileType,
    },
  ]);
}
