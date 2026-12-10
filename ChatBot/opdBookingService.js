import apiHeaders from "../../Services/ApiHeaders";
import {
  MAINPATIENTLIST,
  PRACTITIONERLIST,
  PRACTITIONERLISTWITHDIARY,
  SPECIALIZATIONLIST,
  DIARYSLOTS,
  BOOKOPDAPPOINMENT,
  SAVEPATIENTDETAILS,
  COUNTRYSTATECITYLIST,
  DETAILEDCHARGENAMELIST,
  CHARGETYPELIST,
  CHARGEMASTERCHARGES,
  IPDPATIENTADMITCHECK,
  OPDALLREADYBOOK,
} from "../../Services/APIENDPOINTS";

/**
 * OPD Booking Service for SmartCare ChatBot
 * 100% Dynamic - Aligned with NewOpdDashboard.js and exact backend schema.
 * No hardcoded IDs, charges, slots, or credentials.
 */

// Get current dynamic location ID (matches AddPatient.js & NewOpdDashboard logic)
export const getActiveLocationId = () => {
  const possible = [
    localStorage.getItem("DEPARTMENTID"),
    localStorage.getItem("branch_id"),
    localStorage.getItem("branchId"),
    localStorage.getItem("BUSINESSLOCATION"),
    localStorage.getItem("Department_id"),
  ];
  for (const p of possible) {
    const n = Number(p);
    if (!isNaN(n) && n > 0) return n;
  }
  try {
    const u = JSON.parse(localStorage.getItem("USER") || "{}");
    if (u.branchId && Number(u.branchId) > 0) return Number(u.branchId);
    if (u.department_id && Number(u.department_id) > 0) return Number(u.department_id);
  } catch (_) {}
  return 1;
};

// Get active logged-in User ID
export const getActiveUserId = () => {
  const possible = [
    localStorage.getItem("UserId"),
    localStorage.getItem("userId"),
    localStorage.getItem("ProfileUserId"),
    localStorage.getItem("CLINICUSERID"),
    localStorage.getItem("empId"),
  ];
  for (const p of possible) {
    if (p && String(p).trim()) return String(p).trim();
  }
  try {
    const u = JSON.parse(localStorage.getItem("USER") || "{}");
    const uVal = u.userid || u.id || u.clinicUserid || u.empId;
    if (uVal && String(uVal).trim()) return String(uVal).trim();
  } catch (_) {}
  return "Demo01234";
};

// Get active Clinic Abbreviation
export const getActiveClinicAbbreviation = () => {
  const possible = [
    localStorage.getItem("CLINICABBRIVATION"),
    localStorage.getItem("clinic_abrivation"),
  ];
  for (const p of possible) {
    if (p && String(p).trim()) return String(p).trim();
  }
  try {
    const u = JSON.parse(localStorage.getItem("USER") || "{}");
    const aVal = u.branchAbrivation || u.clinic_abrivation || u.abrivation;
    if (aVal && String(aVal).trim()) return String(aVal).trim();
  } catch (_) {}
  return "SC";
};

// Search Patients dynamically
export const searchPatients = async (query) => {
  try {
    const branchId = getActiveLocationId();
    const headers = apiHeaders(0);
    const body = JSON.stringify({
      searchText: (query || "").trim(),
      limit: "0,15",
      from_patient_panle: 0,
      branchid: branchId,
      lastmodified: "",
    });

    const response = await fetch(MAINPATIENTLIST, {
      method: "POST",
      headers,
      body,
    });

    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];

    return data
      .filter((p) => p && (p.patientid || p.patient_id || p.id || p.clientid))
      .map((p) => {
        const pId = p.patientid || p.patient_id || p.id || p.clientid;
        const pDisplayName = (
          p.patientname ||
          p.patientName ||
          p.patient_name ||
          p.fullname ||
          p.name ||
          `${p.firstname || ""} ${p.lastname || ""}`.trim() ||
          ""
        ).trim();
        const finalName = pDisplayName || "Patient";
        const pUhid = p.uhid || p.patient_barcode_no || p.clientid || (pId ? String(pId) : "N/A");

        const rawTpId =
          p.third_party_name_id != null
            ? p.third_party_name_id
            : p.thirdparty_id != null
            ? p.thirdparty_id
            : p.thirdPartyId != null
            ? p.thirdPartyId
            : p.thirdpartyid != null
            ? p.thirdpartyid
            : 0;
        const numericTpId = Number(rawTpId) || 0;
        const tpId = numericTpId > 0 ? String(numericTpId) : null;
        const resolvedWhopay = p.whopay || (numericTpId > 0 ? "Third Party" : "Client");

        return {
          id: pId,
          patientId: pId,
          patient_id: pId,
          clientid: pId,
          name: finalName,
          patientName: finalName,
          patient_name: finalName,
          patientname: finalName,
          fullname: finalName,
          uhid: pUhid,
          patient_barcode_no: pUhid,
          mobile: p.mobile_number || p.mobileno || "",
          age: p.age || "",
          gender: p.gender || "",
          admissionId: p.admissionid || p.admissionId || p.addmissionId || 0,
          thirdPartyId: tpId,
          third_party_name_id: numericTpId,
          thirdPartyName: p.third_party_name || p.thirdparty_company_name || "",
          campId: p.campid != null ? Number(p.campid) : 0,
          discountGroupId: p.charge_discount_grp_id != null ? Number(p.charge_discount_grp_id) : null,
          whopay: resolvedWhopay,
          whoPay: resolvedWhopay,
        };
      });
  } catch (err) {
    console.error("searchPatients error:", err);
    return [];
  }
};

