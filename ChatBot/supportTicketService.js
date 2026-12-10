import apiHeaders from "../../Services/ApiHeaders";
import {
  CREATESUPPORTTICKET,
  SUPPORT_MODULE_LIST,
} from "../../Services/APIENDPOINTS";

/**
 * Support Ticket Service for SmartCare ChatBot
 * Aligned 100% with SupportPage.js field names, validation, and payload schema.
 */

export const QUERY_TYPES = [
  "Access Request",
  "Billing Issue",
  "Data Correction Issue",
  "Feature Request",
  "General Query",
  "Network Issue",
  "Password Request",
  "Software Issue",
  "Other",
];

export const PRIORITY_MAP = {
  "Software Issue": "HIGH",
  "Hardware Issue": "HIGH",
  "Network Issue": "HIGH",
  "Access Request": "MEDIUM",
  "Feature Request": "LOW",
  "General Query": "LOW",
  Other: "MEDIUM",
};

export const DEFAULT_SUPPORT_MODULES = [
  "OPD",
  "IPD",
  "Pharmacy",
  "Billing",
  "EMR",
  "Investigation",
  "OT Management",
  "Panchkarma",
  "Settings / Masters",
  "General / Other",
];

/**
 * Fetch available modules for support ticket matching SupportPage.js lines 235-253
 */
export const fetchSupportModules = async () => {
  try {
    const headers = apiHeaders();
    const response = await fetch(SUPPORT_MODULE_LIST, {
      method: "GET",
      headers: {
        ...headers,
        clinicid: localStorage.getItem("ClinicId") || "",
      },
    });

    if (!response.ok) {
      console.warn("SUPPORT_MODULE_LIST returned status:", response.status);
      return DEFAULT_SUPPORT_MODULES.map((name, idx) => ({ moduleId: idx + 1, moduleName: name }));
    }

    const data = await response.json();
    const list = Array.isArray(data) ? data : data.data || [];
    if (list.length > 0) {
      return list;
    }
    return DEFAULT_SUPPORT_MODULES.map((name, idx) => ({ moduleId: idx + 1, moduleName: name }));
  } catch (err) {
    console.error("fetchSupportModules error:", err);
    return DEFAULT_SUPPORT_MODULES.map((name, idx) => ({ moduleId: idx + 1, moduleName: name }));
  }
};

/**
 * Create Support Ticket matching SupportPage.js lines 172-230
 * @param {Object} form - { queryType, module, alternateMobile, comment }
 * @param {File|null} file - Optional file attachment
 */
export const createSupportTicket = async (form, file = null) => {
  try {
    const userId = localStorage.getItem("UserId") || "";
    const clinicId = localStorage.getItem("ClinicId") || "";

    const queryType = form.queryType || "Other";
    const cleanComment = (form.comment || form.description || "").trim().slice(0, 250);
    const rawMobile =
      form.alternateMobile ||
      localStorage.getItem("MobileNumber") ||
      localStorage.getItem("UserMobile") ||
      "";
    const cleanMobile = String(rawMobile).replace(/\D/g, "").slice(-10);
    const priority = form.priority || PRIORITY_MAP[queryType] || "MEDIUM";

    if (!cleanComment) {
      return { success: false, message: "Please provide a description/comment for the issue." };
    }

    if (cleanMobile && cleanMobile.length !== 10) {
      return { success: false, message: "Mobile number must be exactly 10 digits." };
    }

    // Exact payload schema matching SupportPage.js lines 180-188 + AI_AGENT FOR WEB type
    const ticketPayload = {
      queryType,
      description: cleanComment,
      priority,
      userid: userId,
      clinicid: clinicId,
      type: "AI_AGENT",
      ...(cleanMobile && { mobileNumber: cleanMobile }),
      ...(form.module && { modules: form.module }),
    };

    const formData = new FormData();
    formData.append("ticket", JSON.stringify(ticketPayload));

    if (file) {
      formData.append("file", file, file.name);
    }

    const headers = apiHeaders();
    delete headers["Content-Type"];

    const response = await fetch(CREATESUPPORTTICKET, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const errMsg = errData?.message || errData?.error || `Server error: ${response.status}`;
      return { success: false, message: errMsg };
    }

    const resData = await response.json().catch(() => ({}));
    return {
      success: true,
      data: resData,
      ticketPayload,
      message: resData?.message || "Support ticket created successfully!",
    };
  } catch (err) {
    console.error("createSupportTicket error:", err);
    return {
      success: false,
      message: err.message || "Something went wrong while creating support ticket.",
    };
  }
};
