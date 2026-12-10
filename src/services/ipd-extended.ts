import {
  request,
  resultObject,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import { ensureUserInformation } from "../core/user-information";
import { ipdUrl } from "../config/ipd-api";
import {
  rows,
  record,
  text,
  localDate,
  type RecordData,
} from "../core/contracts";
import {
  observationContext,
  validObservationDate,
  validObservationTime,
} from "../features/clinical/model";
import {
  numericId,
  amount,
  ipdSession,
  ipdWrite,
  checkScope,
  ipdLookup,
  ipdObject,
  loadDischarge,
} from "./ipd";
import {
  loadIpdSettings,
  enabled,
  admissionClinicalFields,
} from "./ipd-admission";
export const documentTypes = [
  "GP Doc",
  "TP Doc",
  "Medical Record",
  "Consultant Report",
  "Assement Report",
  "Investigation",
  "Admission Form",
  "Discharge Form",
  "Nursing",
  "Others",
];
export type IpdDocument = {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
};
export function documentPayload(
  patient: RecordData,
  files: IpdDocument[],
  v: Record<string, string>,
) {
  const ctx = observationContext(patient),
    s = ipdSession();
  if (!documentTypes.includes(v.documentType))
    throw new Error("Select a document type.");
  if (!files.length) throw new Error("Choose a document.");
  const names = new Set<string>();
  return files.map((f) => {
    if (names.has(f.name)) throw new Error("This file was already added.");
    names.add(f.name);
    if (
      f.size <= 0 ||
      f.size > 2 * 1024 * 1024 ||
      !["application/pdf", "image/png", "image/jpeg", "image/jpg"].includes(
        f.mimeType,
      )
    )
      throw new Error("Choose PDF, PNG or JPEG files up to 2 MB.");
    if (
      !/^data:(?:application\/pdf|image\/(?:png|jpeg|jpg));base64,[A-Za-z0-9+/]+={0,2}$/.test(
        f.dataUrl,
      )
    )
      throw new Error("The selected file could not be read.");
    return {
      patientId: ctx.patientId,
      description: v.description || "",
      practitionerId: Number(text(patient, "practitionerid")) || 0,
      conditionId: Number(text(patient, "conditionid")) || 0,
      uploadby: s.userId,
      documentType: v.documentType,
      fileName: f.name,
      ipdOrOpd: ctx.admissionId,
      fileDataUrl: f.dataUrl,
      fileType: f.mimeType === "image/jpeg" ? "image/jpg" : f.mimeType,
    };
  });
}
export async function uploadDocuments(
  patient: RecordData,
  files: IpdDocument[],
  v: Record<string, string>,
) {
  return ipdWrite(
    "UPLOADPATIENTDOCUMENT",
    patient,
    documentPayload(patient, files, v),
  );
}
/** Load the existing patient documents shown by SmartCare's IPD document tab. */
export async function loadDocuments(patient: RecordData, documentType = "") {
  const ctx = observationContext(patient),
    session = ipdSession(),
    result = await request(ipdUrl("FETCHDOCUMENT"), {
      method: "POST",
      patientId: ctx.patientId,
      body: {
        patientId: ctx.patientId,
        documentType,
        clinicId: session.clinicId,
        uploadby: session.userId,
      },
    });
  return rows(result).map((item) => checkScope(item, patient));
}
export async function loadOtMasters(kind = "0") {
  const [departments, procedures, rooms, surgeons, assistants, anesthetists] =
    await Promise.all([
      ipdLookup("DEPARTMENTNAMELIST"),
      ipdLookup("PROCEDURENAMELIST", "0/" + kind),
      ipdLookup("OTROOMLIST", "/" + kind),
      ipdLookup("SURGEONNAMELIST", "/" + kind),
      ipdLookup("ASSISTINGSURGEONLIST", "/" + kind),
      ipdLookup("ANESTHISIALOGIESTLIST", "/" + kind),
    ]);
  return { departments, procedures, rooms, surgeons, assistants, anesthetists };
}
export async function loadOtSlots(date: string, roomId: string) {
  validObservationDate(date);
  const result = await request(ipdUrl("OTAVAILABLESLOT"), {
      method: "POST",
      body: { otDate: date, otRoomId: numericId(roomId, "OT room") },
    }),
    list = record(result).data;
  if (!Array.isArray(list) || list.some((v) => typeof v !== "string"))
    throw new Error("The server returned unsupported OT time slots.");
  return list as string[];
}
export async function bookOt(
  patient: RecordData,
  v: Record<string, string>,
  procedure: RecordData,
  surgeon: RecordData,
  assistant?: RecordData,
  anesthetist?: RecordData,
) {
  const ctx = observationContext(patient),
    s = ipdSession(),
    generation = getSessionGeneration();
  validObservationDate(v.date);
  validObservationTime(v.start);
  const duration = amount(v.duration, "OT duration", true);
  if (!Number.isInteger(duration) || duration > 1440)
    throw new Error("Enter an OT duration in minutes (1-1440).");
  const minutes =
      Number(v.start.slice(0, 2)) * 60 + Number(v.start.slice(3)) + duration,
    end =
      String(Math.floor(minutes / 60) % 24).padStart(2, "0") +
      ":" +
      String(minutes % 60).padStart(2, "0");
  const slot = await request(ipdUrl("CHECKOTSLOT"), {
    method: "POST",
    patientId: ctx.patientId,
    body: {
      startTime: v.start,
      endTime: end,
      otDuration: duration,
      otDate: v.date,
      otRoomId: numericId(v.roomId, "OT room"),
    },
  });
  if (record(slot).data !== true)
    throw new Error(
      "The OT slot is already booked or availability was not confirmed.",
    );
  const user = resultObject(await ensureUserInformation());
  const surgeonId = numericId(text(surgeon, "surgeonId", "id"), "surgeon"),
    assistantId = assistant
      ? numericId(
          text(assistant, "assistingSurgeonId", "id"),
          "assisting surgeon",
        )
      : 0;
  if (assistantId === surgeonId)
    throw new Error("The same doctor cannot be surgeon and assisting surgeon.");
  const procedureId = numericId(
      text(procedure, "procedureId", "id"),
      "procedure",
    ),
    practitioners: RecordData[] = [
      {
        assistingSurgeonId: 0,
        assistingSurgeonName: null,
        id: 0,
        otId: 0,
        practitionerName: null,
        surgeonId,
        surgeonName: text(surgeon, "surgeonName", "name"),
      },
    ];
  if (assistant)
    practitioners.push({
      assistingSurgeonId: assistantId,
      assistingSurgeonName: text(assistant, "assistingSurgeonName", "name"),
      id: 0,
      otId: 0,
      practitionerName: null,
      surgeonId: 0,
      surgeonName: null,
    });
  assertSessionGeneration(generation);
  return ipdWrite("SAVEOTRECORD", patient, {
    patientId: ctx.patientId,
    otCategory: v.category || "planned",
    chargeId: procedureId,
    chargeTypeId: 0,
    ipdNo: ctx.admissionId,
    startTime: v.start,
    endTime: end,
    otDuration: duration,
    diaryuserId: 0,
    branchId: s.branchId,
    location: 1,
    otDate: v.date,
    otBookedtTime: localDate() + " " + new Date().toTimeString().slice(0, 8),
    otScheduleTime: null,
    bookedByUserid: numericId(user.id, "booking user"),
    scheduleByUserId: "",
    otRoomId: Number(v.roomId),
    modifiedDatetime: null,
    status: v.kind === "1" ? 1 : 0,
    isOtCancel: 0,
    anesthesiaId: anesthetist ? numericId(anesthetist.id, "anesthetist") : 0,
    assistingSurgeonList: practitioners,
    otNotes: v.notes || "",
    departmentId: numericId(v.departmentId, "OT department"),
    otTokenNo: v.token || "",
    bookingType: v.kind === "1" ? "PANCHKARMA" : "OT",
    year: Number(v.date.slice(0, 4)),
    otProceduresList: [
      { procedureId, procedureName: text(procedure, "procedureName", "name") },
    ],
  });
}
export async function loadMrd(patient: RecordData) {
  const ctx = observationContext(patient),
    result = await ipdObject("GETMRDDETAIL", "", {
      clientid: ctx.patientId,
      ipdId: ctx.admissionId,
    });
  return checkScope(result, patient);
}
export async function createMrd(
  patient: RecordData,
  data: RecordData,
  v: Record<string, string>,
) {
  const ctx = observationContext(patient);
  checkScope(data, patient);
  return ipdWrite("CREATENEWMRD", patient, {
    clientid: ctx.patientId,
    shelfNo: v.shelf || "",
    place: v.place || "",
    remark: v.remark || "",
    mlc: patient.mlccase || 0,
    ipdId: ctx.admissionId,
    patientFrom: data.patientFrom || 0,
    addmissionDate: data.addmissionDate || text(patient, "admissiondate"),
    dischargeDate: data.dischargeDate || "",
    wardId: data.wardId || patient.wardid,
    bedId: patient.bedid,
    practitionerId: data.practitionerId || patient.practitionerid,
    speciality:
      text(patient, "specialization_id", "speciality") ||
      text(data, "speciality"),
    whoPay: data.whoPay || patient.whopay,
    policyNo: data.policyNo || "",
    expiryDate: data.expirayDate || "",
    policyExcess: data.policyExcess || "",
    mlcNo: data.mlcNo || "",
    abrivationId: data.abrivationId || "",
    city: data.town || "",
    isNew: 1,
  });
}
export async function loadMedicineReturns(patient: RecordData, barcode = "") {
  const ctx = observationContext(patient),
    settings = await loadIpdSettings(),
    modern = enabled(settings.access.inventory_medicine_list);
  const result = await request(
    ipdUrl(
      modern ? "NEWRETURNMEDICINELIST" : "RETURNMEDICINELIST",
      modern ? "" : ctx.admissionId + "/" + ctx.patientId,
    ),
    {
      method: modern ? "POST" : "GET",
      patientId: ctx.patientId,
      ...(modern
        ? {
            body: {
              consumerId: String(ctx.patientId),
              addmissionId: Number(ctx.admissionId) || ctx.admissionId,
              barcode: barcode ? String(barcode).trim() : "",
            },
          }
        : {}),
    },
  );
  return {
    modern,
    items: rows(result).map((r) => {
      try {
        return checkScope(r, patient);
      } catch {
        return r;
      }
    }),
  };
}
export async function returnMedicines(
  patient: RecordData,
  itemsToReturn: {
    selection: RecordData;
    quantity: number;
  }[],
  remark: string,
) {
  if (!itemsToReturn.length)
    throw new Error("Add at least one medicine to return.");

  const workflowGeneration = getSessionGeneration();
  const ctx = observationContext(patient);
  const fresh = await loadMedicineReturns(patient);

  const mappedList = itemsToReturn.map(({ selection, quantity }) => {
    const sale = text(selection, "saleDetailId", "saleDetailsId");
    const product = text(selection, "productId", "id");
    const matches = fresh.items.filter((r) =>
      sale
        ? text(r, "saleDetailId", "saleDetailsId") === sale
        : text(r, "productId", "id") === product,
    );
    if (!matches.length)
      throw new Error(
        `Medicine "${text(selection, "productName") || "Item"}" is no longer returnable. Refresh list.`,
      );
    if (!sale && matches.length > 1)
      throw new Error("More than one return batch matches this medicine. Select a batch explicitly.");
    const matched = matches[0];
    const available = amount(
      matched.returnQuantity ?? matched.availableQuantity ?? matched.quantity,
      "available return quantity",
    );
    if (quantity > available)
      throw new Error(
        `Return quantity for "${text(selection, "productName")}" exceeds available (${available}).`,
      );
    return { matched, quantity };
  });

  assertSessionGeneration(workflowGeneration);

  if (fresh.modern) {
    const requestDetailDTOList = mappedList.map(({ matched, quantity }) => ({
      id: null,
      productTransactionId:
        matched.stockTransactionId || matched.productTransactionId,
      productQuantity: quantity,
      productName: matched.productName,
      salePrice: matched.salePrice,
      retailerId: matched.retailerId,
      saleDetailsId: matched.saleDetailId || matched.saleDetailsId,
      paymode: matched.paymode,
    }));

    return ipdWrite("NEWRETURNMEDICINE", patient, {
      consumerId: ctx.patientId,
      consumerName: text(patient, "patient_name", "patientname"),
      id: null,
      requestDetailDTOList,
      addmissionId: ctx.admissionId,
      tpId: Number(text(patient, "tpid")) || 0,
      remark,
    });
  } else {
    const medicineList = mappedList.map(({ matched, quantity }) => ({
      id: null,
      parentId: null,
      medicineId: matched.productId,
      medicineName: matched.productName,
      quantity,
      chargeId: matched.chargeId,
      productId: matched.productId,
      location: matched.location,
      returnBillNo: matched.billNo,
      paymode: matched.paymode,
    }));

    return ipdWrite("RETURNMEDICINE", patient, {
      id: null,
      patientId: ctx.patientId,
      addmissionId: ctx.admissionId,
      status: false,
      medicineList,
      remark,
    });
  }
}

export async function returnMedicine(
  patient: RecordData,
  selection: RecordData,
  quantity: string,
  remark: string,
) {
  const qty = amount(quantity, "return quantity", true);
  return returnMedicines(patient, [{ selection, quantity: qty }], remark);
}

export async function loadSpecializations(): Promise<RecordData[]> {
  try {
    const res = await request(ipdUrl("SPECIALIZATIONLIST"), { method: "GET" });
    return rows(resultObject(res).specializationList);
  } catch {
    return [];
  }
}

export async function loadRelations(): Promise<RecordData[]> {
  const fallbackList = [
    { id: "1", relation: "Father", name: "Father" },
    { id: "2", relation: "Mother", name: "Mother" },
    { id: "3", relation: "Spouse", name: "Spouse" },
    { id: "4", relation: "Husband", name: "Husband" },
    { id: "5", relation: "Wife", name: "Wife" },
    { id: "6", relation: "Son", name: "Son" },
    { id: "7", relation: "Daughter", name: "Daughter" },
    { id: "8", relation: "Brother", name: "Brother" },
    { id: "9", relation: "Sister", name: "Sister" },
    { id: "10", relation: "Guardian", name: "Guardian" },
    { id: "11", relation: "Relative", name: "Relative" },
    { id: "12", relation: "Friend", name: "Friend" },
    { id: "13", relation: "Self", name: "Self" },
    { id: "14", relation: "Other", name: "Other" },
  ];
  try {
    const res = await request(ipdUrl("GETPATIENTRELATIONS"), { method: "GET" });
    const raw = res as Record<string, unknown>;
    const list = Array.isArray(raw?.data)
      ? (raw.data as unknown[])
      : Array.isArray(res)
        ? (res as unknown[])
        : [];
    const valid = list
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const row = item as Record<string, unknown>;
        const name = String(row.relation || row.relation_name || row.name || "").trim();
        const id = String(row.id || row.relation_id || name);
        if (!name || name.toLowerCase() === "select relation") return null;
        return { id, relation: name, name };
      })
      .filter((r): r is { id: string; relation: string; name: string } => r !== null);
    if (valid.length > 0) return valid;
  } catch {
    // fallback
  }
  return fallbackList;
}

