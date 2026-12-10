import apiHeaders from "../../Services/ApiHeaders";
import apiHeadersForTransaction from "../../Services/ApiHeadersForTransaction";
import {
  CHARGETYPELIST,
  DETAILEDCHARGENAMELIST,
  NEWCREATECHARGE,
} from "../../Services/APIENDPOINTS";

/**
 * Add Charge Service for SmartCare ChatBot
 * Aligned with AddChargePatient.js (Billing / Add Charges module)
 */

/**
 * Check if the currently logged-in user has permission to add patient charges.
 * Governed by ACCESSAUTHDATA.client_addcharge from localStorage ("MAINACCESS").
 *
 * @returns {boolean} True if authorized, false otherwise.
 */
export const checkAddChargeAccess = () => {
  try {
    const rawMainAccess = localStorage.getItem("MAINACCESS");
    if (rawMainAccess) {
      try {
        const parsed = JSON.parse(rawMainAccess);
        if (parsed) {
          if (
            parsed.client_addcharge === false ||
            parsed.client_addcharge === 0 ||
            parsed.client_addcharge === "false" ||
            parsed.client_addcharge === "0"
          ) {
            return false;
          }
          if (
            parsed.client_addcharge === true ||
            parsed.client_addcharge === 1 ||
            parsed.client_addcharge === "true" ||
            parsed.client_addcharge === "1"
          ) {
            return true;
          }
        }
      } catch (jsonErr) {
        console.warn("checkAddChargeAccess: Error parsing MAINACCESS", jsonErr);
      }
    }

    const rawAuthData = localStorage.getItem("ACCESSAUTHDATA");
    if (rawAuthData) {
      try {
        const parsed = JSON.parse(rawAuthData);
        if (parsed) {
          if (
            parsed.client_addcharge === false ||
            parsed.client_addcharge === 0 ||
            parsed.client_addcharge === "false" ||
            parsed.client_addcharge === "0"
          ) {
            return false;
          }
          if (
            parsed.client_addcharge === true ||
            parsed.client_addcharge === 1 ||
            parsed.client_addcharge === "true" ||
            parsed.client_addcharge === "1"
          ) {
            return true;
          }
        }
      } catch (jsonErr) {
        console.warn("checkAddChargeAccess: Error parsing ACCESSAUTHDATA", jsonErr);
      }
    }

    // Role fallback: Admin and SuperAdmin
    const userRole = (localStorage.getItem("UserRole") || "").toLowerCase();
    if (userRole === "superadmin" || userRole === "admin") {
      return true;
    }

    return true;
  } catch (error) {
    console.error("checkAddChargeAccess error:", error);
    return true;
  }
};

/**
 * Get detailed ACCESSAUTHDATA rules for Add Charges
 * Aligned with AddChargePatient.js
 */
export const getAddChargeAccessData = () => {
  let mainAccess = {};
  try {
    mainAccess =
      JSON.parse(localStorage.getItem("MAINACCESS") || "{}") ||
      JSON.parse(localStorage.getItem("ACCESSAUTHDATA") || "{}");
  } catch (_) {
    mainAccess = {};
  }

  return {
    clientAddCharge: mainAccess.client_addcharge !== false,
    disableZeroAmount: Boolean(mainAccess.disable_zeroamt),
    mandatoryDoctor: Boolean(mainAccess.sclyte_addcharge_cmppractitionername),
    showPractName: mainAccess.show_pract_name !== false,
    individualDiscount: Boolean(mainAccess.indv_discount),
    newChargeMasterConfig: Boolean(mainAccess.new_chargemaster_config),
  };
};

export const DEFAULT_CHARGE_TYPES = [
  { id: 1, name: "Consultation Charges" },
  { id: 2, name: "Nursing Care Charges" },
  { id: 3, name: "Bed & Room Charges" },
  { id: 4, name: "Procedure & Minor Surgery" },
  { id: 5, name: "Laboratory & Investigation" },
  { id: 6, name: "Radiology & Imaging" },
  { id: 7, name: "Physiotherapy Charges" },
  { id: 8, name: "Miscellaneous Hospital Charges" },
];

/**
 * Get current date in YYYY-MM-DD
 */
export const getTodayDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Get current time in HH:mm
 */
export const getCurrentTime = () => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
};

