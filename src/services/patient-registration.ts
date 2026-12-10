import {
  request,
  resultObject,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import { confirmedMutation } from "../core/mutations";
import { ipdUrl } from "../config/ipd-api";
import { rows, text, localDate, type RecordData } from "../core/contracts";
import { validObservationDate } from "../features/clinical/model";
import {
  ipdSession,
  ipdObject,
  ipdLookup,
  numericId,
  optionRow,
  loadThirdPartyMasters,
} from "./ipd";
import { loadIpdSettings, enabled } from "./ipd-admission";
export type RegistrationMasters = {
  settings: Awaited<ReturnType<typeof loadIpdSettings>>;
  countries: RecordData[];
  states: RecordData[];
  cities: RecordData[];
  locations: RecordData[];
  initials: RecordData[];
  references: RecordData[];
  thirdPartyTypes: RecordData[];
  thirdParties: RecordData[];
};
export async function loadRegistrationMasters(): Promise<RegistrationMasters> {
  const [settings, places, initials, locations, refs, tp] = await Promise.all([
    loadIpdSettings(),
    ipdObject("COUNTRYSTATECITYLIST"),
    ipdObject("INITIALLIST"),
    ipdLookup("DEPARTMENTLOCATION"),
    ipdObject("REFERRALLIST", "", {
      branchid: numericId(ipdSession().branchId, "branch"),
      reffered_by: "0",
    }),
    loadThirdPartyMasters(),
  ]);
  if (
    !Array.isArray(places.countryList) ||
    !Array.isArray(places.stateList) ||
    !Array.isArray(places.cityList)
  )
    throw new Error(
      "Country, state and city masters were not returned. Refresh before registering.",
    );
  const referenceRows = rows(refs.refrencelist || []).filter(
    (r) => Number(r.id) > 0,
  );
  return {
    settings,
    countries: rows(places.countryList),
    states: rows(places.stateList),
    cities: rows(places.cityList),
    locations,
    initials: rows(initials.initial_list || []),
    references: referenceRows.length
      ? referenceRows
      : rows(refs.referedTypelist || []).filter((r) => Number(r.id) > 0),
    thirdPartyTypes: tp.types,
    thirdParties: tp.parties,
  };
}
export function registrationBirthDate(
  v: Record<string, string>,
  today = localDate(),
) {
  let dob = v.dob;
  if (v.ageMode === "age") {
    if (!/^\d+$/.test(v.ageYears || "") || Number(v.ageYears) > 150)
      throw new Error(
        "Enter age in completed years (0-150), or use date of birth.",
      );
    const [y, m, d] = today.split("-").map(Number),
      year = y - Number(v.ageYears),
      day = Math.min(d, new Date(year, m, 0).getDate());
    dob =
      year +
      "-" +
      String(m).padStart(2, "0") +
      "-" +
      String(day).padStart(2, "0");
  }
  validObservationDate(dob);
  if (dob > today || Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) > 150)
    throw new Error("Choose a valid date of birth, up to today.");
  return dob;
}
export async function findPatientsByMobile(mobile: string) {
  if (!/^\d{7,14}$/.test(mobile))
    throw new Error("Enter a valid mobile number.");
  const result = resultObject(
    await request(ipdUrl("CHECKPATIENTBYMOBILE", encodeURIComponent(mobile))),
  );
  if (!Array.isArray(result.patient_list))
    throw new Error(
      "Existing-patient check was not confirmed. Please retry before registering.",
    );
  const list = rows(result.patient_list),
    count = Number(result.count ?? list.length);
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    (count === 0 && list.length > 0) ||
    (count > 0 && !list.length)
  )
    throw new Error(
      "Existing-patient check returned an incomplete result. Please retry.",
    );
  return list;
}
const nameKey = (v: string) =>
  v
    .toUpperCase()
    .replace(/^(?:MR|MRS|MS|DR|MISS)\.?\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
export function matchesRegistration(
  row: RecordData,
  v: Record<string, string>,
) {
  const expected = nameKey(
    [v.firstName, v.middleName, v.lastName].filter(Boolean).join(" "),
  );
  const first = text(row, "firstname", "firstName", "patient_firstname"),
    last = text(row, "lastname", "lastName", "patient_surname");
  const full = nameKey(
    first && last
      ? [first, text(row, "middlename", "middleName"), last]
          .filter(Boolean)
          .join(" ")
      : text(row, "patientname", "patient_name", "patientName", "fullname"),
  );
  if (!full || full !== expected) return false;
  const raw = text(
      row,
      "new_date_of_birth",
      "date_of_birth",
      "dateofbirth",
      "dob",
    ).split(/[T ]/)[0],
    parts = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(raw),
    dob = parts ? parts[3] + "-" + parts[2] + "-" + parts[1] : raw;
  return !dob || dob === registrationBirthDate(v);
}
export function registrationPayload(
  v: Record<string, string>,
  m: RegistrationMasters,
  primaryPatientId = 0,
) {
  const s = ipdSession(),
    access = m.settings.access,
    config = m.settings.configuration;
  const firstName = v.firstName?.trim(),
    lastName = v.lastName?.trim();
  if (!firstName || !lastName)
    throw new Error("Enter the patient's first and last name.");
  const dob = registrationBirthDate(v);
  if (!["Male", "Female", "Other"].includes(v.gender))
    throw new Error("Choose gender.");
  const mobile = v.mobile?.trim();
  if (
    v.country === "India"
      ? !/^[6-9]\d{9}$/.test(mobile || "")
      : !/^\d{7,14}$/.test(mobile || "")
  )
    throw new Error("Enter a valid mobile number for the selected country.");
  if (!v.address?.trim()) throw new Error("Enter the patient's address.");
  const country = m.countries.filter((r) => text(r, "name") === v.country);
  const state = optionRow(m.states, v.stateId, "state");
  if (country.length !== 1)
    throw new Error("Choose a country from the master.");
  const city = v.cityId ? optionRow(m.cities, v.cityId, "city") : undefined;
  if (!enabled(access.sclyte_city_notmandatory) && !city)
    throw new Error("Choose a city.");
  if (city && text(city, "stateid", "stateId") !== text(state, "id"))
    throw new Error("Choose a city belonging to the selected state.");
  const stateCountry = text(state, "countryid", "countryId");
  if (stateCountry && stateCountry !== text(country[0], "id"))
    throw new Error("Choose a state belonging to the selected country.");
  if (enabled(access.sclyte_mandatory_pincode) && !v.postcode?.trim())
    throw new Error("Enter the postal code required by this hospital.");
  if (v.postcode && v.country === "India" && !/^\d{6}$/.test(v.postcode))
    throw new Error("Enter a six-digit postal code.");
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))
    throw new Error("Enter a valid email address.");
  if (v.aadhaar && !/^\d{12}$/.test(v.aadhaar))
    throw new Error("Enter a 12-digit Aadhaar number.");
  if (enabled(access.req_document_upload) && !v.aadhaar)
    throw new Error(
      "This hospital requires identity details. Enter an Aadhaar number before registering.",
    );
  if (enabled(access.mandatoryRefrence) && !v.referralId)
    throw new Error("Choose the required referral.");
  const referral = v.referralId
    ? optionRow(m.references, v.referralId, "referral")
    : undefined;
  const location = optionRow(
    m.locations,
    v.locationId,
    "registration location",
  );
  const abbreviation =
    text(location, "abrivation", "abbreviation") ||
    text(
      m.settings.clinic,
      "clinicabrivation",
      "clinicAbrivation",
      "clinic_abbrivation",
      "clinic_abbrivation_suffix",
    );
  if (!abbreviation)
    throw new Error(
      "Clinic abbreviation is missing. Refresh the hospital configuration.",
    );
  const title = v.title || "";
  if (
    title &&
    !m.initials.some((r) => text(r, "name", "initial", "title") === title)
  )
    throw new Error("Choose a title from the master.");
  if (!["Client", "Third Party"].includes(v.payee))
    throw new Error("Choose who will pay.");
  const thirdParty =
    v.payee === "Third Party"
      ? optionRow(m.thirdParties, v.thirdPartyId, "third party")
      : undefined;
  const thirdType = thirdParty
    ? optionRow(m.thirdPartyTypes, v.thirdPartyTypeId, "third-party type")
    : undefined;
  if (
    thirdParty &&
    text(thirdParty, "third_party_type_id") !== text(thirdType!, "id")
  )
    throw new Error(
      "Choose a company belonging to the selected third-party type.",
    );
  if (enabled(access.sclyte_createmanual_uhid) && !v.uhidMonth?.trim())
    throw new Error("Enter the UHID month required by this hospital.");
  if (v.hospitalBorn === "1" && v.ageMode === "age")
    throw new Error(
      "Hospital-born patients require their actual date of birth.",
    );
  const patientType = v.patientType || "nonCovidPatient";
  if (
    ![
      "nonCovidPatient",
      "covidPatient",
      "charityPatient",
      "BPL(Weaker)",
      "BPL(Indigent)",
      "Donor",
    ].includes(patientType)
  )
    throw new Error("Choose a supported patient type.");
  const optionalStrings = [
    "claimId",
    "policyNo",
    "policyHolder",
    "policyExpiryDate",
    "policyExcess",
    "policyEmpName",
    "policyRelation",
    "mlcNo",
    "mlcRemark",
  ];
  for (const key of optionalStrings)
    if ((v[key] || "").length > 500)
      throw new Error("One of the registration details is too long.");
  if (v.policyExpiryDate) validObservationDate(v.policyExpiryDate);
  const defaults = Object.fromEntries(
    [
      "knownas",
      "homennumber",
      "emailcc",
      "prefcontactmode",
      "abrivation_id",
      "registration_date",
      "last_updated_date",
      "third_party_membership_number",
      "eisNumber",
      "third_party_ccn_no",
      "third_party_neis_card_no",
      "umidNumber",
      "referalNumber",
      "referalDate",
      "entitlementWard",
      "seclArea",
      "refferedDespensaryName",
      "csebDepartment",
      "memberId",
      "employeeNumber",
      "vendorCode",
      "insuredName",
      "treatmentBookNumber",
      "employeeCode",
      "insuranceNumber",
      "referredArea",
      "vhId",
      "source_of_intro_name",
      "other_refered_date",
      "other_nhs_number",
      "other_patient_type",
      "other_employer_name",
      "tarrifApplicable",
      "accreditation",
      "patient_notes",
      "account_notes",
      "clinical_notes",
      "abha_number",
      "aadharFile",
      "panNo",
      "panFile",
      "voterIdNo",
      "voterIdFile",
      "DrivingLicenseNo",
      "DrivingLicenseFile",
      "passportNo",
      "passportFile",
      "patientImage",
    ].map((k) => [k, ""]),
  );
  return {
    ...defaults,
    primaryPatientId,
    branch_id: numericId(location.id, "registration location"),
    userid: s.userId,
    clinic_abrivation: abbreviation,
    clinic_branch_abrivation: abbreviation,
    title,
    firstname: firstName.toUpperCase(),
    lastname: lastName.toUpperCase(),
    middlename: (v.middleName || "").trim().toUpperCase(),
    fullname: [title === "." ? "" : title, firstName, v.middleName, lastName]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase(),
    fathername: (v.fatherName || "").toUpperCase(),
    mothername: (v.motherName || "").toUpperCase(),
    relation: v.relation || "",
    relationName: v.relationName || "",
    mobile_number: mobile,
    mailid: v.email || "",
    date_of_birth: dob,
    new_date_of_birth: dob,
    gender: v.gender,
    address: v.address.trim().toUpperCase(),
    city: city ? text(city, "city", "name") : "",
    state: text(state, "name"),
    country: v.country,
    postcode: v.postcode || "",
    birthplace: (v.birthPlace || "").toUpperCase(),
    birthtime: v.birthTime || "00:00:00",
    maritalstatus: v.maritalStatus || "",
    refrence_doctor_ids: referral ? numericId(referral.id, "referral") : 0,
    refrence_of_hospital: "0",
    patient_type: patientType,
    worknumber: v.workMobile || "",
    whopay: v.payee,
    third_party_type_id: thirdType
      ? numericId(thirdType.id, "third-party type")
      : 0,
    third_party_name_id: thirdParty
      ? numericId(thirdParty.id, "third party")
      : 0,
    isprivatetp: v.privateTp === "1" ? 1 : 0,
    third_party_claim_id: v.claimId || "",
    third_party_policy_number: v.policyNo || "",
    third_party_policy_expiry_date: v.policyExpiryDate || "",
    third_party_policy_excess: v.policyExcess || "",
    third_party_policy_holder: (v.policyHolder || "").toUpperCase(),
    third_party_employee_name: (v.policyEmpName || "").toUpperCase(),
    third_party_user_relation: v.policyRelation || "",
    sourceofintro: 0,
    occupation_id: 0,
    other_treatment_type_id: "0",
    charge_discount_grp_id: 0,
    invoice_discount_grp_id: 0,
    is_hospital_born: v.hospitalBorn === "1" ? 1 : 0,
    adhar_number: v.aadhaar || "",
    panNo: v.panNo || "",
    voterIdNo: v.voterIdNo || "",
    DrivingLicenseNo: v.drivingLicenseNo || "",
    passportNo: v.passportNo || "",
    abha_number: v.abhaNumber || "",
    campid: Number(v.campId) || 0,
    ispatient_sms: enabled(access.sms_reg_patient),
    shownewuhid: enabled(access.shownewuhid),
    reference_type:
      v.referenceType || text(referral || {}, "reffered_type") || "0",
    other_referencetype: "",
    emergencycontactnumber: v.relativeContact || "",
    emergencycontactname: (v.relativeName || "").toUpperCase(),
    month: v.uhidMonth || "",
    newUhidForTulaHospital: enabled(access.sclyte_createmanual_uhid),
    practitionerId: Number(v.practitionerId) || 0,
    specialityId: Number(v.specialityId) || 0,
    dateTime: null,
    isMlc: v.mlc === "1" ? 1 : 0,
    mlcNumber: v.mlcNo || "",
    employeeRelationType: v.employeeRelationType || "0",
    employeeType: v.employeeType || "0",
    mlcRemark: v.mlcRemark || "",
    mlcRefDoctor: v.mlcRefDoctorId || "0",
    patientImage: v.patientImage || "",
    aadharFile: v.aadharFile || "",
    panFile: v.panFile || "",
    voterIdFile: v.voterIdFile || "",
    DrivingLicenseFile: v.drivingLicenseFile || "",
    passportFile: v.passportFile || "",
    enablePatientRegistrationWhatsapp: enabled(
      config.whatsapp_registration_new_patient,
    ),
  };
}
export type RegistrationResult = {
  patient: RecordData | null;
  confirmed: boolean;
};
export async function registerPatient(
  v: Record<string, string>,
): Promise<RegistrationResult> {
  v = { ...v, mobile: (v.mobile || "").trim() };
  const generation = getSessionGeneration(),
    m = await loadRegistrationMasters();
  registrationPayload(v, m);
  const existing = await findPatientsByMobile(v.mobile);
  if (existing.some((row) => matchesRegistration(row, v)))
    throw new Error(
      "A matching patient is already registered with this mobile number. Select the existing patient instead.",
    );
  if (existing.length && v.sharedMobile !== "1")
    throw new Error(
      "This mobile number is already registered. Select an existing patient or confirm this is a different family member.",
    );
  const main = existing.filter((row) => text(row, "mainStatus") === "Main");
  if (main.length > 1)
    throw new Error(
      "More than one primary patient was returned. Select the existing patient or contact registration.",
    );
  const payload = registrationPayload(
    v,
    m,
    main.length
      ? numericId(
          text(main[0], "patientid", "patientId", "id"),
          "primary patient",
        )
      : 0,
  );
  assertSessionGeneration(generation);
  let registeredId = "";
  await confirmedMutation("register-patient:" + v.mobile, async () => {
    const response = await request(ipdUrl("SAVEPATIENTDETAILS"), {
      method: "POST",
      body: payload,
    });
    const data = resultObject(response),
      candidate =
        typeof response === "number" || typeof response === "string"
          ? response
          : text(data, "patientid", "patientId", "clientid", "id");
    if (Number.isSafeInteger(Number(candidate)) && Number(candidate) > 0) {
      registeredId = String(candidate);
      return { id: Number(candidate) };
    }
    return response;
  });
  assertSessionGeneration(generation);
  if (registeredId)
    return {
      confirmed: true,
      patient: {
        ...payload,
        patientid: registeredId,
        patientname: payload.fullname,
        patient_name: payload.fullname,
        contact_number: payload.mobile_number,
      },
    };
  // Acknowledgement without identity must never be treated as an admission ID.
  try {
    const matches = (await findPatientsByMobile(v.mobile)).filter((row) =>
      matchesRegistration(row, v),
    );
    assertSessionGeneration(generation);
    if (
      matches.length === 1 &&
      text(matches[0], "patientid", "patientId", "id")
    )
      return {
        confirmed: true,
        patient: {
          ...matches[0],
          patientid: text(matches[0], "patientid", "patientId", "id"),
        },
      };
  } catch {
    assertSessionGeneration(generation);
  }
  return { confirmed: true, patient: null };
}