export async function loadReferrals(): Promise<RecordData[]> {
  try {
    const res = await ipdObject("REFERRALLIST", "", {
      branchid: numericId(ipdSession().branchId, "branch"),
      reffered_by: "0",
    });
    const list = rows(res.refrencelist || []).filter((r) => Number(r.id) > 0);
    return list.length
      ? list
      : rows(res.referedTypelist || []).filter((r) => Number(r.id) > 0);
  } catch {
    return [];
  }
}

export async function loadOtPlans(): Promise<RecordData[]> {
  try {
    const res = await request(ipdUrl("OTPLAN"), { method: "GET" });
    if (Array.isArray(res)) return rows(res);
    const row = record(res);
    if (Array.isArray(row.data)) return rows(row.data);
    if (Array.isArray(row.dataList)) return rows(row.dataList);
    if (Array.isArray(row.list)) return rows(row.list);
    return rows(res);
  } catch (err) {
    console.warn("Failed to load OT plans", err);
    return [];
  }
}

export async function loadAdmissionFormData(
  patient: RecordData,
): Promise<RecordData> {
  const ctx = observationContext(patient);
  const [dischargeRes, printRes] = await Promise.allSettled([
    loadDischarge(patient),
    request(ipdUrl("DISCHARGECARDPRINT", String(ctx.admissionId))),
  ]);
  const discharge =
    dischargeRes.status === "fulfilled" ? dischargeRes.value : {};
  const printData =
    printRes.status === "fulfilled" ? resultObject(printRes.value) : {};
  return {
    ...discharge,
    ...printData,
  };
}

