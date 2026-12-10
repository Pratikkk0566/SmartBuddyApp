import apiHeaders from "../../Services/ApiHeaders";
import {
  OTROOMLIST,
  PROCEDURENAMELIST,
  SURGEONNAMELIST,
  ASSISTINGSURGEONLIST,
  ANESTHISIALOGIESTLIST,
  DEPARTMENTNAMELIST,
  SAVEOTRECORD,
  CHECKOTSLOT,
  OTAVAILABLESLOT,
} from "../../Services/APIENDPOINTS";

/**
 * OT (Operation Theatre) Booking Service for SmartCare ChatBot
 * Aligned with IpdDashboard.js (SAVEOTRECORD, OTROOMLIST/0, etc.)
 */

/**
 * Check if the currently logged-in user has permission to book OT.
 * Governed by ACCESSAUTHDATA.sclyte_hide_otoption, MAINACCESS, and User Roles.
 *
 * @returns {boolean} True if authorized to book OT, false otherwise.
 */
export const checkOtBookingAccess = () => {
  try {
    const role = (localStorage.getItem("Role") || "").toLowerCase();
    const userGroup = (localStorage.getItem("userGroup") || "").toLowerCase();
    if (
      role === "admin" ||
      role === "superadmin" ||
      userGroup === "admin" ||
      userGroup === "superadmin"
    ) {
      return true;
    }

    const rawAuthData = localStorage.getItem("ACCESSAUTHDATA");
    if (rawAuthData) {
      try {
        const parsed = JSON.parse(rawAuthData);
        if (parsed) {
          if (
            parsed.sclyte_hide_otoption === true ||
            parsed.sclyte_hide_otoption === 1 ||
            parsed.sclyte_hide_otoption === "true" ||
            parsed.sclyte_hide_otoption === "1"
          ) {
            return false;
          }
        }
      } catch (authErr) {
        console.warn("checkOtBookingAccess: Error parsing ACCESSAUTHDATA", authErr);
      }
    }

    const rawMainAccess = localStorage.getItem("MAINACCESS");
    if (rawMainAccess) {
      try {
        const parsed = JSON.parse(rawMainAccess);
        if (parsed) {
          if (
            parsed.sclyte_hide_otoption === true ||
            parsed.sclyte_hide_otoption === 1 ||
            parsed.sclyte_hide_otoption === "true"
          ) {
            return false;
          }
          if (
            parsed.client_ot === true ||
            parsed.client_ot === 1 ||
            parsed.book_ot === true ||
            parsed.ot === true
          ) {
            return true;
          }
        }
      } catch (mainErr) {
        console.warn("checkOtBookingAccess: Error parsing MAINACCESS", mainErr);
      }
    }

    return true;
  } catch (err) {
    console.error("checkOtBookingAccess error:", err);
    return true;
  }
};

/**
 * Fetch available OT Rooms (flag = 0)
 */
export const fetchOtRooms = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${OTROOMLIST}/0`, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtRooms error:", error);
    return [];
  }
};

/**
 * Fetch OT Departments
 */
export const fetchOtDepartments = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(DEPARTMENTNAMELIST, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtDepartments error:", error);
    return [];
  }
};

/**
 * Fetch OT Procedures (flag = 0)
 * @param {number|string} departmentId
 */
export const fetchOtProcedures = async (departmentId = 0) => {
  try {
    const deptId = departmentId || 0;
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${PROCEDURENAMELIST}${deptId}/0`, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtProcedures error:", error);
    return [];
  }
};

/**
 * Fetch OT Surgeons (flag = 0)
 */
export const fetchOtSurgeons = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${SURGEONNAMELIST}/0`, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtSurgeons error:", error);
    return [];
  }
};

/**
 * Fetch OT Assisting Surgeons (flag = 0)
 */
export const fetchOtAssistingSurgeons = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${ASSISTINGSURGEONLIST}/0`, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtAssistingSurgeons error:", error);
    return [];
  }
};

/**
 * Fetch OT Anesthesiologists (flag = 0)
 */