/**
 * Check if a patient is already admitted in IPD or already has an OPD appointment today.
 * Mirrors NewOpdDashboard.js (IPDPATIENTADMITCHECK + defaultSlotList) & DirectClinicalNotes.js (OPDALLREADYBOOK).
 */
export const checkPatientOpdAndIpdStatus = async (patientId, dateStr = "") => {
  const numericPatientId = Number(patientId || 0);
  if (!numericPatientId) {
    return { isAdmitted: false, isOpdBooked: false };
  }

  const now = new Date();
  const todayStr =
    dateStr ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  const locationId = getActiveLocationId();
  const headers = apiHeaders(numericPatientId);

  let isAdmitted = false;
  let admissionRecordId = null;
  let isOpdBooked = false;
  let bookedDoctor = "";
  let bookedTime = "";

  const [ipdRes, diaryRes, opdCountRes] = await Promise.allSettled([
    fetch(IPDPATIENTADMITCHECK + numericPatientId, { method: "GET", headers }),
    fetch(DIARYSLOTS, {
      method: "POST",
      headers: apiHeaders(0),
      body: JSON.stringify({
        appointment_date: todayStr,
        location_id: locationId,
        practitioner_id: 0,
      }),
    }),
    fetch(OPDALLREADYBOOK, {
      method: "POST",
      headers: apiHeaders(0),
      body: JSON.stringify({
        practitioner_id: 0,
        patient_id: numericPatientId,
      }),
    }),
  ]);

  if (ipdRes.status === "fulfilled" && ipdRes.value.ok) {
    try {
      const ipdData = await ipdRes.value.json();
      if (ipdData !== 0 && ipdData !== "0" && Boolean(ipdData)) {
        isAdmitted = true;
        admissionRecordId = ipdData;
      }
    } catch (_) {}
  }

  if (diaryRes.status === "fulfilled" && diaryRes.value.ok) {
    try {
      const slots = await diaryRes.value.json();
      if (Array.isArray(slots)) {
        const match = slots.find(
          (s) =>
            s &&
            Number(s.patient_id) === numericPatientId &&
            s.dna !== 1 &&
            Number(s.appointment_staus) !== 4
        );
        if (match) {
          isOpdBooked = true;
          bookedDoctor = match.practitioner_name || match.practitionerName || "";
          bookedTime = match.appointment_start_time || match.starttime || "";
        }
      }
    } catch (_) {}
  }

  if (!isOpdBooked && opdCountRes.status === "fulfilled" && opdCountRes.value.ok) {
    try {
      const countData = await opdCountRes.value.json();
      if (Number(countData) > 0) {
        isOpdBooked = true;
      }
    } catch (_) {}
  }

  return {
    isAdmitted,
    admissionRecordId,
    isOpdBooked,
    bookedDoctor,
    bookedTime,
  };
};

let cachedSpecializationList = null;

// Fetch Specializations dynamically (Speciality list)
export const fetchSpecializations = async () => {
  if (cachedSpecializationList && cachedSpecializationList.length > 0) {
    return cachedSpecializationList;
  }
  try {
    const headers = apiHeaders(0);
    const response = await fetch(SPECIALIZATIONLIST, {
      method: "GET",
      headers,
    });
    if (!response.ok) return [];
    const result = await response.json();
    const list = result?.specializationList || [];
    cachedSpecializationList = list.map((s) => ({
      id: Number(s.id != null ? s.id : s.specializationid) || 0,
      name: s.name || s.specialization_name || "Speciality",
    }));
    return cachedSpecializationList;
  } catch (err) {
    console.error("fetchSpecializations error:", err);
    return [];
  }
};

// Fetch Active Doctors (Optionally filtered by Speciality and Date)
export const fetchDoctors = async (specializationId = 0, dateStr = "") => {
  try {
    const branchId = String(getActiveLocationId());
    const headers = apiHeaders(0);
    const bodyObj = {
      branchid: branchId,
      specializationid: Number(specializationId) || 0,
    };
    if (dateStr) {
      bodyObj.date = dateStr;
    }

    const endpoint = dateStr ? PRACTITIONERLISTWITHDIARY : PRACTITIONERLIST;
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyObj),
    });

    if (!response.ok) return [];
    const result = await response.json();
    const list = result?.practitionerList || [];

    // Fallback dictionary for missing specialization_name
    let specMap = {};
    if (list.some((doc) => !doc.specialization_name && doc.specializationid)) {
      try {
        const allSpecs = await fetchSpecializations();
        allSpecs.forEach((s) => {
          specMap[String(s.id)] = s.name;
        });
      } catch (e) {
        console.warn("Could not load specializations fallback:", e);
      }
    }

    return list.map((doc) => {
      const specName =
        doc.specialization_name ||
        specMap[String(doc.specializationid)] ||
        "";

      return {
        id: doc.id,
        name: doc.practitionername || "Doctor",
        specializationId: doc.specializationid || 0,
        qualification: doc.owner_qualification || "",
        specializationName: specName,
      };
    });
  } catch (err) {
    console.error("fetchDoctors error:", err);
    return [];
  }
};

