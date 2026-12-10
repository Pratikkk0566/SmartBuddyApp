import apiHeaders from "../../Services/ApiHeaders";
import {
  PRESCRIPTIONMASTERLIST,
  MEDICINENAMELIST,
  SAVEPRESCRIPTIONRECORD,
  FETCHRETAILER,
  PHARMACYLOCATION,
  ADDMEDICINEDETAILS,
} from "../../Services/APIENDPOINTS";

/**
 * Request Prescription Service for SmartCare ChatBot
 * Aligned with RequestPrescriptionMain.js & PatientPanel.js
 * Incorporates patient verification, dosage calculation, and clinical safety safeguards.
 */

// ─── Default Clinical Reference Masters ───────────────────────────────────────
export const DEFAULT_FREQUENCIES = [
  { id: 1, name: "1-0-1 (Twice Daily)", value: "1-0-1", dailyDoses: 2 },
  { id: 2, name: "1-1-1 (Thrice Daily)", value: "1-1-1", dailyDoses: 3 },
  { id: 3, name: "1-0-0 (Morning Only)", value: "1-0-0", dailyDoses: 1 },
  { id: 4, name: "0-0-1 (Night / Bedtime)", value: "0-0-1", dailyDoses: 1 },
  { id: 5, name: "0-1-0 (Afternoon Only)", value: "0-1-0", dailyDoses: 1 },
  { id: 6, name: "1-1-1-1 (Four times Daily)", value: "1-1-1-1", dailyDoses: 4 },
  { id: 7, name: "SOS (As Needed / Emergency)", value: "SOS", dailyDoses: 1 },
  { id: 8, name: "Stat (Immediately Single Dose)", value: "Stat", dailyDoses: 1 },
];

export const DEFAULT_ROUTES = [
  { id: 1, name: "Oral (PO)" },
  { id: 2, name: "IV (Intravenous)" },
  { id: 3, name: "IM (Intramuscular)" },
  { id: 4, name: "Subcutaneous (SC)" },
  { id: 5, name: "Topical (External Application)" },
  { id: 6, name: "Inhalation" },
  { id: 7, name: "Sublingual" },
  { id: 8, name: "Ophthalmic (Eye Drops)" },
];

export const DEFAULT_INSTRUCTIONS = [
  { id: 1, name: "After Food (PC)" },
  { id: 2, name: "Before Food (AC - Empty Stomach)" },
  { id: 3, name: "With Food / Meal" },
  { id: 4, name: "At Bedtime (HS)" },
  { id: 5, name: "With Plenty of Water" },
  { id: 6, name: "As Directed by Physician" },
];

/**
 * Check if the current user has access to request prescriptions.
 * Governed by MAINACCESS and ACCESSAUTHDATA.
 */
export const checkPrescriptionAccess = () => {
  try {
    const role = (localStorage.getItem("Role") || "").toLowerCase();
    const userGroup = (localStorage.getItem("userGroup") || "").toLowerCase();
    if (
      role === "admin" ||
      role === "superadmin" ||
      role === "doctor" ||
      role === "physician" ||
      userGroup === "admin" ||
      userGroup === "superadmin" ||
      userGroup === "doctor"
    ) {
      return true;
    }

    const rawAuth = localStorage.getItem("ACCESSAUTHDATA");
    if (rawAuth) {
      try {
        const parsed = JSON.parse(rawAuth);
        if (parsed) {
          if (
            parsed.disable_prescription === true ||
            parsed.hide_request_prescription === true
          ) {
            return false;
          }
        }
      } catch (e) {
        console.warn("checkPrescriptionAccess: Auth parse warning", e);
      }
    }

    const rawMain = localStorage.getItem("MAINACCESS");
    if (rawMain) {
      try {
        const parsed = JSON.parse(rawMain);
        if (parsed) {
          if (
            parsed.client_prescription === false ||
            parsed.prescription === false
          ) {
            return false;
          }
          if (
            parsed.client_prescription === true ||
            parsed.prescription === true
          ) {
            return true;
          }
        }
      } catch (e) {
        console.warn("checkPrescriptionAccess: MainAccess parse warning", e);
      }
    }

    return true;
  } catch (err) {
    console.error("checkPrescriptionAccess error:", err);
    return true;
  }
};

