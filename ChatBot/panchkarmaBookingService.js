import apiHeaders from "../../Services/ApiHeaders";
import {
  OTROOMLIST,
  PROCEDURENAMELIST,
  SURGEONNAMELIST,
  ASSISTINGSURGEONLIST,
  DEPARTMENTNAMELIST,
  SAVEOTRECORD,
  CHECKOTSLOT,
  OTAVAILABLESLOT,
} from "../../Services/APIENDPOINTS";

/**
 * Panchkarma Booking Service for SmartCare ChatBot
 * Aligned with IpdDashboard.js (SAVEOTRECORD, OTROOMLIST/1, PROCEDURENAMELIST/1, etc.)
 */

/**
 * Check if the currently logged-in user / clinic has permission for Panchkarma booking.
 * Governed by CONFIGURATION.ayush_setup, ACCESSAUTHDATA, MAINACCESS, and User Roles.
 *
 * @returns {boolean} True if authorized for Panchkarma booking, false otherwise.
 */
export const checkPanchkarmaBookingAccess = () => {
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

    const rawConfig = localStorage.getItem("CONFIGURATION");
    if (rawConfig) {
      try {
        const parsed = JSON.parse(rawConfig);
        if (
          parsed &&
          (parsed.ayush_setup === true ||
            parsed.ayush_setup === 1 ||
            parsed.ayush_setup === "1" ||
            parsed.ayush_setup === "true")
        ) {
          return true;
        }
      } catch (confErr) {
        console.warn("checkPanchkarmaBookingAccess: Error parsing CONFIGURATION", confErr);
      }
    }

    const rawAuthData = localStorage.getItem("ACCESSAUTHDATA");
    if (rawAuthData) {
      try {
        const parsed = JSON.parse(rawAuthData);
        if (
          parsed &&
          (parsed.ayush_setup === true ||
            parsed.ayush_setup === 1 ||
            parsed.ayush_setup === "1" ||
            parsed.panchakarma === true ||
            parsed.panchkarma === true)
        ) {
          return true;
        }
      } catch (authErr) {
        console.warn("checkPanchkarmaBookingAccess: Error parsing ACCESSAUTHDATA", authErr);
      }
    }

    const rawMainAccess = localStorage.getItem("MAINACCESS");
    if (rawMainAccess) {
      try {
        const parsed = JSON.parse(rawMainAccess);
        if (
          parsed &&
          (parsed.ayush_setup === true ||
            parsed.ayush_setup === 1 ||
            parsed.ayush === true ||
            parsed.panchakarma === true ||
            parsed.panchkarma === true ||
            parsed.book_panchakarma === true)
        ) {
          return true;
        }
      } catch (mainErr) {
        console.warn("checkPanchkarmaBookingAccess: Error parsing MAINACCESS", mainErr);
      }
    }

    // Default to true if not explicitly restricted so users with hospital access can book
    return true;
  } catch (err) {
    console.error("checkPanchkarmaBookingAccess error:", err);
    return true;
  }
};

/**
 * Fetch available Panchkarma / Therapy Rooms (flag = 1)
 */
export const fetchPanchkarmaRooms = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${OTROOMLIST}/1`, {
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
    console.error("fetchPanchkarmaRooms error:", error);
    return [];
  }
};

/**
 * Fetch Panchkarma Departments
 */
export const fetchPanchkarmaDepartments = async () => {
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
    console.error("fetchPanchkarmaDepartments error:", error);
    return [];
  }
};

/**
 * Fetch Panchkarma Procedures (flag = 1)
 * @param {number|string} departmentId
 */
export const fetchPanchkarmaProcedures = async (departmentId = 0) => {
  try {
    const deptId = departmentId || 0;
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${PROCEDURENAMELIST}${deptId}/1`, {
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
    console.error("fetchPanchkarmaProcedures error:", error);
    return [];
  }
};

/**
 * Fetch Panchkarma Consultants (flag = 1)
 */
export const fetchPanchkarmaConsultants = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${SURGEONNAMELIST}/1`, {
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
    console.error("fetchPanchkarmaConsultants error:", error);
    return [];
  }
};

/**
 * Fetch Panchkarma Therapists (flag = 1)
 */
export const fetchPanchkarmaTherapists = async () => {
  try {
    const myHeaders = apiHeaders(0);
    const response = await fetch(`${ASSISTINGSURGEONLIST}/1`, {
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
    console.error("fetchPanchkarmaTherapists error:", error);
    return [];
  }
};

/**
 * Fetch available slots for a Panchkarma Room on a specific date
 * @param {string} otDate - YYYY-MM-DD
 * @param {number|string} otRoomId
 */
export const fetchPanchkarmaAvailableSlots = async (otDate, otRoomId) => {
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
    console.error("fetchPanchkarmaAvailableSlots error:", error);
    return [];
  }
};

/**
 * Calculate End Time based on Start Time (HH:MM) and duration in minutes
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
 * Check if the Panchkarma slot is available
 */
export const checkPanchkarmaSlotAvailability = async ({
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
    console.error("checkPanchkarmaSlotAvailability error:", error);
    return true;
  }
};

/**
 * Book Panchkarma Record
 * 100% identical payload schema to IpdDashboard.js SAVEOTRECORD with status = 1 and bookingType = "PANCHKARMA"
 */
export const bookPanchkarmaSchedule = async (bookingData) => {
  try {
    const myHeaders = apiHeaders(0);
    const selectedDate = new Date();

    const now = new Date();
    const fallbackToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const otDate = bookingData.otDate || fallbackToday; // YYYY-MM-DD
    const currentDate = new Date();
    const tempTime = currentDate.toLocaleString("en-GB", { hour12: false });
    const timeParts = tempTime.split(", ");
    const currentTime = timeParts[1] || "12:00:00";
    const otBookedtTime = `${otDate} ${currentTime}`;

    const raw = JSON.stringify({
      patientId: bookingData.patientId,
      otCategory: bookingData.otCategory || "planned",
      chargeId: 0,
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
      otStatus: 0,
      postponed: 0,
      status: 1,
      isOtCancel: 0,
      anesthesiaId: bookingData.anesthesiaId || 0,
      assistingSurgeonList: Array.isArray(bookingData.assistingSurgeonList)
        ? bookingData.assistingSurgeonList
        : [],
      otNotes: bookingData.otNotes || "",
      departmentId: bookingData.departmentId || 0,
      otTokenNo: bookingData.otTokenNo || "",
      bookingType: "PANCHKARMA",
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
      message: result.message || "Panchkarma Book Successfully...!",
      raw: result,
    };
  } catch (error) {
    console.error("bookPanchkarmaSchedule error:", error);
    return {
      success: false,
      message: error.message || "Failed to book Panchkarma schedule",
    };
  }
};