/**
 * Generate a UUID v4 transaction ID for billing
 */
const generateTxnUUID = () => {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    try {
      return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
        (
          c ^
          (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))
        ).toString(16)
      );
    } catch (_) {
      // fallback below
    }
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

let cachedChargeTypes = null;

/**
 * Fetch available Charge Types list
 */
export const fetchChargeTypes = async () => {
  if (cachedChargeTypes && cachedChargeTypes.length > 0) {
    return cachedChargeTypes;
  }
  try {
    const headers = apiHeaders(0);
    const response = await fetch(CHARGETYPELIST, {
      method: "GET",
      headers,
    });
    if (!response.ok) {
      return DEFAULT_CHARGE_TYPES;
    }
    const data = await response.json();
    if (Array.isArray(data) && data.length > 0) {
      const filtered = data
        .filter((c) => c && c.id && c.name && c.name.trim() !== "Select All")
        .map((c) => ({
          id: Number(c.id),
          name: c.name.trim(),
        }));
      if (filtered.length > 0) {
        cachedChargeTypes = filtered;
        return cachedChargeTypes;
      }
    }
    return DEFAULT_CHARGE_TYPES;
  } catch (error) {
    console.error("fetchChargeTypes error, using fallback:", error);
    return DEFAULT_CHARGE_TYPES;
  }
};

/**
 * Search Charge Names under a specific charge type or global search
 * @param {Object} params
 * @param {number|null} [params.chargeTypeId] - Charge Type ID
 * @param {string} [params.searchKey] - Search keyword
 * @param {number} [params.thirdPartyId] - TP ID if applicable
 * @param {number} [params.wardId] - Ward ID if IPD
 * @param {number} [params.campId] - Camp ID if applicable
 */
export const searchChargeNames = async ({
  chargeTypeId = null,
  searchKey = "",
  thirdPartyId = 0,
  wardId = 0,
  campId = 0,
} = {}) => {
  try {
    const headers = apiHeaders(0);
    const body = JSON.stringify({
      chargeTypeId: chargeTypeId ? Number(chargeTypeId) : null,
      practitionerid: null,
      showWard: false,
      thirdPartyId: Number(thirdPartyId || 0),
      wardid: Number(wardId || 0),
      searchKey: (searchKey || "").trim(),
      campId: Number(campId || 0),
    });

    const response = await fetch(DETAILEDCHARGENAMELIST, {
      method: "POST",
      headers,
      body,
    });

    if (!response.ok) {
      console.warn("searchChargeNames HTTP error:", response.status);
      return [];
    }

    const result = await response.json();
    const list = result?.data?.list || (Array.isArray(result) ? result : []);

    return list
      .filter((c) => c && c.id && c.name && c.name !== "Select Charge")
      .map((c) => ({
        id: Number(c.id),
        name: String(c.name).trim(),
        code: c.code || "",
        amount: Number(c.amount || 0),
        chargeTypeId: Number(c.chargeTypeId || chargeTypeId || 0),
        chargeDiscount: Number(c.chargeDiscount || 0),
      }));
  } catch (error) {
    console.error("searchChargeNames error:", error);
    return [];
  }
};

/**
 * Submit New Patient Charge to SmartCare (NEWCREATECHARGE)
 * Aligned with AddChargePatient.js lines 3650-3760
 *
 * @param {Object} params
 * @param {Object} params.patient - Patient record (id, name, uhid, thirdPartyId)
 * @param {Object} params.chargeItem - Selected charge (id, name, code, amount, chargeTypeId, chargeTypeName)
 * @param {Object} [params.practitioner] - Consultant / Doctor (id, name, specializationId)
 * @param {number} [params.qty] - Quantity (defaults to 1)
 * @param {number} [params.unitPrice] - Unit price (defaults to chargeItem.amount)
 * @param {string} [params.date] - Date (YYYY-MM-DD)
 * @param {string} [params.time] - Time (HH:mm)
 * @param {number} [params.ipdId] - IPD ID (0 if OPD)
 * @returns {Promise<{ success: boolean, message: string, data?: any }>}
 */