/**
 * Fetch Pharmacy Locations
 * First tries FETCHRETAILER (SALE), fallback to PHARMACYLOCATION.
 */
export const fetchPharmacyLocations = async () => {
  try {
    const myHeaders = apiHeaders(0);

    // Try FETCHRETAILER first (as used in RequestPrescriptionMain.js)
    try {
      const response = await fetch(FETCHRETAILER, {
        method: "GET",
        headers: myHeaders,
        redirect: "follow",
      });
      if (response.ok) {
        const result = await response.json();
        const list = Array.isArray(result?.data) ? result.data : [];
        const saleRetailers = list
          .filter((item) => item.retailerType === "SALE")
          .map((r) => ({
            id: r.id,
            name: r.name || r.retailerName || "Main Hospital Pharmacy",
          }));
        if (saleRetailers.length > 0) return saleRetailers;
      }
    } catch (e) {
      console.warn("fetchPharmacyLocations: FETCHRETAILER fallback", e);
    }

    // Fallback to PHARMACYLOCATION
    try {
      const response = await fetch(PHARMACYLOCATION, {
        method: "GET",
        headers: myHeaders,
        redirect: "follow",
      });
      if (response.ok) {
        const result = await response.json();
        const list = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
        if (list.length > 0) {
          return list.map((l) => ({
            id: l.id,
            name: l.name || l.locationName || `Pharmacy ${l.id}`,
          }));
        }
      }
    } catch (e) {
      console.warn("fetchPharmacyLocations: PHARMACYLOCATION fallback", e);
    }

    // Default fallback location if network masters empty
    return [{ id: 1, name: "Main Hospital Pharmacy" }];
  } catch (error) {
    console.error("fetchPharmacyLocations error:", error);
    return [{ id: 1, name: "Main Hospital Pharmacy" }];
  }
};

/**
 * Fetch Prescription Master Data (Dosage frequencies, Routes, Instructions)
 */
export const fetchPrescriptionMaster = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(PRESCRIPTIONMASTERLIST, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (response.ok) {
      const result = await response.json();
      const frequencies = Array.isArray(result?.dosagelist) && result.dosagelist.length > 0
        ? result.dosagelist.map((f) => ({
            id: f.id,
            name: f.name,
            value: f.name,
            dailyDoses: calculateDailyDoseCount(f.name),
          }))
        : DEFAULT_FREQUENCIES;

      const instructions = Array.isArray(result?.dosagetimelist) && result.dosagetimelist.length > 0
        ? result.dosagetimelist.map((i) => ({ id: i.id, name: i.name }))
        : DEFAULT_INSTRUCTIONS;

      const routes = Array.isArray(result?.routelist) && result.routelist.length > 0
        ? result.routelist.map((r) => ({ id: r.id, name: r.name }))
        : DEFAULT_ROUTES;

      return { frequencies, instructions, routes };
    }
  } catch (error) {
    console.warn("fetchPrescriptionMaster fallback:", error);
  }
  return {
    frequencies: DEFAULT_FREQUENCIES,
    instructions: DEFAULT_INSTRUCTIONS,
    routes: DEFAULT_ROUTES,
  };
};

/**
 * Normalize and validate dosage frequency strings.
 * Ensures the frequency is a valid dosage pattern (e.g. 1-0-1, 1-1-1, 0-0-1, SOS)
 * rather than timing instructions (like 'After Lunch') or localized text.
 */
export const normalizeFrequency = (freq) => {
  if (!freq) return "1-0-1";
  const str = String(freq).replace(/^FREQ_/i, "").trim();
  // Standard frequency patterns: 1-0-1, 1-1-1, 1-0-0, 0-0-1, 0-1-0, 1-1-1-1, 1/2-0-1/2
  if (/^(\d+(\.\d+)?|\d+\/\d+)(-\s*(\d+(\.\d+)?|\d+\/\d+)){1,3}$/.test(str)) {
    return str.replace(/\s+/g, "");
  }
  const upper = str.toUpperCase();
  if (["SOS", "STAT", "OD", "BD", "TID", "QID", "HS", "PRN"].includes(upper)) {
    return upper;
  }
  if (/twice|2 times|bid|bd/i.test(str)) return "1-0-1";
  if (/thrice|3 times|tid/i.test(str)) return "1-1-1";
  if (/morning|once|od|1 time/i.test(str)) return "1-0-0";
  if (/night|bedtime|hs/i.test(str)) return "0-0-1";
  if (/four|4 times|qid/i.test(str)) return "1-1-1-1";
  if (/emergency|as needed|sos/i.test(str)) return "SOS";
  return "1-0-1";
};