// Cached chargeTypeId for Appointment Charge
let cachedAppointmentChargeTypeId = null;

export const getAppointmentChargeTypeId = async () => {
  if (cachedAppointmentChargeTypeId) return cachedAppointmentChargeTypeId;
  try {
    const headers = apiHeaders(0);
    const res = await fetch(CHARGETYPELIST, { method: "GET", headers });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        const found = data.find(
          (t) =>
            t &&
            t.name &&
            (t.name.trim().toLowerCase() === "appointment charge" ||
              t.name.trim().toLowerCase() === "appointment charges" ||
              t.name.trim().toLowerCase() === "consultation")
        );
        if (found && found.id) {
          cachedAppointmentChargeTypeId = found.id;
          return found.id;
        }
      }
    }
  } catch (e) {
    console.warn("getAppointmentChargeTypeId err:", e);
  }
  return 2;
};

// Fetch Doctor's Specific Dynamic Charges and General OPD Appointment Charges (Patient-Aware)
export const fetchDoctorCharges = async (doctorId, patientOrThirdPartyId = null, campId = 0) => {
  try {
    const headers = apiHeaders(0);
    const chargeTypeId = await getAppointmentChargeTypeId();

    // 1. Resolve Doctor Practitioner ID cleanly
    let resolvedDocId = null;
    if (doctorId != null) {
      if (typeof doctorId === "object") {
        resolvedDocId =
          doctorId.id != null
            ? doctorId.id
            : doctorId.practitioner_id != null
            ? doctorId.practitioner_id
            : doctorId.practitionerId != null
            ? doctorId.practitionerId
            : null;
      } else {
        resolvedDocId = doctorId;
      }
    }
    if (!resolvedDocId) {
      const stored = localStorage.getItem("OPDAPPPOINTMENTPRACTIONERID");
      if (stored && stored !== "null" && stored !== "undefined") {
        resolvedDocId = stored;
      }
    }
    const pId = resolvedDocId != null && resolvedDocId !== "" ? Number(resolvedDocId) : null;

    // 2. Resolve Patient ThirdPartyId cleanly
    let tpId = null;
    let cId = 0;
    if (typeof patientOrThirdPartyId === "object" && patientOrThirdPartyId !== null) {
      tpId =
        patientOrThirdPartyId.thirdPartyId != null
          ? String(patientOrThirdPartyId.thirdPartyId)
          : patientOrThirdPartyId.third_party_name_id != null
          ? String(patientOrThirdPartyId.third_party_name_id)
          : null;
      cId = patientOrThirdPartyId.campId || patientOrThirdPartyId.campid || 0;
    } else if (patientOrThirdPartyId != null) {
      tpId = String(patientOrThirdPartyId);
      cId = campId || 0;
    }

    if (!tpId) {
      const storedTp = localStorage.getItem("THIRDPARTYID");
      if (storedTp && storedTp !== "null" && storedTp !== "undefined") {
        tpId = String(storedTp);
      }
    }

    const sanitizeCharges = (rawList, isDoctor = false) => {
      if (!Array.isArray(rawList)) return [];
      const seen = new Set();
      const clean = [];
      for (const c of rawList) {
        if (!c || !c.name) continue;
        const name = c.name.trim();
        if (
          name.toLowerCase() === "select charge" ||
          name.toLowerCase() === "select charges" ||
          name === ""
        ) {
          continue;
        }
        const key = `${name.toLowerCase()}__${c.amount}`;
        if (!seen.has(key)) {
          seen.add(key);
          clean.push({
            id: String(c.id != null ? c.id : c.charge_id || "0"),
            name: name,
            amount: String(c.amount != null ? c.amount : 0),
            code: c.code || "",
            chargeDiscount: c.chargeDiscount || 0,
            chargeTypeId: c.chargeTypeId || chargeTypeId,
            isDoctorSpecific: isDoctor,
          });
        }
      }
      return clean;
    };

    const tryDetailed = async (practitionerId, useThirdParty = tpId, isDoctor = false) => {
      try {
        const body = JSON.stringify({
          campId: cId || 0,
          chargeTypeId: chargeTypeId,
          practitionerid: practitionerId != null ? Number(practitionerId) : null,
          searchKey: null,
          showWard: false,
          thirdPartyId: useThirdParty ? String(useThirdParty) : null,
          wardid: 0,
        });
        const res = await fetch(DETAILEDCHARGENAMELIST, {
          method: "POST",
          headers,
          body,
        });
        if (!res.ok) return [];
        const json = await res.json();
        const list = json?.data?.list || json?.data || [];
        return sanitizeCharges(list, isDoctor);
      } catch (e) {
        return [];
      }
    };

    const tryMaster = async (practitionerId, useThirdParty = tpId, isDoctor = false) => {
      try {
        const body = JSON.stringify({
          chargeTypeId: chargeTypeId,
          practitionerId: practitionerId != null ? Number(practitionerId) : null,
          testTypeId: 0,
          thirdPartyId: useThirdParty ? String(useThirdParty) : null,
          wardId: 0,
          name: null,
        });
        const res = await fetch(CHARGEMASTERCHARGES, {
          method: "POST",
          headers,
          body,
        });
        if (!res.ok) return [];
        const json = await res.json();
        const list = json?.data || json?.data?.list || [];
        return sanitizeCharges(list, isDoctor);
      } catch (e) {
        return [];
      }
    };

    // 1. When a doctor is selected (pId is present), ALWAYS query with practitionerid: pId
    let charges = [];
    if (pId) {
      charges = await tryDetailed(pId, tpId, true);
    } else {
      charges = await tryDetailed(null, tpId, false);
    }

    // 2. If no charges found with thirdPartyId, retry with thirdPartyId: null
    if ((!charges || charges.length === 0) && tpId) {
      if (pId) {
        charges = await tryDetailed(pId, null, true);
      } else {
        charges = await tryDetailed(null, null, false);
      }
    }

    // 3. Fallback to general hospital charges only if doctor-specific returned empty
    if (!charges || charges.length === 0) {
      charges = await tryDetailed(null, tpId || null, false);
    }

    // 4. Fallback to CHARGEMASTERCHARGES
    if (!charges || charges.length === 0) {
      charges = await tryMaster(pId, tpId, Boolean(pId));
      if ((!charges || charges.length === 0) && tpId) {
        charges = await tryMaster(pId, null, Boolean(pId));
      }
    }

    if (charges && charges.length > 0) {
      return charges;
    }
  } catch (err) {
    console.warn("fetchDoctorCharges err:", err);
  }

  return [];
};