export const createPatientCharge = async ({
  patient,
  chargeItem,
  practitioner,
  qty = 1,
  unitPrice = null,
  date = null,
  time = null,
  ipdId = 0,
}) => {
  if (!patient || (!patient.id && !patient.patientId && !patient.clientid)) {
    return {
      success: false,
      message: "Invalid or missing patient information.",
    };
  }

  if (!chargeItem || (!chargeItem.id && !chargeItem.name)) {
    return {
      success: false,
      message: "Please select a valid charge.",
    };
  }

  try {
    const clientId = Number(
      patient.id || patient.patientId || patient.clientid || 0
    );
    const patientName =
      patient.patientName ||
      patient.patientname ||
      patient.patient_name ||
      patient.name ||
      patient.fullname ||
      "Patient";

    const branchId =
      Number(localStorage.getItem("DEPARTMENTID")) ||
      Number(localStorage.getItem("branch_id")) ||
      1;
    const userId = localStorage.getItem("UserId") || "1";
    const effectiveDate = date || getTodayDate();
    const effectiveTime = time || getCurrentTime();
    const effectiveDateTime = `${effectiveDate} ${effectiveTime}:00`;

    const effUnitPrice =
      unitPrice != null ? Number(unitPrice) : Number(chargeItem.amount || 0);
    const effQty = Number(qty) > 0 ? Number(qty) : 1;
    const totalAmount = effQty * effUnitPrice;

    const practId = Number(
      practitioner?.id || practitioner?.practitionerId || 0
    );
    const practName =
      practitioner?.name || practitioner?.practitionerName || "";
    const specId = Number(
      practitioner?.specializationId ||
        practitioner?.specialityId ||
        chargeItem?.specializationId ||
        0
    );

    const txnUUID = generateTxnUUID();
    const headers = apiHeadersForTransaction(clientId, txnUUID);

    const chargeObject = {
      chargeAmount: effUnitPrice,
      chargeDiscountAmount: 0,
      chargeId: Number(chargeItem.id || 0),
      chargeName: chargeItem.name,
      chargePractitionerId: practId,
      chargePractitionerName: practName,
      chargePractitionerSpecializationId: specId,
      chargeType: chargeItem.chargeTypeName || "General",
      chargeTypeId: Number(chargeItem.chargeTypeId || 0),
      chargeUnitPrice: effUnitPrice,
      date: effectiveDate,
      dateTime: effectiveDateTime,
      discount: 0,
      discountApproverId: 0,
      discountPercent: 0,
      discountTeamId: 0,
      discountTeamUserId: 0,
      discountType: "NONE",
      investigationPackageId: 0,
      investigationParentId: 0,
      investigationRequestid: "",
      manualCharge: !Number(chargeItem.id),
      markAppointment: true,
      masterPackageId: 0,
      qty: effQty,
      referralID: 0,
      ipdId: Number(ipdId || 0),
      chargeCode: chargeItem.code || "",
      originalChargeAmount: effUnitPrice,
      associateConsultantId: 0,
      associateConsultantName: "",
    };

    const payload = {
      opdId: 0,
      branchId,
      date: effectiveDate,
      dateTime: effectiveDateTime,
      discountGrpId: Number(patient.discountGroupId || 0),
      discountTeamId: 0,
      discountTeamUserid: 0,
      investigationParentId: "",
      investigationRequestId: 0,
      packageidAppliedId: 0,
      patientId: clientId,
      patientName,
      specializationId: specId,
      standardChargeDate: effectiveDate,
      standardChargeId: 0,
      thirdPartyId: Number(patient.thirdPartyId || 0),
      userId,
      childListDTO: [chargeObject],
      practitionerID: practId,
      practitionerName: practName,
      ipdId: Number(ipdId || 0),
      opdCompleted: false,
    };

    const response = await fetch(NEWCREATECHARGE, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        success: false,
        message: `Server returned HTTP ${response.status} ${response.statusText}`,
      };
    }

    const result = await response.json();
    if (
      result &&
      (result.status_code === 200 || result.status === 200 || result.success === true)
    ) {
      return {
        success: true,
        data: result,
        message: "Charge Added Successfully!",
      };
    }

    return {
      success: false,
      message: result?.message || "Failed to add charge in SmartCare.",
    };
  } catch (error) {
    console.error("createPatientCharge error:", error);
    return {
      success: false,
      message:
        error.message ||
        "Network connection failed while saving patient charge.",
    };
  }
};
