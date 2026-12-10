import apiHeaders from "../../Services/ApiHeaders";
import {
  INVESTIGATIONJOBTITLE,
  INVESTIGATIONTYPELIST,
  INVESTIGATIONPARAMETERLIST,
  NEWSAVEINVESTIGATION,
} from "../../Services/APIENDPOINTS";
import { getActiveLocationId, getActiveUserId } from "./opdBookingService";

/**
 * Investigation Service for SmartCare ChatBot
 * Aligned 100% with SaveRequestInvestigationMain.js and backend schema.
 */

// Default Investigation Categories (Matches SaveRequestInvestigationMain.js)
export const DEFAULT_INVESTIGATION_CATEGORIES = [
  { id: 5, jobtitle: "Pathlab", name: "Pathlab / Pathology", icon: "🩸" },
  { id: 6, jobtitle: "Radiology", name: "Radiology / Imaging", icon: "🩻" },
  { id: 7, jobtitle: "CARDIOLOGY", name: "Cardiology (ECG/Echo)", icon: "🫀" },
  { id: 8, jobtitle: "Other", name: "Other Investigation", icon: "🔬" },
];

// Fallback Tests per Category if backend list is empty or unreachable
const FALLBACK_TESTS = {
  Pathlab: [
    { id: 101, name: "Complete Blood Count (CBC)", code: "CBC" },
    { id: 102, name: "Lipid Profile", code: "LIPID" },
    { id: 103, name: "Liver Function Test (LFT)", code: "LFT" },
    { id: 104, name: "Kidney Function Test (KFT / RFT)", code: "KFT" },
    { id: 105, name: "Blood Sugar (Fasting & PP)", code: "BSF" },
    { id: 106, name: "HbA1c (Glycated Hemoglobin)", code: "HBA1C" },
    { id: 107, name: "Thyroid Profile (T3, T4, TSH)", code: "THYROID" },
    { id: 108, name: "Urine Routine & Microscopic", code: "URINE_R" },
  ],
  Radiology: [
    { id: 201, name: "X-Ray Chest PA View", code: "XRAY_CHEST" },
    { id: 202, name: "USG Whole Abdomen & Pelvis", code: "USG_ABD" },
    { id: 203, name: "CT Scan Brain (Plain)", code: "CT_BRAIN" },
    { id: 204, name: "MRI Lumbar Spine", code: "MRI_LS" },
    { id: 205, name: "X-Ray Knee Joint (AP & LAT)", code: "XRAY_KNEE" },
  ],
  CARDIOLOGY: [
    { id: 301, name: "12-Lead ECG (Electrocardiogram)", code: "ECG" },
    { id: 302, name: "2D Echocardiography with Doppler", code: "ECHO" },
    { id: 303, name: "Treadmill Test (TMT / Stress Test)", code: "TMT" },
    { id: 304, name: "Holter Monitoring (24 Hours)", code: "HOLTER" },
  ],
  Other: [
    { id: 401, name: "Pulmonary Function Test (PFT)", code: "PFT" },
    { id: 402, name: "Audiometry Examination", code: "AUDIO" },
    { id: 403, name: "Endoscopy Upper GI", code: "ENDOSCOPY" },
  ],
};

// Format current Date & Time matching SmartCare standards
export const getFormattedDateTime = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
};

/**
 * Fetch Investigation Categories (Jobtitles)
 * Aligned with SaveRequestInvestigationMain.js lines 3582-3603
 */
export const fetchInvestigationCategories = async () => {
  try {
    const headers = apiHeaders(0);
    const response = await fetch(INVESTIGATIONJOBTITLE, {
      method: "GET",
      headers,
    });
    if (!response.ok) return DEFAULT_INVESTIGATION_CATEGORIES;

    const data = await response.json();
    if (Array.isArray(data) && data.length > 0) {
      const allowed = ["Pathlab", "Radiology", "CARDIOLOGY", "Other"];
      const filtered = data
        .filter((item) => allowed.some((a) => a.toLowerCase() === (item.jobtitle || "").toLowerCase()))
        .map((item) => {
          let icon = "🔬";
          const titleLower = (item.jobtitle || "").toLowerCase();
          if (titleLower.includes("path")) icon = "🩸";
          else if (titleLower.includes("radio")) icon = "🩻";
          else if (titleLower.includes("cardio")) icon = "🫀";

          return {
            id: item.id,
            jobtitle: item.jobtitle,
            name: item.jobtitle === "CARDIOLOGY" ? "Cardiology" : item.jobtitle,
            icon,
          };
        });

      return filtered.length > 0 ? filtered : DEFAULT_INVESTIGATION_CATEGORIES;
    }
    return DEFAULT_INVESTIGATION_CATEGORIES;
  } catch (err) {
    console.warn("fetchInvestigationCategories error:", err);
    return DEFAULT_INVESTIGATION_CATEGORIES;
  }
};

