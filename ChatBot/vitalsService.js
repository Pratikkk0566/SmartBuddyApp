import apiHeaders from "../../Services/ApiHeaders";
import { GETVITALS, SAVEVITALS } from "../../Services/APIENDPOINTS";
import { getActiveUserId } from "./opdBookingService";

/**
 * Vitals Service for SmartCare ChatBot
 * Aligned with IPD Dashboard "Save Vitals" modal and backend schema.
 */

// Default Vitals Master if backend list is empty or unreachable
export const DEFAULT_VITALS_MASTER = [
  { id: 1, name: "Temp F", label: "Temperature (°F)", unit: "°F", normal: "98.6 °F", placeholder: "98.6" },
  { id: 2, name: "HR", label: "Heart Rate (HR / Pulse)", unit: "bpm", normal: "60-100 bpm", placeholder: "72" },
  { id: 3, name: "RR", label: "Respiratory Rate (RR)", unit: "/min", normal: "12-20 /min", placeholder: "18" },
  { id: 4, name: "Sys BP", label: "Systolic BP", unit: "mmHg", normal: "120 mmHg", placeholder: "120" },
  { id: 5, name: "Dia BP", label: "Diastolic BP", unit: "mmHg", normal: "80 mmHg", placeholder: "80" },
  { id: 6, name: "RBS", label: "Random Blood Sugar (RBS)", unit: "mg/dL", normal: "70-140 mg/dL", placeholder: "110" },
  { id: 7, name: "SpO2", label: "Oxygen Saturation (SpO2)", unit: "%", normal: "95-100%", placeholder: "98" },
];

/**
 * Get current date in YYYY-MM-DD format
 */
export const getTodayDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Get current time in HH:mm format
 */
export const getCurrentTime = () => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
};

/**
 * Fetch Vitals Master definitions from SmartCare API
 */
export const fetchVitalsMaster = async () => {
  try {
    const headers = apiHeaders(0);
    const response = await fetch(GETVITALS, {
      method: "GET",
      headers,
    });
    if (!response.ok) {
      console.warn("fetchVitalsMaster response not ok:", response.status);
      return DEFAULT_VITALS_MASTER;
    }
    const result = await response.json();
    if (result && Array.isArray(result.data) && result.data.length > 0) {
      return result.data;
    }
    return DEFAULT_VITALS_MASTER;
  } catch (error) {
    console.error("fetchVitalsMaster error, using fallback:", error);
    return DEFAULT_VITALS_MASTER;
  }
};

/**
 * Submit Patient Vitals data to SmartCare API
 * @param {Object} params
 * @param {number|string} params.patientId - Patient ID
 * @param {number|string} [params.admissionId] - IPD Admission ID (optional, 0 if OPD/General)
 * @param {string} params.date - Date in YYYY-MM-DD
 * @param {string} params.time - Time in HH:mm
 * @param {Object} params.findings - Map of findings { "Temp F": "98.6", "HR": "72", ... } or { [vitalMasterId]: "val" }
 * @param {Array} [params.vitalsMasterList] - Master list with ids
 */
export const savePatientVitals = async ({
  patientId,
  admissionId = 0,
  date,
  time,
  findings = {},
  vitalsMasterList = DEFAULT_VITALS_MASTER,
}) => {
  const numericPatientId = Number(patientId || 0);
  const numericAdmissionId = Number(admissionId || 0);
  const effectiveDate = date || getTodayDate();
  const effectiveTime = time || getCurrentTime();
  const userId = getActiveUserId() || localStorage.getItem("UserId") || "1";

  // Helper to extract finding value with smart fallback and alias matching
  const resolveFinding = (master) => {
    if (!master) return "";
    const name = String(master.name || "").trim().toLowerCase();
    const id = master.id;

    // 1. Direct name match
    if (findings[master.name] !== undefined && findings[master.name] !== "") {
      return findings[master.name];
    }
    // 2. Direct ID match
    if (findings[id] !== undefined && findings[id] !== "") {
      return findings[id];
    }
    // 3. Direct code match
    if (master.code && findings[master.code] !== undefined && findings[master.code] !== "") {
      return findings[master.code];
    }

    // 4. Smart alias matching across all standard vital signs
    if (name.includes("temp") && (findings["Temp F"] || findings["temp"] || findings["temperature"])) {
      return findings["Temp F"] || findings["temp"] || findings["temperature"];
    }
    if ((name === "hr" || name.includes("pulse") || name.includes("heart")) && (findings["HR"] || findings["hr"] || findings["pulse"])) {
      return findings["HR"] || findings["hr"] || findings["pulse"];
    }
    if ((name === "rr" || name.includes("resp")) && (findings["RR"] || findings["rr"])) {
      return findings["RR"] || findings["rr"];
    }
    if ((name.includes("sys") || name === "systolic") && (findings["Sys BP"] || findings["sysbp"] || findings["sysBp"])) {
      return findings["Sys BP"] || findings["sysbp"] || findings["sysBp"];
    }
    if ((name.includes("dia") || name === "diastolic") && (findings["Dia BP"] || findings["diabp"] || findings["diaBp"])) {
      return findings["Dia BP"] || findings["diabp"] || findings["diaBp"];
    }
    if ((name.includes("rbs") || name.includes("sugar")) && (findings["RBS"] || findings["rbs"] || findings["sugar"])) {
      return findings["RBS"] || findings["rbs"] || findings["sugar"];
    }
    if ((name.includes("spo") || name.includes("o2") || name.includes("oxygen")) && (findings["SpO2"] || findings["spo2"] || findings["spo"])) {
      return findings["SpO2"] || findings["spo2"] || findings["spo"];
    }

    return "";
  };

  // Build the payload array matching newIpdDashboard.js & PatientTreatmentRecordsNew.js
  const payload = vitalsMasterList.map((master) => {
    const findingValue = resolveFinding(master);

    return {
      date: effectiveDate,
      time: effectiveTime,
      finding: String(findingValue || "").trim(),
      vitalMasterId: Number(master.id),
      addmissionId: numericAdmissionId,
      admissionId: numericAdmissionId,
      userId: userId,
      patientId: numericPatientId,
    };
  });

  try {
    const headers = apiHeaders(0);
    const response = await fetch(SAVEVITALS, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        success: false,
        message: `Server returned status ${response.status}`,
      };
    }

    const result = await response.json().catch(() => true);
    return {
      success: true,
      data: result,
      message: "Vitals saved successfully",
    };
  } catch (error) {
    console.error("savePatientVitals error:", error);
    return {
      success: false,
      message: error.message || "Failed to save vitals. Network error.",
    };
  }
};