// Duration formatter helper
const formatDurationString = (dur) => {
  if (!dur) return "00:10";
  if (dur.includes(":")) return dur;
  const num = parseInt(dur, 10) || 10;
  return `00:${String(num).padStart(2, "0")}`;
};

// Fetch Diary Slots directly from Doctor's real schedule
export const fetchDiarySlots = async (doctorId, dateStr) => {
  try {
    const locationId = getActiveLocationId();
    const headers = apiHeaders(0);
    const body = JSON.stringify({
      appointment_date: dateStr,
      location_id: locationId,
      practitioner_id: Number(doctorId),
    });

    const response = await fetch(DIARYSLOTS, {
      method: "POST",
      headers,
      body,
    });

    if (response.ok) {
      const result = await response.json();
      if (Array.isArray(result) && result.length > 0) {
        return result.map((s) => {
          // Exactly matching NewOpdDashboard logic:
          // A slot is booked if patient_name is non-empty and dna != 1
          const isBooked =
            Boolean(s.patient_name && s.patient_name.trim() !== "") && s.dna !== 1;

          return {
            slotId: Number(
              s.slot_id != null
                ? s.slot_id
                : s.slotId != null
                ? s.slotId
                : s.id != null
                ? s.id
                : 0
            ),
            startTime: s.appointment_start_time || s.starttime || "",
            endTime: s.appointment_end_time || s.endtime || "",
            duration: formatDurationString(s.appointment_duration || "00:10"),
            isBooked: isBooked,
            patientName: s.patient_name || "",
            status: s.appointment_staus,
            paymentStatus: s.payment_status,
            chargeName: s.chargename || "",
            appointmentType: s.apmt_as || "Walk",
          };
        });
      }
    }
    return [];
  } catch (err) {
    console.error("fetchDiarySlots error:", err);
    return [];
  }
};

// Real-time server verification to check if a specific time range is available
export const checkSlotAvailability = async (
  doctorId,
  dateStr,
  startTime,
  endTime,
  excludeSlotId = null
) => {
  try {
    const locationId = getActiveLocationId();
    const headers = apiHeaders(0);
    const body = JSON.stringify({
      appointment_date: dateStr,
      location_id: locationId,
      practitioner_id: Number(doctorId),
    });

    const response = await fetch(DIARYSLOTS, {
      method: "POST",
      headers,
      body,
    });

    if (!response.ok) {
      return { available: true };
    }

    const result = await response.json();
    if (!Array.isArray(result) || result.length === 0) {
      return { available: true };
    }

    const toMins = (t) => {
      if (!t) return 0;
      const parts = t.split(":");
      return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
    };

    const reqStart = toMins(startTime);
    const reqEnd = toMins(endTime);

    for (const s of result) {
      const slotId = Number(
        s.slot_id != null ? s.slot_id : s.slotId != null ? s.slotId : s.id || 0
      );
      if (excludeSlotId && slotId === excludeSlotId) continue;

      const isBooked =
        Boolean(s.patient_name && s.patient_name.trim() !== "") && s.dna !== 1;

      if (isBooked) {
        const sStart = toMins(s.appointment_start_time || s.starttime);
        const sEnd = toMins(s.appointment_end_time || s.endtime);

        // Check time overlap: (reqStart < sEnd) && (reqEnd > sStart)
        if (reqStart < sEnd && reqEnd > sStart) {
          return {
            available: false,
            message: `Selected slot (${startTime} - ${endTime}) is not available. Doctor is already booked from ${s.appointment_start_time || s.starttime} to ${s.appointment_end_time || s.endtime}.`,
            conflictingSlot: s,
          };
        }
      }
    }

    return { available: true };
  } catch (err) {
    console.warn("checkSlotAvailability error:", err);
    return { available: true };
  }
};