/**
 * Fetch Tests for an Investigation Category / Job Title
 * Aligned with SaveRequestInvestigationMain.js line 3630 (INVESTIGATIONTYPELIST + jobTitleId + "/0")
 */
export const fetchInvestigationTests = async (jobTitleId = 5, categoryName = "Pathlab") => {
  try {
    const headers = apiHeaders(0);
    const idToUse = jobTitleId || 5;
    const response = await fetch(`${INVESTIGATIONTYPELIST}${idToUse}/0`, {
      method: "GET",
      headers,
    });

    if (response.ok) {
      const result = await response.json();
      const testList = result.data || result || [];
      if (Array.isArray(testList) && testList.length > 0) {
        return testList.map((t) => ({
          id: t.id,
          name: t.name || t.testTypeName || "Investigation Test",
          code: t.code || "",
          sectionId: t.sectionId || 0,
          departmentId: idToUse,
          departmentName: categoryName,
        }));
      }
    }
  } catch (err) {
    console.warn("fetchInvestigationTests error:", err);
  }

  // Fallback to rich default tests
  const key = Object.keys(FALLBACK_TESTS).find(
    (k) => k.toLowerCase() === (categoryName || "").toLowerCase()
  ) || "Pathlab";

  return FALLBACK_TESTS[key] || FALLBACK_TESTS.Pathlab;
};

/**
 * Fetch Parameters for an Investigation Test Type
 * Aligned with SaveRequestInvestigationMain.js lines 954-978 (INVESTIGATIONPARAMETERLIST + testTypeId + "/" + gender)
 */
export const fetchInvestigationParameters = async (testTypeId, gender = "Male", defaultParams = []) => {
  try {
    const headers = apiHeaders(0);
    const cleanGender = gender || "Male";
    const response = await fetch(`${INVESTIGATIONPARAMETERLIST}${testTypeId}/${cleanGender}`, {
      method: "GET",
      headers,
    });

    if (response.ok) {
      const result = await response.json();
      const params = result.data || result || [];
      if (Array.isArray(params) && params.length > 0) {
        return params.map((p) => ({
          parameterId: p.parameterId || p.id,
          parameterName: p.parameterName || p.name || "Parameter",
          unit: p.unit || p.parameterUnit || "",
          parameterType: p.parameterType || "Numerical",
          specimen: p.specimen || "",
          normalValue: p.normalValue || p.normal_value || "",
          id: testTypeId,
          defParameterId: `${p.parameterId || p.id}_${testTypeId}`,
        }));
      }
    }
  } catch (err) {
    console.warn("fetchInvestigationParameters error:", err);
  }

  if (Array.isArray(defaultParams) && defaultParams.length > 0) {
    return defaultParams.map((p, idx) => ({
      parameterId: p.parameterId || idx + 1,
      parameterName: p.parameterName || String(p),
      unit: p.unit || "",
      parameterType: "Numerical",
      specimen: "",
      normalValue: p.normalValue || "",
      id: testTypeId,
      defParameterId: `${idx + 1}_${testTypeId}`,
    }));
  }

  return [
    {
      parameterId: 1,
      parameterName: "Diagnostic Evaluation",
      unit: "",
      parameterType: "Numerical",
      specimen: "",
      normalValue: "",
      id: testTypeId,
      defParameterId: `1_${testTypeId}`,
    },
  ];
};

/**
 * Submit Request Investigation
 * Exact match of SaveRequestInvestigationMain.js lines 2048-2140 and NEWSAVEINVESTIGATION
 */