/**
 * Normalize administration timing instructions.
 * Strips loading indicators or translation placeholders to ensure clean instructions.
 */
export const normalizeInstruction = (inst) => {
  if (!inst) return "After Food";
  const str = String(inst).replace(/^INST_/i, "").trim();
  if (
    !str ||
    str.includes("कृपया प्रतीक्षा करें") ||
    str.includes("अनुवाद लोड") ||
    str.includes("loading")
  ) {
    return "After Food";
  }
  return str;
};

/**
 * Calculate total quantity safely based on frequency and duration
 * e.g., "1-0-1" for 5 days = 2 * 5 = 10
 */
export const calculatePrescriptionQuantity = (frequencyStr, daysCount) => {
  const days = Math.max(1, Number.parseInt(daysCount, 10) || 1);
  const normalizedFreq = normalizeFrequency(frequencyStr);
  if (!normalizedFreq) return days;

  if (normalizedFreq.toUpperCase() === "SOS" || normalizedFreq.toUpperCase() === "STAT") {
    return Math.min(5, days);
  }

  const parts = normalizedFreq.split("-");
  let dailyCount = 0;
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed === "1/2") {
      dailyCount += 0.5;
    } else {
      const num = Number.parseFloat(trimmed);
      if (!Number.isNaN(num) && num > 0) {
        dailyCount += num;
      }
    }
  }

  if (dailyCount === 0) dailyCount = 1;
  return Math.ceil(dailyCount * days);
};

/**
 * Helper to compute how many doses per day from a frequency string
 */
function calculateDailyDoseCount(freq) {
  if (!freq) return 1;
  const parts = freq.split("-");
  let count = 0;
  for (const p of parts) {
    const num = Number.parseFloat(p.trim());
    if (!Number.isNaN(num) && num > 0) count += num;
  }
  return count > 0 ? count : 1;
}

/**
 * Search Medicines from SmartCare Master
 * POST MEDICINENAMELIST
 */