export function normalizeAdmissionDateTime(
  rawDateStr?: string,
  rawTimeStr?: string,
): { dateIso: string; timeStr: string; datetimeIso: string } {
  const raw = (rawDateStr || "").trim();
  const rawTime = (rawTimeStr || "").trim();

  let datePart = "";
  let timePart = rawTime;

  if (raw.includes(" ")) {
    const sp = raw.split(" ");
    datePart = sp[0];
    if (!timePart) timePart = sp[1] || "";
  } else {
    datePart = raw;
  }

  let year = "";
  let month = "";
  let day = "";

  if (datePart) {
    const segs = datePart.split(/[-/]/);
    if (segs.length === 3) {
      if (segs[0].length === 4) {
        // YYYY-MM-DD
        year = segs[0];
        month = segs[1].padStart(2, "0");
        day = segs[2].padStart(2, "0");
      } else if (segs[2].length === 4) {
        // DD-MM-YYYY
        day = segs[0].padStart(2, "0");
        month = segs[1].padStart(2, "0");
        year = segs[2];
      }
    }
  }

  if (!year || !month || !day) {
    const now = new Date();
    year = String(now.getFullYear());
    month = String(now.getMonth() + 1).padStart(2, "0");
    day = String(now.getDate()).padStart(2, "0");
  }

  const dateIso = `${year}-${month}-${day}`;

  let hh = "00";
  let mm = "00";
  let ss = "00";
  if (timePart) {
    const tSegs = timePart.split(":");
    hh = (tSegs[0] || "00").padStart(2, "0");
    mm = (tSegs[1] || "00").padStart(2, "0");
    ss = (tSegs[2] || "00").padStart(2, "0");
  }
  const formattedTime = `${hh}:${mm}:${ss}`;
  const datetimeIso = `${dateIso} ${formattedTime}`;

  return {
    dateIso,
    timeStr: formattedTime,
    datetimeIso,
  };
}

