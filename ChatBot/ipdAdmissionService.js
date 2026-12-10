import apiHeaders from "../../Services/ApiHeaders";
import {
  WARDLIST,
  BEDINFOWARDWISE,
  IPDPATIENTADIENTCHECK,
  IPDPATIENTADMITCHECK,
  SAVEADMISSIONFORM,
} from "../../Services/APIENDPOINTS";
import { getActiveLocationId } from "./opdBookingService";

/**
 * IPD Admission Service for SmartCare ChatBot
 * 100% Dynamic - Aligned with IpdAdmissionForm.js and backend schema.
 */

// 1. Check if patient is already admitted in IPD / Casualty / Daycare
export const checkPatientAdmitStatus = async (patientId) => {
  try {
    const headers = apiHeaders(patientId);
    const response = await fetch(IPDPATIENTADMITCHECK + patientId, {
      method: "GET",
      headers,
    });
    if (!response.ok) return { isAdmitted: false };
    const result = await response.json();
    // In SmartCare, 0 means not admitted; any non-zero value/id means already admitted
    const isAdmitted = result !== 0 && result !== "0" && Boolean(result);
    return {
      isAdmitted,
      admissionRecordId: isAdmitted ? result : null,
    };
  } catch (err) {
    console.error("checkPatientAdmitStatus error:", err);
    return { isAdmitted: false };
  }
};

// 2. Fetch available wards for the active clinic branch
export const fetchWards = async (branchIdOverride = null) => {
  try {
    const branchId = branchIdOverride || getActiveLocationId();
    const headers = apiHeaders(0);
    const response = await fetch(WARDLIST + branchId, {
      method: "GET",
      headers,
    });

    if (!response.ok) return [];
    const result = await response.json();
    const list = result?.wardlist || [];

    return list.map((w) => ({
      id: Number(w.id),
      name: w.wardname || "Ward",
      raw: w,
    }));
  } catch (err) {
    console.error("fetchWards error:", err);
    return [];
  }
};

// 3. Fetch available beds in a specific ward
export const fetchAvailableBeds = async (wardId) => {
  try {
    const headers = apiHeaders(0);
    const response = await fetch(BEDINFOWARDWISE + wardId, {
      method: "GET",
      headers,
    });

    if (!response.ok) return [];
    const result = await response.json();
    const list = result?.bedlist || [];

    return list.map((b) => ({
      id: Number(b.bedid != null ? b.bedid : b.id),
      name: b.bedname || `Bed ${b.bedid || b.id}`,
      raw: b,
    }));
  } catch (err) {
    console.error("fetchAvailableBeds error:", err);
    return [];
  }
};

// 4. Build comprehensive IPD Admission Payload matching IpdAdmissionForm.js
export const buildIpdAdmissionPayload = ({
  patient,
  doctor,
  ward,
  bed,
  admissionDate,
  admissionTime,
  relativeName = "",
  relativeContact = "",
  relativeRelation = "",
}) => {
  const clinicData = JSON.parse(localStorage.getItem("ClinicData") || "{}");
  const branchId =
    Number(localStorage.getItem("branch_id")) ||
    Number(getActiveLocationId()) ||
    0;
  const userId = Number(localStorage.getItem("UserId")) || 0;

  const now = new Date();
  const dateStr =
    admissionDate ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;

  const timeStr =
    admissionTime ||
    `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(
      2,
      "0"
    )}:${String(now.getSeconds()).padStart(2, "0")}`;

  const fullDateTime = `${dateStr} ${timeStr}`;

  const patientNameClean = (patient.patientName || "Patient").replace(/[^a-zA-Z0-9]/g, "");
  const ipdPatientNameDate = `IPD${patientNameClean}${Date.now()}`;

  const isThirdParty = Boolean(patient.thirdPartyId);

  return {
    admission_datetime: fullDateTime,
    datetime: fullDateTime,
    date: dateStr,
    action: 0, // 0 = IPD
    clinic_abbrivation_suffix: clinicData.clinic_abbrivation_suffix || "",
    clinic_branch_abbrivation_suffix:
      clinicData.clinic_branch_abbrivation_suffix || "",
    bedid: Number(bed.id),
    bedname: bed.name || "",
    wardid: Number(ward.id),
    wardname: ward.name || "",
    addmitedbyuserid: userId,
    branch_id: branchId,
    mlccase: 0,
    patientid: Number(patient.patientId || patient.id),
    patientname: patient.patientName || patient.name,
    ipdpatientnamedate: ipdPatientNameDate,
    whopay: isThirdParty ? "Third Party" : "Client",
    thirdparty_id: isThirdParty ? Number(patient.thirdPartyId) : 0,
    thirdparty_company_name: patient.thirdPartyName || "",
    practitionerid: Number(doctor.id),
    practitionername: doctor.name,
    specialization_id: Number(doctor.specializationId || 0),
    specialization: doctor.specializationName || "Consultant",
    secondary_consultant: "",
    mlcno: "",
    mlc_ref_doctor_id: "",
    refferd_by_doctorid: "",
    refferd_by_doctorname: "",
    ipd_registration: "None",
    ipd_registration_charge: 0.0,
    conditionid: "0",
    alergies: "",
    addmissionfor: "IPD Admission via SmartCare Assistant",
    packagename: "",
    chief_complaints: "",
    presentillness: "",
    surgicalnotes: "",
    treatment_history: "",
    early_investigation: "",
    pasthistory: "",
    family_history: "",
    personal_history: "",
    local_examination: "",
    birth_history: "",
    diet_history: "",
    immunization_history: "",
    development_history: "",
    diagnosis_ids: [],
    relative_name: relativeName,
    relative_contact: relativeContact || patient.mobile || "",
    relative_relation: relativeRelation,
    treatment_given_priscription: [],
    sms_on_newadm: false,
    dummy: 0,
    newadmisssion: 1,
    otPlanId: 0,
    seenDrId: 0,
    patientFrom: 0,
    patientContact: patient.mobile || "",
    appliedNewStandardCharges: false,
    admittedByStatus: "",
    rateCategory: 0,
    claimid: 0,
    requestingNewBilling: false,
    mlc_remark: "",
    ipdAdmissionWhatsaapSms: false,
  };
};

// 5. Submit IPD Admission
export const admitPatientToIpd = async (payload) => {
  try {
    const headers = apiHeaders(payload.patientid);
    const response = await fetch(SAVEADMISSIONFORM, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        success: false,
        message: `HTTP ${response.status} Error`,
      };
    }

    const result = await response.json();
    if (result !== 0 && result !== "0" && result != null) {
      return {
        success: true,
        admissionId: result,
        message: "Patient Admitted Successfully!",
      };
    } else {
      return {
        success: false,
        message: "Bed not available or admission could not be processed.",
      };
    }
  } catch (err) {
    console.error("admitPatientToIpd error:", err);
    return {
      success: false,
      message: err.message || "Network error",
    };
  }
};