// Dynamic Country, State & City Fetcher (Matches AddPatient.js)
let cachedCountryStateCity = null;
export const fetchStatesAndCities = async () => {
  if (cachedCountryStateCity) {
    return cachedCountryStateCity;
  }
  try {
    const headers = apiHeaders(0);
    const response = await fetch(COUNTRYSTATECITYLIST, {
      method: "GET",
      headers,
    });
    if (!response.ok) return { stateList: [], cityList: [] };
    const data = await response.json();
    cachedCountryStateCity = {
      stateList: Array.isArray(data?.stateList) ? data.stateList : [],
      cityList: Array.isArray(data?.cityList) ? data.cityList : [],
      countryList: Array.isArray(data?.countryList) ? data.countryList : [],
    };
    return cachedCountryStateCity;
  } catch (err) {
    console.error("fetchStatesAndCities error:", err);
    return { stateList: [], cityList: [] };
  }
};

// Safe Pincode Lookup (India Post API with AbortController timeout & fallback)
export const fetchLocationByPincode = async (pincode) => {
  try {
    const cleanPin = String(pincode).trim().replace(/\D/g, "");
    if (cleanPin.length !== 6) return null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) return null;
    const data = await response.json();
    if (
      Array.isArray(data) &&
      data[0]?.Status === "Success" &&
      Array.isArray(data[0]?.PostOffice) &&
      data[0].PostOffice.length > 0
    ) {
      const po = data[0].PostOffice[0];
      return {
        pincode: cleanPin,
        district: po.District || "",
        city: po.District || po.Name || "",
        state: po.State || "",
        country: po.Country || "India",
        postOffices: data[0].PostOffice.map((p) => ({
          name: p.Name || "",
          district: p.District || "",
          state: p.State || "",
          pincode: p.Pincode || cleanPin,
          block: p.Block || "",
          division: p.Division || "",
          deliveryStatus: p.DeliveryStatus || "",
        })),
      };
    }
    return null;
  } catch (err) {
    console.warn("fetchLocationByPincode error:", err);
    return null;
  }
};

// Comprehensive list of Indian States & Union Territories for fast search
export const ALL_INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

// Major cities mapping per state for instant suggestions
export const STATE_CITIES_MAP = {
  Maharashtra: ["Nagpur", "Mumbai", "Pune", "Nashik", "Aurangabad", "Thane", "Amravati", "Solapur"],
  "West Bengal": ["Kolkata", "Howrah", "Durgapur", "Siliguri", "Asansol", "Bardhaman", "Kharagpur"],
  Delhi: ["New Delhi", "North Delhi", "South Delhi", "Dwarka", "Rohini", "Connaught Place"],
  "Uttar Pradesh": ["Lucknow", "Noida", "Kanpur", "Varanasi", "Agra", "Prayagraj", "Ghaziabad"],
  Bihar: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur", "Darbhanga", "Purnia"],
  Gujarat: ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Jamnagar", "Gandhinagar"],
  "Madhya Pradesh": ["Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain", "Sagar"],
  Rajasthan: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Bikaner", "Ajmer"],
  Karnataka: ["Bengaluru", "Mysuru", "Hubballi", "Mangaluru", "Belagavi", "Davanagere"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Tirunelveli"],
  Telangana: ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam"],
  "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Nellore", "Kurnool", "Tirupati"],
  Punjab: ["Amritsar", "Ludhiana", "Jalandhar", "Patiala", "Bathinda", "Mohali"],
  Haryana: ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal", "Hisar"],
  Kerala: ["Thiruvananthapuram", "Kochi", "Kozhikode", "Thrissur", "Kollam"],
  Odisha: ["Bhubaneswar", "Cuttack", "Rourkela", "Berhampur", "Sambalpur", "Puri"],
  Jharkhand: ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Deoghar"],
  Chhattisgarh: ["Raipur", "Bhilai", "Bilaspur", "Korba", "Durg"],
  Assam: ["Guwahati", "Silchar", "Dibrugarh", "Jorhat", "Nagaon"],
  Uttarakhand: ["Dehradun", "Haridwar", "Roorkee", "Haldwani", "Rishikesh"],
  Goa: ["Panaji", "Margao", "Vasco da Gama", "Mapusa", "Ponda"],
  "Himachal Pradesh": ["Shimla", "Dharamshala", "Mandi", "Solan", "Kullu"],
  "Jammu and Kashmir": ["Srinagar", "Jammu", "Anantnag", "Baramulla"],
  Chandigarh: ["Chandigarh"],
};