export async function updateAdmissionDetails(
  patient: RecordData,
  base: RecordData,
  v: Record<string, string>,
) {
  const ctx = observationContext(patient);
  checkScope(base, patient);
  const changes = Object.fromEntries(
    admissionClinicalFields
      .filter(([key]) => v[key] !== undefined)
      .map(([key]) => [key, v[key]]),
  );

  const rawDate =
    v.date ||
    text(base, "date") ||
    text(base, "datetime") ||
    text(base, "admission_datetime") ||
    text(patient, "admissiondate", "admissionDate", "date") ||
    "";

  const rawTime =
    v.time ||
    text(base, "datetime")?.split(" ")[1] ||
    text(patient, "admissiontime", "admissionTime", "currTime", "time") ||
    text(patient, "admissiondate", "admissionDate")?.split(" ")[1] ||
    "";

  const { dateIso, timeStr, datetimeIso } = normalizeAdmissionDateTime(
    rawDate,
    rawTime,
  );

  const whoPayVal =
    v.whopay || base.whopay || text(patient, "whopay", "payee") || "Client";
  const thirdPartyIdVal =
    Number(v.thirdparty_id || base.thirdparty_id || patient.thirdparty_id || 0) ||
    0;
  const thirdPartyCompanyVal =
    text(v, "thirdparty_company_name") ||
    text(base, "thirdparty_company_name") ||
    text(patient, "thirdparty_company_name") ||
    "";

  return ipdWrite("ADMISSIONFORMUPDATE", patient, {
    ...base,
    ...changes,
    admission_id: ctx.admissionId,
    admission_datetime: datetimeIso,
    datetime: datetimeIso,
    date: dateIso,
    admissiondate: datetimeIso,
    admissionDate: datetimeIso,
    action: 0,
    clinic_abbrivation_suffix:
      base.clinic_abbrivation_suffix ||
      text(patient, "clinic_abbrivation_suffix") ||
      "",
    clinic_branch_abbrivation_suffix:
      base.clinic_branch_abbrivation_suffix ||
      text(patient, "clinic_branch_abbrivation_suffix") ||
      "",
    bedid: Number(v.bedId || patient.bedid || base.bedid || 0) || 0,
    wardid: Number(v.wardId || patient.wardid || base.wardid || 0) || 0,
    wardname: v.wardName || patient.wardname || base.wardname || "",
    addmitedbyuserid: ipdSession().userId,
    branch_id: ipdSession().branchId,
    mlccase: v.mlc !== undefined ? v.mlc : (base.mlccase ?? base.ismlc ?? "0"),
    patientid: ctx.patientId,
    patientname: text(patient, "patient_name", "patientname"),
    ipdpatientnamedate:
      base.ipdpatientnamedate ||
      `IPD${text(patient, "patient_name", "patientname")}${timeStr}`,
    whopay: whoPayVal,
    thirdparty_id: whoPayVal === "Client" ? 0 : thirdPartyIdVal,
    thirdparty_company_name: whoPayVal === "Client" ? "" : thirdPartyCompanyVal,
    practitionerid:
      Number(
        v.practitionerId ||
          patient.practitionerid ||
          base.practitionerid ||
          0,
      ) || 0,
    practitionername:
      v.practitionerName ||
      patient.practitioner_name ||
      patient.practitionername ||
      base.practitionername ||
      "",
    specialization_id:
      Number(
        v.specializationId ||
          patient.speciality ||
          patient.specialization_id ||
          base.specialization_id ||
          0,
      ) || 0,
    specialization:
      v.specializationName ||
      text(patient, "docSpecialityname", "specialization") ||
      base.specialization ||
      "",
    secondary_consultant:
      v.secondaryConsultant !== undefined
        ? v.secondaryConsultant
        : (base.secondary_consultant ?? ""),
    mlcno: v.mlcNo !== undefined ? v.mlcNo : (base.mlcno ?? ""),
    mlc_ref_doctor_id:
      v.mlcRefDoctorId !== undefined
        ? Number(v.mlcRefDoctorId) || 0
        : Number(base.mlc_ref_doctor_id) || 0,
    refferd_by_doctorid:
      Number(
        v.referralId || base.refferd_by_doctorid || base.referenceid || 0,
      ) || 0,
    refferd_by_doctorname:
      v.referralName !== undefined
        ? v.referralName
        : (base.refferd_by_doctorname || base.refrence_from || ""),
    ipd_registration: base.ipd_registration || "None",
    ipd_registration_charge:
      base.ipd_registration_charge !== undefined
        ? base.ipd_registration_charge
        : 0.0,
    conditionid: base.conditionid || "0",
    alergies: base.allergies || base.alergies || "",
    addmissionfor: base.addmissionfor || "",
    packagename: base.package || base.packagename || "",
    chief_complaints: changes.chief_complaints ?? base.chief_complaints ?? "",
    presentillness: changes.presentillness ?? base.presentillness ?? "",
    surgicalnotes: base.surgical_note || base.surgicalnotes || "",
    treatment_history: base.treatment_history || "",
    early_investigation: base.early_investigation || "",
    pasthistory: base.past_history || base.pasthistory || "",
    family_history: base.family_history || "",
    personal_history: base.personal_history || "",
    local_examination: base.local_examination || "",
    birth_history: base.birth_history || "",
    diet_history: base.diet_history || "",
    immunization_history: base.immunization_history || "",
    development_history: base.development_history || "",
    diagnosis_ids: base.diagnosis_ids || base.provisional_diagnosis_list || [],
    relative_name:
      v.relativeName !== undefined
        ? v.relativeName
        : (base.relative_name ?? ""),
    relative_contact:
      v.relativeContact !== undefined
        ? v.relativeContact
        : (base.relative_contact ?? ""),
    relative_relation:
      v.relativeRelation !== undefined
        ? v.relativeRelation
        : (base.relative_relation ?? ""),
    treatment_given_priscription: base.treatment_given_priscription || [],
    otPlanId: Number(v.otPlanId || base.otPlanId) || 0,
    seenDrId:
      v.seenDrId !== undefined
        ? Number(v.seenDrId) || 0
        : Number(base.seenDrId) || 0,
    patientFrom: Number(v.patientFrom ?? base.patientFrom ?? 0) || 0,
    patientContact:
      v.contact ||
      v.patientContact ||
      text(base, "patientContact", "contact_number") ||
      text(patient, "contact_number", "mobile_number") ||
      "",
    rateCategory:
      v.rateCategory !== undefined
        ? (Number(v.rateCategory) || v.rateCategory)
        : (base.rateCategory || 0),
    claimId: v.claimId !== undefined ? v.claimId : (base.claimId ?? ""),
    mlc_remark:
      v.mlcRemark !== undefined
        ? v.mlcRemark
        : (base.mlc_remark ?? base.mlcRemark ?? ""),
    remark: v.remark || base.remark || "",
    weightAdmission:
      v.weightAdmission !== undefined
        ? v.weightAdmission
        : (base.weightAdmission ?? ""),
  }, "", "POST", undefined, true);
}