export const searchMedicines = async (searchQuery) => {
  try {
    if (!searchQuery || !searchQuery.trim()) return [];

    let flag = false;
    let fromNewInventory = true;
    try {
      const auth = JSON.parse(localStorage.getItem("ACCESSAUTHDATA") || "{}");
      if (auth.inventory_medicine_list) {
        flag = true;
        fromNewInventory = false;
      } else if (auth.new_prescription_list) {
        flag = false;
        fromNewInventory = true;
      }
    } catch {
      // ignore
    }

    const myHeaders = apiHeaders(0);
    const raw = JSON.stringify({
      text: searchQuery.trim(),
      flag: flag,
      fromNewInventory: fromNewInventory,
    });

    const response = await fetch(MEDICINENAMELIST, {
      method: "POST",
      headers: myHeaders,
      body: raw,
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const result = await response.json();
    const list = Array.isArray(result) ? result : [];

    return list.map((item) => {
      const type = item.type ? `${item.type} ` : "";
      const generic = item.genericname ? ` (${item.genericname})` : "";
      const fullName = `${type}${item.medicine_name || item.name}${generic}`;
      const medId = Number(item.medicine_id || item.medicineid || item.id || 0);
      const catId = Number(item.catalogueid || item.catalogueId || item.productMasterId || medId);
      return {
        id: medId,
        medicineId: medId,
        catalogueId: catId,
        productMasterId: catId,
        name: item.medicine_name || item.name,
        fullName: fullName,
        type: item.type || "TAB",
        genericName: item.genericname || "",
        strength: item.strength || "",
        dosage: item.dosage || "1",
        dose: item.dose || "",
        raw: item,
      };
    });
  } catch (error) {
    console.error("searchMedicines error:", error);
    return [];
  }
};

/**
 * Fetch default details of a specific medicine from SmartCare Master (ADDMEDICINEDETAILS)
 * Aligned with RequestPrescriptionMain.js line 786.
 * Returns default dosage, dose frequency, instructions, duration days, route, strength.
 */
export const fetchMedicineDetails = async (medicine, weight = 0) => {
  try {
    const medId = medicine.medicineId || medicine.id || 0;
    let flag = false;
    let fromNewInventory = false;
    try {
      const auth = JSON.parse(localStorage.getItem("ACCESSAUTHDATA") || "{}");
      if (auth.inventory_medicine_list) {
        flag = true;
      } else if (auth.new_prescription_list) {
        fromNewInventory = true;
      }
    } catch (_) {}

    const myHeaders = apiHeaders(0);
    const raw = JSON.stringify({
      id: medId,
      weight: weight || 0,
      flag: flag,
      medicine_name: medicine.name || medicine.fullName || "",
      fromNewInventory: fromNewInventory,
    });

    const response = await fetch(ADDMEDICINEDETAILS, {
      method: "POST",
      headers: myHeaders,
      body: raw,
      redirect: "follow",
    });

    if (response.ok) {
      const result = await response.json();
      if (result) {
        return {
          id: result.id || medId,
          doseFreq: result.dosefreq || "",
          instruction: result.dose || "",
          days: result.days || "",
          qty: result.qty || "",
          strength: result.strength || "",
          type: result.medicineUnit || medicine.type || "TAB",
          route: result.route || medicine.route || "Oral",
          dosage: result.dosage || "1",
          calDose: result.caldose || "",
        };
      }
    }
  } catch (err) {
    console.warn("fetchMedicineDetails fallback:", err);
  }
  return null;
};

/**
 * Save Prescription Record
 * 100% identical payload matching RequestPrescriptionMain.js SAVEPRESCRIPTIONRECORD
 *
 * @param {Object} prescriptionData
 */
export const savePrescription = async (prescriptionData) => {
  try {
    const {
      patient,
      medicines,
      pharmacyLocationId,
      practitionerId,
      remark,
      followUpDays,
    } = prescriptionData;

    const clientId =
      patient.id ||
      patient.patientId ||
      patient.patientid ||
      patient.clientid;

    if (!clientId) {
      throw new Error("Invalid Patient ID. Prescription requires a valid patient.");
    }

    if (!medicines || medicines.length === 0) {
      throw new Error("Please add at least one medication to the prescription.");
    }

    const locationId = Number(pharmacyLocationId) || 1;

    const currentDateObj = new Date();
    const dd = String(currentDateObj.getDate()).padStart(2, "0");
    const mm = String(currentDateObj.getMonth() + 1).padStart(2, "0");
    const yyyy = currentDateObj.getFullYear();
    const currentDate = `${yyyy}-${mm}-${dd}`;

    const newTime = new Date();
    const newtiming = newTime.toLocaleString("en-GB");
    const tempNewString = newtiming.split(" ");
    const currentTiming = tempNewString[1] || "12:00:00";
    const dateTime = `${currentDate} ${currentTiming}`;

    const profileUserId =
      localStorage.getItem("ProfileUserId") ||
      localStorage.getItem("USERNUMERICID") ||
      localStorage.getItem("UserId") ||
      "";

    // Encounter detection: IPD vs OPD
    const isIpd = Boolean(patient.admissionid || patient.admissionId);
    const admissionId = isIpd ? (patient.admissionid || patient.admissionId) : 0;
    const opdAppointmentId = isIpd ? 0 : (patient.appointment_id || patient.appointmentId || 0);
    const wardId = Number(patient.wardid || patient.wardId || 0);
    const bedId = Number(patient.bedid || patient.bedId || 0);
    const thirdPartyId = Number(patient.tpId || patient.tpid || patient.thirdparty_typeid || 0);

    const docId =
      practitionerId ||
      patient.practitionerid ||
      patient.practitionerId ||
      patient.doctor_id ||
      0;

    // Sync sessionStorage to prevent cross-session / tab validation issues
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem("patient_id", String(clientId));
        sessionStorage.setItem("PatientDataArray", JSON.stringify([patient]));
      }
    } catch (_) {}

    // Build medication list according to exact backend schema (RequestPrescriptionMain.js)
    const saveArray = medicines.map((med) => {
      const days = Math.max(1, Number(med.duration) || Number(med.days) || 5);
      const freq = normalizeFrequency(med.frequency || "1-0-1");
      const qty = Number(med.qty) || calculatePrescriptionQuantity(freq, days);
      const instruction = normalizeInstruction(med.instruction || med.remark || "After Food");
      const medId = Number(med.medicineId || med.id || 0);
      const catId = Number(med.catalogueId || med.productMasterId || medId);

      return {
        categoryid: 0,
        code: "",
        datetime: dateTime,
        days: days,
        deliver_statuss: 0,
        deliverd_datetime: "",
        deliverd_userid: "",
        dispriscsrno: "",
        dosage: String(med.dosage || "1"),
        dose: freq, // MUST match frequency like "1-0-1" (RequestPrescriptionMain.js line 1112: dose: getFrequency)
        dr_qty: qty,
        frequency: freq,
        frequency_id: Number(med.frequency_id) || 0,
        frequency_name: instruction,
        id: 0,
        instructions: instruction,
        intreatmentgiven: 0,
        ipdremovedt: "",
        ipdremoveuserid: "",
        ipdtimeshow: "",
        isipdremove: 0,
        isnurseprisc: 0,
        masterdose: med.masterdose || "",
        medicine_id: medId,
        medicinename: med.name || med.fullName || "",
        nurse_qty: qty,
        nurseuserid: "",
        parentid: 0,
        patientid: Number(clientId),
        practitionerid: Number(docId) || 0,
        priscdurationtype: "",
        route: med.route || "Oral",
        specializationid: 0,
        sqno: 0,
        total: "",
        type: med.type || "TAB",
        strength: String(med.strength || ""),
        unitextension: "",
        remark: instruction,
        productMasterId: catId,
      };
    });

    const payloadObj = {
      admission: "",
      admission_id: isIpd ? Number(admissionId) : 0,
      billno: 0,
      remark: remark || "Prescription requested via SmartCare AI",
      department: 0,
      discharge: 0,
      dosenotes: "",
      dstatus: 0,
      english: 0,
      followupcount: Number(followUpDays) || 0,
      followupdate: followUpDays ? String(followUpDays) : "",
      followupstype: "",
      fromtreatmentgiven: 0,
      hindi: 0,
      lastmodified: dateTime,
      location_s: 0,
      locationid: Number(locationId) || 0,
      opd_appointmentid: isIpd ? 0 : Number(opdAppointmentId) || 0,
      patientid: Number(clientId),
      pending_datetime: "",
      pending_userid: "",
      postpay: 0,
      practitionerid: Number(docId) || 0,
      prisc_status: 0,
      regional: 0,
      specializationid: 0,
      userid: profileUserId,
      tpId: Number(thirdPartyId) || 0,
      wardId: Number(wardId) || 0,
      bedId: Number(bedId) || 0,
      priscriptionmedicinelist: saveArray,
      request_from: isIpd ? 0 : 1,
      surgeonList: [0],
      isFinalSave: true,
      isVisible: 0,
      nursing: false,
      prgnancyWeek: 0,
      icdCodeList: [],
      allergyIdList: [],
    };

    const myHeaders = apiHeaders(clientId);
    const response = await fetch(SAVEPRESCRIPTIONRECORD, {
      method: "POST",
      headers: myHeaders,
      body: JSON.stringify(payloadObj),
      redirect: "follow",
    });

    const resText = await response.text();
    let result = null;
    try {
      result = JSON.parse(resText);
    } catch {
      result = resText;
    }

    if (!response.ok) {
      const errDetail =
        (typeof result === "object" && (result?.message || result?.error || result?.cause)) ||
        (typeof result === "string" && result) ||
        `HTTP error ${response.status}`;
      throw new Error(errDetail);
    }

    const isSuccess =
      result &&
      result.status !== 400 &&
      result.status !== 417 &&
      result.id !== 0 &&
      result.id !== undefined;

    return {
      success: isSuccess,
      id: result?.id || 0,
      message: isSuccess
        ? "Prescription Requested Successfully...!"
        : (typeof result === "object" && (result?.message || result?.error)) || "Failed to save prescription",
      raw: result,
    };
  } catch (error) {
    console.error("savePrescription error:", error);
    return {
      success: false,
      message: error.message || "Failed to request prescription",
    };
  }
};
