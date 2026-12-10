import {
  request,
  getSessionGeneration,
  assertSessionGeneration,
  resultObject,
} from "../core/client";
import { refreshUserInformation } from "../core/user-information";
import { confirmedMutation } from "../core/mutations";
import { record, rows, text, type RecordData } from "../core/contracts";
import { ipdUrl } from "../config/ipd-api";
import {
  validObservationDate,
  validObservationTime,
  observationContext,
} from "../features/clinical/model";
import {
  numericId,
  ipdSession,
  ipdObject,
  ipdWrite,
  loadBedList,
  loadWardList,
  optionRow,
  checkScope,
} from "./ipd";
import {
  dischargeFields,
  dischargeAliases,
  dischargeNestedKeys,
} from "../features/ipd/discharge-fields";
export const enabled = (value: unknown) =>
  value === true || value === 1 || value === "1" || value === "true";
export async function loadIpdSettings() {
  const [user, clinicResponse] = await Promise.all([
    refreshUserInformation(),
    request(ipdUrl("CLINICDETAILS", encodeURIComponent(ipdSession().clinicId))),
  ]);
  const profile = resultObject(user);
  // The web app stores this object as MAINACCESS. Depending on the user-info
  // response version it may arrive directly, under data/profile, or under
  // userInformation. Read all supported envelopes before deciding that the
  // account has no permissions.
  const candidates = [
    profile,
    record(profile.profile),
    record(profile.userInformation),
    record(profile.user_information),
    record(profile.data),
  ];
  const access = candidates
    .map((row) => record(row.accessinfo ?? row.ACCESSAUTHDATA ?? row.MAINACCESS ?? row.mainAccess))
    .find((row) => Object.keys(row).length) || {};
  const configuration = candidates
    .map((row) => record(row.configurationMap ?? row.configuration ?? row.CONFIGURATION))
    .find((row) => Object.keys(row).length) || {},
    clinic = resultObject(clinicResponse);
  if (!Object.keys(access).length)
    throw new Error(
      "IPD account permissions were not returned. Refresh or contact your administrator.",
    );
  return { access, configuration, clinic };
}
export function requireIpdPermission(access: RecordData, key: string) {
  if (!enabled(access[key]))
    throw new Error(
      "Your account does not have permission for this IPD action (" +
        key +
        ").",
    );
}
export const admissionClinicalFields = [
  ["addmissionfor", "Reason for admission"],
  ["alergies", "History of allergies"],
  ["chief_complaints", "Chief complaints"],
  ["presentillness", "Present illness"],
  ["surgicalnotes", "Surgical history"],
  ["treatment_history", "Treatment history"],
  ["early_investigation", "Earlier investigations"],
  ["pasthistory", "Past history"],
  ["family_history", "Family history"],
  ["personal_history", "Personal history"],
  ["local_examination", "Examination"],
  ["birth_history", "Birth history"],
  ["diet_history", "Diet history"],
  ["immunization_history", "Immunization history"],
  ["development_history", "Development history"],
  ["packagename", "Admission package notes"],
] as const;
export async function searchAdmissionPatients(search: string, page = 0) {
  const term = search.trim();
  if (!term) return [];
  if (!Number.isSafeInteger(page) || page < 0)
    throw new Error("Choose a valid patient page.");
  return rows(
    await request(ipdUrl("MAINPATIENTLIST"), {
      method: "POST",
      body: {
        searchText: term,
        limit: page * 25 + ",25",
        from_patient_panle: 0,
        branchid: numericId(ipdSession().branchId, "branch"),
        lastmodified: "",
      },
    }),
  );
}
export async function loadPractitioners() {
  return rows(
    resultObject(
      await request(ipdUrl("PRACTITIONERLIST"), {
        method: "POST",
        body: { branchid: ipdSession().branchId, specializationid: 0 },
      }),
    ).practitionerList,
  );
}
export async function loadFormMaster() {
  const settings = await loadIpdSettings();
  const suffix = enabled(settings.access.sclyteindividual_Template)
    ? "/" + encodeURIComponent(ipdSession().userId)
    : "";
  let result = await ipdObject("MASTERDATA", suffix);
  for (let i = 0; i < 4 && result.data; i++) result = record(result.data);
  return { master: result, settings };
}
export async function admitPatient(
  patient: RecordData,
  v: Record<string, string>,
  ward: RecordData,
  practitioner: RecordData,
  thirdParty?: RecordData,
) {
  const s = ipdSession(),
    generation = getSessionGeneration(),
    patientid = text(patient, "patientid", "patientId", "clientid", "clientId");
  numericId(patientid, "patient");
  const settings = await loadIpdSettings();
  validObservationDate(v.date);
  validObservationTime(v.time);
  if (
    enabled(settings.access.Disable_backdate_admission) &&
    v.date < (await import("../core/contracts")).localDate()
  )
    throw new Error("Your account cannot backdate admissions.");
  if (!v.contact?.trim()) throw new Error("Patient contact is required.");
  const check = await request(
    ipdUrl("IPDPATIENTADMITCHECK", encodeURIComponent(patientid)),
    { patientId: patientid },
  );
  if (check !== 0 && check !== "0")
    throw new Error(
      "This patient is already admitted, or admission availability was not confirmed.",
    );
  const beds = await loadBedList(v.wardId),
    bed = optionRow(beds, v.bedId, "available bed");
  if (Number(bed.active) === 1 || Number(bed.isUnderMaintainance) === 1)
    throw new Error("This bed is no longer available.");
  const clinician = numericId(practitioner.id, "primary consultant"),
    tpId =
      v.payee === "Third Party" ? numericId(thirdParty?.id, "third party") : 0;
  if (enabled(settings.access.rate_category_mandatory) && !v.rateCategory)
    throw new Error("A rate category is mandatory for this hospital.");
  if (v.rateCategory)
    optionRow(await loadWardList(), v.rateCategory, "rate category");
  const dateTime = v.date + " " + v.time + ":00",
    clinical = Object.fromEntries(
      admissionClinicalFields.map(([key]) => [key, v[key] || ""]),
    );
  const body = {
    ...clinical,
    admission_datetime: dateTime,
    datetime: dateTime,
    date: v.date,
    action: 0,
    clinic_abbrivation_suffix: text(
      settings.clinic,
      "clinic_abbrivation_suffix",
    ),
    clinic_branch_abbrivation_suffix: text(
      settings.clinic,
      "clinic_branch_abbrivation_suffix",
    ),
    bedid: numericId(v.bedId, "bed"),
    bedname: text(bed, "bedname", "name"),
    wardid: numericId(v.wardId, "ward"),
    wardname: text(ward, "wardname", "name"),
    addmitedbyuserid: s.userId,
    branch_id: s.branchId,
    mlccase: v.mlc === "1" ? "1" : "0",
    patientid,
    patientname: text(patient, "patientname", "patient_name", "name"),
    ipdpatientnamedate:
      "IPD" +
      text(patient, "patient_firstname", "firstName") +
      text(patient, "patient_surname", "lastName") +
      v.time,
    whopay: v.payee === "Third Party" ? "Third Party" : "Client",
    thirdparty_id: tpId,
    thirdparty_company_name: text(thirdParty || {}, "name", "thirdpartyname"),
    practitionerid: clinician,
    practitionername: text(practitioner, "practitionername", "name"),
    specialization_id: practitioner.specializationid || 0,
    specialization: text(practitioner, "specialization_name"),
    secondary_consultant: "",
    mlcno: v.mlcNo || "",
    mlc_ref_doctor_id: 0,
    refferd_by_doctorid: 0,
    refferd_by_doctorname: "",
    ipd_registration: "None",
    ipd_registration_charge: 0,
    conditionid: "0",
    diagnosis_ids: [],
    relative_name: v.relativeName || "",
    relative_contact: v.relativeContact || "",
    relative_relation: v.relativeRelation || "",
    treatment_given_priscription: [],
    sms_on_newadm: v.sms === "true",
    dummy: 0,
    newadmisssion: 1,
    otPlanId: 0,
    seenDrId: 0,
    patientFrom: 0,
    patientContact: v.contact,
    appliedNewStandardCharges: enabled(settings.access.sclyte_standard_charge),
    admittedByStatus: "",
    rateCategory: v.rateCategory
      ? numericId(v.rateCategory, "rate category")
      : 0,
    claimid: v.claimId || 0,
    requestingNewBilling: enabled(settings.access.requestingNewBilling),
    mlc_remark: v.mlcRemark || "",
    ipdAdmissionWhatsaapSms: enabled(
      settings.configuration.whtsapp_admission_notification,
    ),
  };
  assertSessionGeneration(generation);
  const result = await confirmedMutation("admit:" + patientid, async () => {
    const r = await request(ipdUrl("SAVEADMISSIONFORM"), {
      method: "POST",
      patientId: patientid,
      body,
    });
    if (
      (typeof r === "number" || typeof r === "string") &&
      Number.isSafeInteger(Number(r)) &&
      Number(r) > 0
    )
      return { id: Number(r) };
    return r;
  });
  assertSessionGeneration(generation);
  return result;
}
export async function cancelAdmission(patient: RecordData, remark: string) {
  const workflowGeneration = getSessionGeneration();

  if (!remark.trim())
    throw new Error("Enter an admission cancellation reason.");
  const settings = await loadIpdSettings();
  requireIpdPermission(settings.access, "cancel_admsn");
  const ctx = observationContext(patient);
  const invoice = await request(
    ipdUrl("CHECKINVOICECREATED", ctx.admissionId),
    { patientId: ctx.patientId },
  );
  if (invoice !== 0 && invoice !== "0")
    throw new Error(
      "An invoice exists, or invoice absence was not confirmed. Admission cannot be cancelled.",
    );
  assertSessionGeneration(workflowGeneration);
  return ipdWrite("CANCELADDMISSION", patient, {
    userid: ipdSession().userId,
    admissionid: ctx.admissionId,
    remark: remark.trim(),
  });
}
export function dischargeSummaryPayload(
  patient: RecordData,
  base: RecordData,
  v: Record<string, string>,
  master: RecordData,
  diagnoses: RecordData[],
) {
  checkScope(base, patient);
  const ctx = observationContext(patient),
    s = ipdSession();
  validObservationDate(v.date);
  validObservationTime(v.time);
  const statuses = rows(master.discharge_status_list),
    outcomes = rows(master.discharge_outcome_list);
  const status = statuses.find(
      (r) => text(r, "discharge_status_id", "id") === v.dischargeStatus,
    ),
    outcome = outcomes.find(
      (r) => text(r, "discharge_outcome_id", "id") === v.dischargeOutcome,
    );
  if (!status || !outcome)
    throw new Error("Choose a configured discharge status and outcome.");
  const statusName = text(status, "dischargeStatusName", "name"),
    death = /death|expired/i.test(statusName);
  const existing = Array.isArray(base.final_diagnosis_list)
    ? base.final_diagnosis_list
    : [];
  if (!death && !existing.length && !diagnoses.length)
    throw new Error("Select a final diagnosis before saving discharge.");
  if (
    /lama|dama|against medical/i.test(statusName) &&
    !v.reasonlamadama?.trim() &&
    !text(base, "reasonlamadama")
  )
    throw new Error("Enter the LAMA / DAMA reason.");
  if (death && !v.deathnote?.trim() && !text(base, "deathnote"))
    throw new Error("Enter the cause-of-death note.");
  const allowed = new Set(dischargeFields.map((f) => f.key)),
    changes: RecordData = {};
  for (const [key, value] of Object.entries(v)) {
    if (!allowed.has(key)) continue;
    const typed = key.endsWith("_check")
      ? value === "1" || value === "true"
      : value;
    changes[key] = typed;
    for (const alias of dischargeAliases[key] || []) changes[alias] = typed;
  }
  const dateTime = v.date + " " + v.time + ":00",
    nested = record(base.discharge_card_fields);
  return {
    ...base,
    ...changes,
    addmission_id: ctx.admissionId,
    clientid: ctx.patientId,
    patientid: ctx.patientId,
    patientname: text(patient, "patient_name", "patientname"),
    clientname: text(patient, "patient_name", "patientname"),
    userId: s.userId,
    branch_id: s.branchId,
    bedid: patient.bedid,
    wardid: patient.wardid,
    dischargeid: numericId(
      text(base, "discharge_id", "dischargeid", "dischargeId") ||
        text(patient, "dischargeId", "dischargeid"),
      "discharge episode",
    ),
    dischargeDate: dateTime,
    dischargeStatus: numericId(v.dischargeStatus, "discharge status"),
    dischargeStatusName: statusName,
    dischargeOutcomes: numericId(v.dischargeOutcome, "discharge outcome"),
    date: v.date,
    datetime: dateTime,
    time: dateTime,
    dis_form_time: v.time + ":00",
    chkDischarge: true,
    checkStandardChargeExist: true,
    diagnosis_ids: diagnoses.map((d) => ({
      diagnosis_id: numericId(d.id, "diagnosis"),
    })),
    discharge_card_fields: {
      ...nested,
      ...Object.fromEntries(
        Object.entries(changes).filter(([key]) =>
          dischargeNestedKeys.includes(key),
        ),
      ),
      addmission_id: ctx.admissionId,
      patientid: ctx.patientId,
    },
  };
}
export async function saveDischargeSummary(
  patient: RecordData,
  base: RecordData,
  v: Record<string, string>,
  master: RecordData,
  diagnoses: RecordData[],
) {
  const workflowGeneration = getSessionGeneration();

  const settings = await loadIpdSettings();
  requireIpdPermission(settings.access, "enable_disform_fill");
  const fresh = await (await import("./ipd")).loadDischarge(patient);
  if (
    text(base, "lastmodified", "lastModified") &&
    text(fresh, "lastmodified", "lastModified") !==
      text(base, "lastmodified", "lastModified")
  )
    throw new Error(
      "The discharge form changed on the server. Refresh before saving.",
    );
  assertSessionGeneration(workflowGeneration);
  return ipdWrite(
    "SAVEDISCHARGEFORM",
    patient,
    dischargeSummaryPayload(patient, fresh, v, master, diagnoses),
  );
}
export async function applyCurrentWardStandardCharges(patient: RecordData) {
  const generation = getSessionGeneration(),
    ctx = observationContext(patient),
    settings = await loadIpdSettings();
  if (!enabled(settings.access.sclyte_standard_charge))
    throw new Error("Standard ward charges are not enabled for this hospital.");
  const current = await (
    await import("./ipd")
  ).loadAdmissionContext(ctx.patientId, ctx.admissionId);
  assertSessionGeneration(generation);
  return ipdWrite("SHIFTIPDBEDCHARGES", patient, {
    wardid: numericId(current.wardid, "current ward"),
    thirdparty_id: Number(text(current, "tpid")) || 0,
    practitionerid: Number(text(current, "practitionerid")) || 0,
    practitionername: text(current, "practitioner_name"),
    patientname: text(current, "patient_name"),
    patientid: ctx.patientId,
    admission_id: ctx.admissionId,
    branch_id: ipdSession().branchId,
    whopay: Number(current.tpid) ? "Third Party" : "Client",
    appliedNewStandardCharges: true,
  });
}
