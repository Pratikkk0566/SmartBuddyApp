import {
  SEND_MOBILE_OTP,
  VERIFY_MOBILE_OTP,
  UPDATEPASSWORD,
} from "../../Services/APIENDPOINTS";

/**
 * Password & Account Recovery Service for SmartCare ChatBot
 * Aligned 100% with ForgotPasswordModal.js and backend passwordupdate endpoints.
 */

const getHeaders = () => {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    zoneid: localStorage.getItem("ZONEID") || "Asia/Kolkata",
  };
};

/**
 * Validate password requirements matching ForgotPasswordModal.js
 * 8-12 characters, at least 1 lowercase, 1 uppercase, 1 digit, 1 special character.
 */
export const validatePasswordFormat = (password) => {
  const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_])[A-Za-z\d\W_]{8,12}$/;
  return regex.test(password || "");
};

/**
 * Step 1: Send Mobile OTP for Password Reset
 * Aligned with ForgotPasswordModal.js lines 200-240
 */
export const sendPasswordResetOtp = async ({ userId, mobile }) => {
  try {
    const cleanMobile = String(mobile || "").replace(/\D/g, "").slice(-10);
    const cleanUserId = String(userId || "").trim();

    if (!cleanUserId) {
      return { success: false, message: "User ID is required." };
    }
    if (cleanMobile.length !== 10) {
      return { success: false, message: "A valid 10-digit mobile number is required." };
    }

    const response = await fetch(SEND_MOBILE_OTP, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        mobile: cleanMobile,
        userId: cleanUserId,
      }),
    });

    if (!response.ok) {
      let errMsg = `Server returned HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson.message || errJson.error || errJson.msg || errMsg;
      } catch (_) {}
      return { success: false, message: errMsg };
    }

    const result = await response.json();
    if (result?.status_code === 200 || result?.status === 200) {
      return {
        success: true,
        message: result.message || "OTP sent successfully to your mobile number.",
      };
    }

    return {
      success: false,
      message: result?.message || result?.error || "Could not send OTP. Please verify your User ID and Mobile Number.",
    };
  } catch (err) {
    console.error("sendPasswordResetOtp error:", err);
    return {
      success: false,
      message: err.message || "Network error while sending OTP. Please try again.",
    };
  }
};

/**
 * Step 2: Verify Mobile OTP
 * Aligned with ForgotPasswordModal.js lines 280-320
 */
export const verifyPasswordResetOtp = async ({ userOtp, userId, mobile }) => {
  try {
    const cleanOtp = String(userOtp || "").trim();
    const cleanUserId = String(userId || "").trim();
    const cleanMobile = String(mobile || "").replace(/\D/g, "").slice(-10);

    if (!cleanOtp) {
      return { success: false, message: "Please enter the OTP received on your mobile." };
    }

    const response = await fetch(VERIFY_MOBILE_OTP, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        userOtp: cleanOtp,
        userId: cleanUserId,
        mobile: cleanMobile,
      }),
    });

    if (!response.ok) {
      let errMsg = `Server returned HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson.message || errJson.error || errJson.msg || errMsg;
      } catch (_) {}
      return { success: false, message: errMsg };
    }

    const result = await response.json();
    if (result?.status_code === 200 || result?.status === 200) {
      return {
        success: true,
        message: result.message || "OTP verified successfully!",
      };
    }

    return {
      success: false,
      message: result?.message || result?.error || "Invalid OTP. Please check and re-enter.",
    };
  } catch (err) {
    console.error("verifyPasswordResetOtp error:", err);
    return {
      success: false,
      message: err.message || "Network error while verifying OTP.",
    };
  }
};

/**
 * Step 3: Update Account Password
 * Aligned with ForgotPasswordModal.js lines 375-410
 */
export const updateAccountPassword = async ({ password, mobile, userId }) => {
  try {
    const cleanPassword = String(password || "").trim();
    const cleanUserId = String(userId || "").trim();
    const cleanMobile = String(mobile || "").replace(/\D/g, "").slice(-10);

    if (!validatePasswordFormat(cleanPassword)) {
      return {
        success: false,
        message:
          "Password must contain at least 1 lowercase letter, 1 uppercase letter, 1 number, 1 special character, and be 8-12 characters long.",
      };
    }

    const response = await fetch(UPDATEPASSWORD, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        password: cleanPassword,
        mobile: cleanMobile,
        userId: cleanUserId,
      }),
    });

    if (!response.ok) {
      let errMsg = `Server returned HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        errMsg = errJson.message || errJson.error || errJson.msg || errMsg;
      } catch (_) {}
      return { success: false, message: errMsg };
    }

    const result = await response.json();
    if (result?.status_code === 200 || result?.status === 200) {
      return {
        success: true,
        message: result.message || "Password updated successfully!",
      };
    }

    return {
      success: false,
      message: result?.message || result?.error || "Could not update password. Please try again.",
    };
  } catch (err) {
    console.error("updateAccountPassword error:", err);
    return {
      success: false,
      message: err.message || "Network error while updating password.",
    };
  }
};