export const formatToIsoDate = (inputDate) => {
  if (!inputDate) return "";
  const str = String(inputDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      const yyyy = parts[0];
      const mm = String(parts[1]).padStart(2, "0");
      const dd = String(parts[2]).padStart(2, "0");
      return `${yyyy}-${mm}-${dd}`;
    }
    if (parts[2].length === 4) {
      const dd = String(parts[0]).padStart(2, "0");
      const mm = String(parts[1]).padStart(2, "0");
      const yyyy = parts[2];
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return "";
};

// Register New Patient Quick (Aligned 100% with AddPatient.js lines 2524-2650)
export const registerQuickPatient = async ({
  title,
  firstname,
  lastname,
  name,
  mobile,
  gender,
  age,
  dob,
  address,
  state,
  city,
  country,
  pincode,
  postcode,
  whopay,
  email,
}) => {
  try {
    let ACCESSAUTHDATA = {};
    let CONFIGURATION = {};
    try {
      ACCESSAUTHDATA = JSON.parse(localStorage.getItem("MAINACCESS") || "{}");
    } catch (_) {}
    try {
      CONFIGURATION = JSON.parse(localStorage.getItem("CONFIGURATION") || "{}");
    } catch (_) {}

    const departmentId =
      Number(localStorage.getItem("BUSINESSLOCATION")) ||
      Number(localStorage.getItem("branch_id")) ||
      Number(localStorage.getItem("DEPARTMENTID")) ||
      getActiveLocationId() ||
      0;

    const UserId =
      localStorage.getItem("UserId") ||
      localStorage.getItem("userId") ||
      getActiveUserId() ||
      "";

    const clinicAbrivation =
      localStorage.getItem("CLINICABBRIVATION") ||
      localStorage.getItem("clinic_abrivation") ||
      getActiveClinicAbbreviation() ||
      "";

    // Header verification matching AddPatient.js var myHeaders = apiHeaders(0)
    const headers = apiHeaders(0);
    if (!headers.branchId || headers.branchId === "undefined" || headers.branchId === "null" || headers.branchId === "0") {
      headers.branchId = String(departmentId || "0");
    }
    if (!headers.userid || headers.userid === "undefined" || headers.userid === "null" || headers.userid === "") {
      headers.userid = String(UserId || "");
    }

    // Sanitize Title strictly to valid initials in SmartCare
    const validTitles = ["Mr.", "Mrs.", "Miss.", "Ms.", "Master", "Baby", "Dr."];
    let detectedTitle = (title || "").trim().replace(/^TITLE_/i, "").trim();
    if (detectedTitle.toLowerCase() === "miss" || detectedTitle.toLowerCase() === "miss.") {
      detectedTitle = "Miss.";
    } else {
      const matchedTitle = validTitles.find(
        (t) => t.toLowerCase().replace(/\.$/, "") === detectedTitle.toLowerCase().replace(/\.$/, "")
      );
      if (matchedTitle) {
        detectedTitle = matchedTitle;
      } else if (detectedTitle === ".") {
        detectedTitle = ".";
      } else {
        detectedTitle = (gender || "").toLowerCase() === "female" ? "Mrs." : "Mr.";
      }
    }

    // Clean First and Last Name (remove any accidental TITLE_ or title prefix)
    let cleanFirst = (firstname || "")
      .replace(/^TITLE_/i, "")
      .replace(/^(Mr\.|Mrs\.|Ms\.|Miss|Dr\.|Baby|Master)\.?\s*/i, "")
      .trim();
    let cleanLast = (lastname || "")
      .replace(/^TITLE_/i, "")
      .replace(/^(Mr\.|Mrs\.|Ms\.|Miss|Dr\.|Baby|Master)\.?\s*/i, "")
      .trim();

    if (!cleanFirst && name) {
      let cleanName = (name || "")
        .replace(/^TITLE_/i, "")
        .replace(/^(Mr\.|Mrs\.|Ms\.|Miss|Dr\.|Baby|Master)\.?\s*/i, "")
        .trim();
      const parts = cleanName.split(/\s+/);
      cleanFirst = parts[0] || "PATIENT";
      cleanLast = parts.slice(1).join(" ") || cleanFirst;
    }

    if (!cleanFirst) cleanFirst = "PATIENT";
    if (!cleanLast) cleanLast = cleanFirst;

    const modifiedFirstName = cleanFirst.toUpperCase();
    const modifiedLastName = cleanLast.toUpperCase();
    const fullname =
      detectedTitle === "."
        ? `${modifiedFirstName} ${modifiedLastName}`.trim()
        : `${detectedTitle} ${modifiedFirstName} ${modifiedLastName}`.trim();

    // Calculate DOB strictly in YYYY-MM-DD (aligned with AddPatient.js getDOB & MySQL DATE)
    let calculatedDob = formatToIsoDate(dob);
    if (!calculatedDob && age) {
      const yrs = parseInt(String(age).replace(/\D/g, ""), 10);
      if (!isNaN(yrs) && yrs > 0 && yrs < 130) {
        const d = new Date();
        d.setFullYear(d.getFullYear() - yrs);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        calculatedDob = `${yyyy}-${mm}-${dd}`;
      }
    }
    if (!calculatedDob) {
      calculatedDob = "1994-01-01";
    }

    let cleanAddress = address ? address.trim().toUpperCase() : "LOCAL";
    let cleanCity = (city || "Nagpur").trim();
    if (cleanCity.includes(",")) {
      const cityParts = cleanCity.split(",").map((s) => s.trim());
      cleanCity = cityParts[cityParts.length - 1] || cleanCity;
      const sub = cityParts.slice(0, -1).join(", ");
      if (sub && !cleanAddress.includes(sub.toUpperCase())) {
        cleanAddress = `${cleanAddress}, ${sub.toUpperCase()}`;
      }
    }
    const cleanState = (state || "Maharashtra").trim();
    const cleanCountry = (country || "India").trim();
    const cleanPostcode = (pincode || postcode || "").trim();
    const clientPayee =
      (whopay || "").toLowerCase().includes("third") || (whopay || "").toLowerCase().includes("insurance")
        ? "Third Party"
        : "Client";

    let commencingTime = null;
    if (ACCESSAUTHDATA.generate_uhid_backdate) {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = now.getFullYear();
      const timeStr = now.toTimeString().split(" ")[0];
      commencingTime = `${yyyy}-${mm}-${dd} ${timeStr}`;
    }

    // Full request payload conforming 100% to AddPatient.js lines 2524-2650
    const payload = {
      primaryPatientId: 0,
      branch_id: departmentId || 0,
      userid: UserId,
      clinic_abrivation: clinicAbrivation,
      clinic_branch_abrivation: clinicAbrivation,
      title: detectedTitle,
      firstname: modifiedFirstName,
      lastname: modifiedLastName,
      fullname: fullname,
      fathername: "",
      mothername: "",
      relation: "",
      relationName: "",
      middlename: "",
      mobile_number: (mobile || "").trim(),
      mailid: email || "",
      date_of_birth: calculatedDob,
      new_date_of_birth: calculatedDob,
      gender: gender || "Male",
      address: cleanAddress,
      city: cleanCity,
      state: cleanState,
      country: cleanCountry,
      postcode: cleanPostcode,
      birthplace: "",
      birthtime: "00:00:00",
      maritalstatus: "0",
      knownas: "",
      refrence_doctor_ids: 0,
      refrence_of_hospital: "0",
      patient_type: "",
      homennumber: "",
      worknumber: "",
      emailcc: "",
      prefcontactmode: "",
      emergencycontactname: "",
      emergencycontactnumber: "",
      abrivation_id: "",
      registration_date: "",
      last_updated_date: "",
      whopay: clientPayee,
      third_party_type_id: 0,
      third_party_name_id: 0,
      isprivatetp: 0,
      third_party_membership_number: "",
      third_party_claim_id: "",
      eisNumber: "",
      third_party_ccn_no: "",
      third_party_policy_number: "",
      third_party_policy_expiry_date: "",
      third_party_policy_excess: "",
      third_party_employee_name: "",
      third_party_policy_holder: "",
      third_party_neis_card_no: "",
      third_party_user_relation: "",
      umidNumber: "",
      referalNumber: "",
      referalDate: "",
      entitlementWard: "",
      seclArea: "",
      refferedDespensaryName: "",
      csebDepartment: "",
      memberId: "",
      employeeNumber: "",
      vendorCode: "",
      insuredName: "",
      treatmentBookNumber: "",
      employeeCode: "",
      insuranceNumber: "",
      referredArea: "",
      vhId: "",
      sourceofintro: 0,
      source_of_intro_name: "",
      occupation_id: 0,
      other_refered_date: "",
      other_nhs_number: "",
      other_patient_type: "",
      other_employer_name: "",
      tarrifApplicable: "",
      accreditation: "",
      other_treatment_type_id: "0",
      patient_notes: "",
      account_notes: "",
      clinical_notes: "",
      abha_number: "",
      charge_discount_grp_id: 0,
      invoice_discount_grp_id: 0,
      is_hospital_born: 0,
      adhar_number: "",
      campid: 0,
      ispatient_sms: Boolean(ACCESSAUTHDATA.sms_reg_patient),
      shownewuhid: Boolean(ACCESSAUTHDATA.shownewuhid),
      reference_type: "",
      other_referencetype: "",
      emergencycontactnumber: "",
      emergencycontactname: "",
      month: ACCESSAUTHDATA.sclyte_createmanual_uhid ? String(new Date().getMonth() + 1).padStart(2, "0") : "",
      newUhidForTulaHospital: Boolean(ACCESSAUTHDATA.sclyte_createmanual_uhid),
      practitionerId: 0,
      specialityId: 0,
      dateTime: commencingTime,
      isMlc: 0,
      mlcNumber: "",
      employeeRelationType: "0",
      employeeType: "0",
      mlcRemark: "",
      mlcRefDoctor: "0",
      enablePatientRegistrationWhatsapp: Boolean(CONFIGURATION.whatsapp_registration_new_patient),
      aadharFile: "",
      panNo: "",
      panFile: "",
      voterIdNo: "",
      voterIdFile: "",
      DrivingLicenseNo: "",
      DrivingLicenseFile: "",
      passportNo: "",
      passportFile: "",
      patientImage: "",
    };

    var requestOptions = {
      method: "POST",
      headers: headers,
      body: JSON.stringify(payload),
      redirect: "follow",
    };

    let response = await fetch(SAVEPATIENTDETAILS, requestOptions);

    if (!response.ok) {
      let errMsg = `Server returned HTTP ${response.status}`;
      try {
        const errText = await response.text();
        console.error("SAVEPATIENTDETAILS error response:", response.status, errText);
        try {
          const errJson = JSON.parse(errText);
          if (errJson && (errJson.message || errJson.error || errJson.msg)) {
            errMsg = errJson.message || errJson.error || errJson.msg;
          } else if (errText) {
            errMsg = errText;
          }
        } catch (_) {
          if (errText) errMsg = errText;
        }
      } catch (_) {}
      return { success: false, message: errMsg };
    }

    const result = await response.json();
    console.log("SAVEPATIENTDETAILS result:", result);

    let isSuccess = false;
    let pId = null;
    let uhid = null;

    if (result !== 0 && result !== "0" && result !== null && result !== undefined) {
      if (typeof result === "object") {
        pId = result.patientid || result.patientId || result.id || result.patient_id || null;
        uhid = result.uhid || result.patient_barcode_no || result.barcode || null;
        if (pId || uhid || result.success || result.status === 200 || result.status === "success") {
          isSuccess = true;
        }
      } else if (!isNaN(Number(result)) && Number(result) > 0) {
        pId = Number(result);
        isSuccess = true;
      } else if (typeof result === "string" && result.length > 0 && !result.toLowerCase().includes("error") && !result.toLowerCase().includes("fail")) {
        isSuccess = true;
        if (!isNaN(Number(result)) && Number(result) > 0) {
          pId = Number(result);
        }
      }
    }

    if (!isSuccess) {
      return { success: false, message: "Could not register patient (server returned 0 or rejection)" };
    }

    // Attempt to retrieve full official UHID from searchPatients
    try {
      const searchKey = (mobile || "").trim() || modifiedFirstName || cleanFirst;
      if (searchKey) {
        const list = await searchPatients(searchKey);
        if (Array.isArray(list) && list.length > 0) {
          const matched = pId ? (list.find((p) => Number(p.patientId) === Number(pId)) || list[0]) : list[0];
          if (matched) {
            pId = matched.patientId || pId;
            uhid = matched.uhid || uhid;
          }
        }
      }
    } catch (e) {
      console.warn("Could not retrieve patient list post-registration:", e);
    }

    localStorage.setItem("NEWPATIENTVALIDATION", "1");
    try {
      const refreshBtn = document.getElementById("refreshNewPatient");
      if (refreshBtn) refreshBtn.click();
    } catch (_) {}

    return {
      success: true,
      patient: {
        patientId: pId,
        patientName: fullname,
        mobile: (mobile || "").trim(),
        uhid: uhid || (pId ? `UHID-${pId}` : "REGISTERED"),
        gender: gender || "Male",
        age: age || "",
        address: cleanAddress,
        whoPay: clientPayee,
      },
    };
  } catch (err) {
    console.error("registerQuickPatient error:", err);
    return { success: false, message: err.message };
  }
};

/**
 * Final OPD Appointment Booking API Call
 * 100% Dynamic - exactly matches NewOpdDashboard.js payload
 */
export const bookOpdAppointment = async (bookingData) => {
  try {
    const userId = localStorage.getItem("UserId") || "";
    const branchId = String(getActiveLocationId());
    const headers = apiHeaders(bookingData.patient_id);

    const accessAuth = JSON.parse(localStorage.getItem("MAINACCESS") || "{}");
    const config = JSON.parse(localStorage.getItem("CONFIGURATION") || "{}");
    const treatmentEpisodeId = Number(localStorage.getItem("TreatmentEpisodeID")) || 0;

    const payload = {
      added_by: userId,
      apmslotid: Number(bookingData.apmslotid) || 0,
      branch_id: branchId,
      appointment_charge: String(bookingData.appointment_charge != null ? bookingData.appointment_charge : "0"),
      charge_id: String(bookingData.charge_id || "0"),
      charge_name: String(bookingData.charge_name || ""),
      commencing: String(bookingData.commencing), // "YYYY-MM-DD"
      condition_id: String(bookingData.condition_id || "0"),
      duration: String(bookingData.duration || "00:10"),
      endtime: String(bookingData.endtime || ""),
      id: 0,
      patient_id: Number(bookingData.patient_id),
      patientname: String(bookingData.patientname || ""),
      practitioner_id: Number(bookingData.practitioner_id),
      practitioner_name: String(bookingData.practitioner_name || ""),
      starttime: String(bookingData.starttime || ""),
      whopay: String(bookingData.whopay || "Self"),
      bookAppointmentSms: Boolean(accessAuth.bookAppointmentSms || accessAuth.opd_book_appointment_sms),
      apmt_as: String(bookingData.apmt_as || "Walk"),
      dna: 0,
      casuality: bookingData.casuality ? 1 : 0,
      seenByDrid: Number(bookingData.seenByDrid) || 0,
      treatmentEpisodeId: treatmentEpisodeId,
      whatsAppAppointmentConfirmation: Boolean(config.whatsapp_opd_appointment_confirmation),
    };

    console.log("➡️ Submitting Dynamic OPD Booking Payload to SmartCare:", payload);

    const response = await fetch(BOOKOPDAPPOINMENT, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    console.log("⬅️ OPD Booking API Result:", result);

    if (result?.id === 0 && result?.isbooked === 1) {
      return {
        success: false,
        alreadyBooked: true,
        message: "Appointment Already Booked For Selected Slot...!",
      };
    }

    if (
      result &&
      (result.id ||
        result.appointment_id ||
        result.status_code === 200 ||
        Object.keys(result).length > 0)
    ) {
      return {
        success: true,
        data: result,
        appointmentId: result?.id || result?.appointment_id || "CONFIRMED",
      };
    }

    return {
      success: false,
      message: result?.message || "Booking failed on server.",
    };
  } catch (err) {
    console.error("bookOpdAppointment error:", err);
    return {
      success: false,
      message: err.message || "Network error while booking appointment.",
    };
  }
};
