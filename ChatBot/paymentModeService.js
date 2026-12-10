import apiHeaders from "../../Services/ApiHeaders";
import {
  ADVREFTRANSCTIONSLIST,
  CHANGEINVOICEPAYMODE,
} from "../../Services/APIENDPOINTS";

/**
 * Payment Mode Service for SmartCare ChatBot
 * Aligned with ViewCreditAccount.js (Patient Credit / Advance Account)
 */

export const PAYMENT_MODES = [
  { value: "Cash", label: "💵 Cash" },
  { value: "UPI", label: "📱 UPI" },
  { value: "D/Card", label: "💳 Debit / Credit Card (D/Card)" },
  { value: "NEFT", label: "🏦 NEFT / Net Banking" },
  { value: "Cheque", label: "📝 Cheque" },
  { value: "prepayment", label: "💰 Pre-Payment" },
];

/**
 * Check if the currently logged-in user has permission to modify payment modes.
 * In ViewCreditAccount.js, this permission is controlled by:
 * ACCESSAUTHDATA.sclyte_disable_change_paymode (from localStorage "MAINACCESS")
 *
 * @returns {boolean} True if user is authorized to change payment mode, false otherwise.
 */
export const checkPaymodeChangeAccess = () => {
  try {
    // 1. Check MAINACCESS in localStorage
    const rawMainAccess = localStorage.getItem("MAINACCESS");
    if (rawMainAccess) {
      try {
        const parsed = JSON.parse(rawMainAccess);
        if (
          parsed &&
          (parsed.sclyte_disable_change_paymode === true ||
            parsed.sclyte_disable_change_paymode === 1 ||
            parsed.sclyte_disable_change_paymode === "true" ||
            parsed.sclyte_disable_change_paymode === "1")
        ) {
          return true;
        }
      } catch (jsonErr) {
        console.warn("checkPaymodeChangeAccess: Failed parsing MAINACCESS", jsonErr);
      }
    }

    // 2. Check ACCESSAUTHDATA in localStorage (fallback key used by some sub-modules)
    const rawAuthData = localStorage.getItem("ACCESSAUTHDATA");
    if (rawAuthData) {
      try {
        const parsed = JSON.parse(rawAuthData);
        if (
          parsed &&
          (parsed.sclyte_disable_change_paymode === true ||
            parsed.sclyte_disable_change_paymode === 1 ||
            parsed.sclyte_disable_change_paymode === "true" ||
            parsed.sclyte_disable_change_paymode === "1")
        ) {
          return true;
        }
      } catch (jsonErr) {
        console.warn("checkPaymodeChangeAccess: Failed parsing ACCESSAUTHDATA", jsonErr);
      }
    }

    // 3. Fallback: SuperAdmin / Admin roles have inherent permission
    const userRole = (localStorage.getItem("UserRole") || "").toLowerCase();
    if (userRole === "superadmin" || userRole === "admin") {
      return true;
    }

    return false;
  } catch (error) {
    console.error("checkPaymodeChangeAccess unexpected error:", error);
    return false;
  }
};

/**
 * Fetch patient receipts and transactions from Credit / Advance Account
 * @param {number|string} clientId - Patient Client ID / Patient ID
 * @returns {Promise<Array>} List of transaction objects
 */
export const fetchPatientTransactions = async (clientId) => {
  const numericId = Number(clientId || 0);
  if (!numericId && typeof clientId !== "string") {
    console.warn("fetchPatientTransactions: Invalid clientId provided:", clientId);
    return [];
  }

  try {
    const myHeaders = apiHeaders(numericId);
    const requestOptions = {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    };

    const response = await fetch(ADVREFTRANSCTIONSLIST + numericId, requestOptions);
    if (!response.ok) {
      console.warn("fetchPatientTransactions HTTP error:", response.status);
      return [];
    }

    const result = await response.json();
    const rawList = Array.isArray(result)
      ? result
      : Array.isArray(result?.data)
      ? result.data
      : [];

    return rawList.map((item) => ({
      id: Number(item.id || 0),
      datetime: item.datetime || item.date || item.created_at || "",
      credit: Number(item.credit || 0),
      debit: Number(item.debit || 0),
      balance: Number(item.balance || 0),
      payment_mode: item.payment_mode || item.paymentmode || "Cash",
      isCancel: Boolean(item.isCancel || item.iscancel || item.is_cancel),
      reason: item.reason || "",
      advance_from: item.advance_from || "Hospital",
      isrefund: Number(item.isrefund || 0),
      pharmacybillno: item.pharmacybillno || "",
      payee: item.payee || "Client",
    }));
  } catch (error) {
    console.error("fetchPatientTransactions network/parse error:", error);
    return [];
  }
};

/**
 * Update transaction payment mode in SmartCare Credit Account
 * @param {Object} params
 * @param {number|string} params.transactionId - Transaction ID to update
 * @param {string} params.paymentMode - New payment mode ("Cash", "UPI", "D/Card", etc.)
 * @returns {Promise<{ success: boolean, message: string, data?: any }>}
 */
export const updateTransactionPaymentMode = async ({
  transactionId,
  paymentMode,
}) => {
  const numericId = Number(transactionId || 0);
  const cleanMode = String(paymentMode || "").trim();

  if (!numericId) {
    return {
      success: false,
      message: "Invalid transaction ID provided.",
    };
  }

  if (!cleanMode) {
    return {
      success: false,
      message: "Payment mode cannot be empty.",
    };
  }

  try {
    const myHeaders = apiHeaders(0);
    const body = JSON.stringify({
      id: numericId,
      paymentmode: cleanMode,
    });

    const response = await fetch(CHANGEINVOICEPAYMODE, {
      method: "POST",
      headers: myHeaders,
      body,
    });

    if (!response.ok) {
      return {
        success: false,
        message: `Server returned HTTP ${response.status} ${response.statusText}`,
      };
    }

    const data = await response.json().catch(() => true);
    return {
      success: true,
      message: "Paymode updated successfully!",
      data,
    };
  } catch (error) {
    console.error("updateTransactionPaymentMode error:", error);
    return {
      success: false,
      message: error?.message || "Failed to update payment mode due to a network error.",
    };
  }
};