export const fetchOtAnesthesiologists = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${ANESTHISIALOGIESTLIST}/0`, {
      method: "GET",
      headers: myHeaders,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return Array.isArray(result.data) ? result.data : [];
  } catch (error) {
    console.error("fetchOtAnesthesiologists error:", error);
    return [];
  }
};

/**
 * Fetch available slots for an OT Room on a specific date
 * @param {string} otDate - YYYY-MM-DD
 * @param {number|string} otRoomId
 */
export const fetchOtAvailableSlots = async (otDate, otRoomId) => {
  try {
    const myHeaders = apiHeaders(0);
    const raw = JSON.stringify({
      otDate: otDate,
      otRoomId: otRoomId,
    });
    const response = await fetch(OTAVAILABLESLOT, {
      method: "POST",
      headers: myHeaders,
      body: raw,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    const dataList = Array.isArray(result.data) ? result.data : [];
    return dataList.map((time, idx) => ({
      timeKey: idx,
      time: time,
    }));
  } catch (error) {
    console.error("fetchOtAvailableSlots error:", error);
    return [];
  }
};

/**
 * Calculate End Time based on Start Time (HH:MM) and duration in minutes
 * Matching IpdDashboard.js calculation logic
 */
export const calculateEndTime = (startTime, durationMinutes) => {
  if (!startTime) return "00:00";
  const durationMin = Number.parseInt(durationMinutes, 10) || 30;
  const durHours = Math.floor(durationMin / 60);
  const durMins = durationMin % 60;
  const durationStr = `${String(durHours).padStart(2, "0")}:${String(durMins).padStart(2, "0")}`;

  const times = [startTime, durationStr];
  const check = (n) => (n < 10 ? "0" : "") + n;
  let hour = 0;
  let minute = 0;
  for (const time of times) {
    const splited = time.split(":");
    hour += Number.parseInt(splited[0], 10) || 0;
    minute += Number.parseInt(splited[1], 10) || 0;
  }
  const calculatedMinutes = Number.parseInt(minute % 60, 10);
  const calculatedHours = hour + Math.floor(minute / 60);
  let endtime = check(calculatedHours) + ":" + check(calculatedMinutes);

  if (endtime === "24:00") {
    endtime = "00:00";
  } else if (endtime === "24:30") {
    endtime = "00:30";
  }

  const endTimeStr = endtime.split(":");
  const endTimeSpit = Number.parseInt(endTimeStr[0], 10);
  const endTimeSpitMin = endTimeStr[1];
  if (endTimeSpit > 24) {
    const timeDiff = (endTimeSpit - 24).toString();
    const timeDiffStr = ("0" + timeDiff).substr(-2);
    endtime = timeDiffStr + ":" + endTimeSpitMin;
  }
  return endtime;
};

/**
 * Check if the OT slot is available
 */
export const checkOtSlotAvailability = async ({
  startTime,
  endTime,
  otDuration,
  otDate,
  otRoomId,
}) => {
  try {
    const myHeaders = apiHeaders(0);
    const raw = JSON.stringify({
      startTime: startTime,
      endTime: endTime,
      otDuration: Number(otDuration) || 0,
      otDate: otDate,
      otRoomId: otRoomId,
    });
    const response = await fetch(CHECKOTSLOT, {
      method: "POST",
      headers: myHeaders,
      body: raw,
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const result = await response.json();
    return result.data !== false;
  } catch (error) {
    console.error("checkOtSlotAvailability error:", error);
    return true;
  }
};

/**
 * Book OT Record
 * 100% identical payload schema to IpdDashboard.js SAVEOTRECORD
 */
export const bookOtSchedule = async (bookingData) => {
  try {
    const myHeaders = apiHeaders(0);
    const selectedDate = new Date();

    const otDate = bookingData.otDate; // YYYY-MM-DD
    const currentDate = new Date();
    const tempTime = currentDate.toLocaleString("en-GB", { hour12: false });
    const timeParts = tempTime.split(", ");
    const currentTime = timeParts[1] || "12:00:00";
    const otBookedtTime = `${otDate} ${currentTime}`;

    const raw = JSON.stringify({
      patientId: bookingData.patientId,
      otCategory: bookingData.otCategory || "planned",
      chargeId: bookingData.procedureId,
      chargeTypeId: 0,
      ipdNo: bookingData.ipdNo || 0,
      startTime: bookingData.startTime || null,
      endTime: bookingData.endTime || null,
      otDuration: bookingData.otDuration || null,
      diaryuserId: 0,
      branchId: bookingData.branchId || localStorage.getItem("branch_id"),
      location: 1,
      otDate: otDate,
      otBookedtTime: otBookedtTime,
      otScheduleTime: null,
      bookedByUserid:
        localStorage.getItem("USERNUMERICID") ||
        localStorage.getItem("UserId"),
      scheduleByUserId: "",
      otRoomId: bookingData.otRoomId,
      modifiedDatetime: null,
      status: 0,
      isOtCancel: 0,
      anesthesiaId: bookingData.anesthesiaId || 0,
      assistingSurgeonList: Array.isArray(bookingData.assistingSurgeonList)
        ? bookingData.assistingSurgeonList
        : [],
      otNotes: bookingData.otNotes || "",
      departmentId: bookingData.departmentId || 0,
      otTokenNo: bookingData.otTokenNo || "",
      bookingType: "OT",
      year: selectedDate.getFullYear(),
      otProceduresList: [
        {
          procedureId: bookingData.procedureId,
          procedureName: bookingData.procedureName,
        },
      ],
    });

    const response = await fetch(SAVEOTRECORD, {
      method: "POST",
      headers: myHeaders,
      body: raw,
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const result = await response.json();
    return {
      success: result.status_code === 200 || result.status === 200,
      data: result.data,
      message: result.message || "OT Book Successfully...!",
      raw: result,
    };
  } catch (error) {
    console.error("bookOtSchedule error:", error);
    return {
      success: false,
      message: error.message || "Failed to book OT schedule",
    };
  }
};