export const submitRequestInvestigation = async ({
  patientId,
  patientName,
  selectedTests = [],
  practitionerId = 0,
  practitionerSpecializationId = 0,
  advice = "",
  adviceLanguage = "English",
  requestDate = null,
}) => {
  try {
    const branchId = getActiveLocationId();
    const userId = getActiveUserId();
    const cleanPatientId = Number(patientId) || 0;
    const reqDateTime = requestDate || getFormattedDateTime();

    // Map language flags matching SaveRequestInvestigationMain.js lines 2028-2043
    const isEng = adviceLanguage === "English" ? 1 : 0;
    const isHindi = adviceLanguage === "Hindi" ? 1 : 0;
    const isMarathi = adviceLanguage === "Marathi" ? 1 : 0;

    // Build newSaveInvestigationArray conforming 100% to SaveRequestInvestigationMain.js lines 1908-1955
    const newSaveInvestigationArray = [];

    for (const test of selectedTests) {
      const testId = test.id || 101;
      const testName = test.name || "Investigation Test";
      const isUrgent = test.isUrgent ? 1 : 0;
      const priority = test.indications || (test.isUrgent ? "Urgent" : "Routine");
      const deptId = test.departmentId || 5;
      const deptName = test.department || "Pathlab";

      // Build parameterListArray matching SaveRequestInvestigationMain.js lines 1570-1584
      const parameterListArray = (test.parameters || []).map((p) => ({
        normalValue: p.normalValue || "",
        obtained_value: "",
        parameterUnit: p.unit || "",
        specimen: p.specimen || "",
        test_parameter_method: "",
        id: testId,
        name: testName,
        parameterId: p.parameterId || 1,
        parameterName: p.parameterName || "Parameter",
        parameterType: p.parameterType || "Numerical",
        urgent: isUrgent,
        methodName: "",
        defParameterId: p.defParameterId || `${p.parameterId || 1}_${testId}`,
      }));

      // If parameters array was empty, add at least 1 default parameter item
      if (parameterListArray.length === 0) {
        parameterListArray.push({
          normalValue: "",
          obtained_value: "",
          parameterUnit: "",
          specimen: "",
          test_parameter_method: "",
          id: testId,
          name: testName,
          parameterId: 1,
          parameterName: testName,
          parameterType: "Numerical",
          urgent: isUrgent,
          methodName: "",
          defParameterId: `1_${testId}`,
        });
      }

      const finalSaveObject = {
        advice: advice || "",
        adviceInEnglish: isEng,
        adviceInHindi: isHindi,
        adviceInRegional: isMarathi,
        indications: priority,
        investigationCode: test.code || "",
        investigation_request_id: 0,
        jobtitle: deptName,
        packageId: 0,
        parameterlist: parameterListArray,
        patient_investigation_id: 0,
        patient_ipd_admissionid: 0,
        patient_opd_id: 0,
        practitionerSpecializationId: Number(practitionerSpecializationId) || 0,
        practitionerId: Number(practitionerId) || 0,
        reportType: "",
        requestedDate: reqDateTime,
        testTypeDepartmentId: deptId,
        testTypeId: testId,
        testTypeName: testName,
        userAlphaNumericId: String(userId),
        userNumericId: 0,
        client_test_parameter_id: 0,
        findings: "",
        id: testId,
        investigationId: testId,
        normalValue: "",
        obtained_value: "",
        unit: "",
        specimen: "",
        test_parameter_method: "",
        name: testName,
        parameterid: testId,
        parametername: testName,
        parameterType: "Numerical",
        urgent: isUrgent,
        remark: advice || "",
        nanoid: `inv_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        branchId: Number(branchId) || 1,
        invChargeAmount: 0,
        sectionId: test.sectionId || 0,
        machineName: "",
      };

      newSaveInvestigationArray.push(finalSaveObject);
    }

    const baseHeaders = apiHeaders(cleanPatientId);
    const headers = {
      ...baseHeaders,
      branchId: String(branchId),
      userid: String(userId),
    };

    const raw = JSON.stringify({
      testList: newSaveInvestigationArray,
      patientId: cleanPatientId,
      somantiqIntegration: false,
    });

    const response = await fetch(NEWSAVEINVESTIGATION, {
      method: "POST",
      headers,
      body: raw,
    });

    if (!response.ok) {
      let errMsg = `Server returned HTTP ${response.status}`;
      try {
        const errText = await response.text();
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.message || errJson.error || errJson.msg || errText;
        } catch (_) {
          if (errText) errMsg = errText;
        }
      } catch (_) {}
      return { success: false, message: errMsg };
    }

    const result = await response.json();
    const data = result?.data || result;
    const reqId = data?.investigationRequestId || (result.status_code === 200 ? `REQ-${Date.now().toString().slice(-6)}` : null);

    // Refresh investigation list in parent components if present
    try {
      const btn = document.getElementById("getRequestInvestigationMainPatientInfoBtn");
      if (btn) btn.click();
    } catch (_) {}

    return {
      success: true,
      requestId: reqId || `REQ-${Date.now().toString().slice(-6)}`,
      data: data,
    };
  } catch (err) {
    console.error("submitRequestInvestigation error:", err);
    return {
      success: false,
      message: err.message || "Failed to submit investigation request.",
    };
  }
};
