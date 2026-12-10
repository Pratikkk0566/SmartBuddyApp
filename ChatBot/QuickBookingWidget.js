import React, { useState, useEffect, useMemo } from "react";
import {
  searchPatients,
  fetchSpecializations,
  fetchDoctors,
  fetchDoctorCharges,
  fetchDiarySlots,
  checkSlotAvailability,
  registerQuickPatient,
  bookOpdAppointment,
  getActiveLocationId,
} from "./opdBookingService";
import { FiSearch, FiCheckCircle } from "react-icons/fi";

const getDateString = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const timeToMinutes = (t) => {
  if (!t) return 0;
  const parts = t.split(":");
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
};

const minutesToTime = (mins) => {
  const normalized = ((mins % (24 * 60)) + (24 * 60)) % (24 * 60);
  const h = String(Math.floor(normalized / 60)).padStart(2, "0");
  const m = String(normalized % 60).padStart(2, "0");
  return `${h}:${m}`;
};

const durationToMinutes = (dur) => {
  if (!dur) return 10;
  if (dur.includes(":")) {
    const parts = dur.split(":");
    return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
  }
  return parseInt(dur, 10) || 10;
};

const QuickBookingWidget = ({ onBookingSuccess, onCancel, openQueue }) => {
  // ─── 1. Patient State ───
  const [patientQuery, setPatientQuery] = useState("");
  const [patientList, setPatientList] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [isSearchingPatient, setIsSearchingPatient] = useState(false);
  const [showNewPatientForm, setShowNewPatientForm] = useState(false);
  const [newPatientData, setNewPatientData] = useState({
    name: "",
    mobile: "",
    age: "",
    gender: "Male",
  });

  // ─── 2. Speciality & Doctor State (100% Dynamic) ───
  const [specializations, setSpecializations] = useState([]);
  const [selectedSpecialityId, setSelectedSpecialityId] = useState("");
  const [doctors, setDoctors] = useState([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");

  // ─── 3. Dynamic Charges State ───
  const [doctorCharges, setDoctorCharges] = useState([]);
  const [selectedChargeId, setSelectedChargeId] = useState("");
  const [chargeName, setChargeName] = useState("");
  const [chargeAmount, setChargeAmount] = useState("");

  // ─── 4. Timing & Slot State ───
  const [dateOffset, setDateOffset] = useState(0); // 0 = Today, 1 = Tomorrow, -1 = Custom
  const [commencingDate, setCommencingDate] = useState(getDateString(0));
  const [slots, setSlots] = useState([]);
  const [selectedSlotId, setSelectedSlotId] = useState(0);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [duration, setDuration] = useState("00:10");
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  // ─── 5. Additional OPD Fields ───
  const [whoPay, setWhoPay] = useState("Self"); // "Self" / "Client"
  const [appointmentType, setAppointmentType] = useState("Walk"); // "Walk", "Followup", "Emergency", "Phone", "Video"
  const [isCasuality, setIsCasuality] = useState(false);
  const [seenByDrId, setSeenByDrId] = useState(0);

  // ─── 6. Action & Validation State ───
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successData, setSuccessData] = useState(null);

  // Load Specializations and Doctors on mount dynamically
  useEffect(() => {
    let isMounted = true;
    fetchSpecializations().then((specList) => {
      if (isMounted && Array.isArray(specList)) {
        setSpecializations(specList);
      }
    });

    fetchDoctors(0, commencingDate).then((docs) => {
      if (isMounted && docs.length > 0) {
        setDoctors(docs);
        setSelectedDoctorId(String(docs[0].id));
      }
    });

    return () => {
      isMounted = false;
    };
  }, [commencingDate]);

  // When Speciality filter changes, reload/filter Doctors
  const handleSpecialityChange = (specId) => {
    setSelectedSpecialityId(specId);
    fetchDoctors(specId, commencingDate).then((docs) => {
      setDoctors(docs);
      if (docs.length > 0) {
        setSelectedDoctorId(String(docs[0].id));
      } else {
        setSelectedDoctorId("");
      }
    });
  };

  // When Doctor changes -> Fetch Doctor's Specific Charges dynamically
  useEffect(() => {
    if (!selectedDoctorId) {
      setDoctorCharges([]);
      setSelectedChargeId("");
      setChargeName("");
      setChargeAmount("");
      return;
    }
    let isMounted = true;

    fetchDoctorCharges(selectedDoctorId, selectedPatient).then((charges) => {
      if (isMounted) {
        setDoctorCharges(charges);
        if (charges.length > 0) {
          setSelectedChargeId(charges[0].id);
          setChargeName(charges[0].name);
          setChargeAmount(charges[0].amount || "0");
        } else {
          setSelectedChargeId("");
          setChargeName("");
          setChargeAmount("0");
        }
      }
    });

    return () => {
      isMounted = false;
    };
  }, [selectedDoctorId, selectedPatient]);

  // Fetch Real Diary Slots when Doctor or Commencing Date changes
  useEffect(() => {
    if (!selectedDoctorId || !commencingDate) return;
    let isMounted = true;
    setIsLoadingSlots(true);
    setErrorMsg("");

    fetchDiarySlots(selectedDoctorId, commencingDate).then((res) => {
      if (isMounted) {
        setSlots(res);
        if (res.length > 0) {
          // Find first unbooked available slot
          const firstFree = res.find((s) => !s.isBooked);
          if (firstFree) {
            setSelectedSlotId(firstFree.slotId);
            setStartTime(firstFree.startTime);
            setEndTime(firstFree.endTime);
            setDuration(firstFree.duration);
          } else {
            // If all slots are booked, set to first slot timing for reference but slotId 0
            setSelectedSlotId(0);
            setStartTime(res[0].startTime);
            setEndTime(res[0].endTime);
            setDuration(res[0].duration);
          }
        } else {
          // Doctor has no predefined slots on diary for this date
          setSelectedSlotId(0);
          setStartTime("");
          setEndTime("");
          setDuration("00:10");
        }
        setIsLoadingSlots(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [selectedDoctorId, commencingDate]);

  // Handle Date change (Today, Tomorrow, or custom calendar date)
  const handleDateChange = (newDate) => {
    if (!newDate) return;
    setCommencingDate(newDate);
    const today = getDateString(0);
    const tomorrow = getDateString(1);
    if (newDate === today) {
      setDateOffset(0);
    } else if (newDate === tomorrow) {
      setDateOffset(1);
    } else {
      setDateOffset(-1);
    }
    setErrorMsg("");
  };

  // Handle Charge Selection change
  const handleChargeChange = (e) => {
    const chId = e.target.value;
    setSelectedChargeId(chId);
    const found = doctorCharges.find((c) => String(c.id) === String(chId));
    if (found) {
      setChargeName(found.name);
      setChargeAmount(found.amount);
    }
  };

  // Slot pill click
  const handleSlotSelect = (s) => {
    if (s.isBooked) {
      setErrorMsg(`Slot ${s.startTime} - ${s.endTime} is already booked! Please select an available slot.`);
      return;
    }
    setErrorMsg("");
    setSelectedSlotId(s.slotId);
    setStartTime(s.startTime);
    setEndTime(s.endTime);
    setDuration(s.duration);
  };

  // Custom Start Time change with auto-duration sync
  const handleStartTimeChange = (val) => {
    setStartTime(val);
    setErrorMsg("");
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (timeRegex.test(val)) {
      const durMins = durationToMinutes(duration);
      const computedEndTime = minutesToTime(timeToMinutes(val) + durMins);
      setEndTime(computedEndTime);

      const matched = slots.find((s) => s.startTime === val);
      if (matched && !matched.isBooked) {
        setSelectedSlotId(matched.slotId);
      } else {
        setSelectedSlotId(0);
      }
    }
  };

  // Custom End Time change with auto-duration sync
  const handleEndTimeChange = (val) => {
    setEndTime(val);
    setErrorMsg("");
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (timeRegex.test(val) && timeRegex.test(startTime)) {
      const startMins = timeToMinutes(startTime);
      const endMins = timeToMinutes(val);
      if (endMins > startMins) {
        const diff = endMins - startMins;
        const durHours = Math.floor(diff / 60);
        const durRemainingMins = diff % 60;
        setDuration(
          `${String(durHours).padStart(2, "0")}:${String(durRemainingMins).padStart(2, "0")}`
        );
      }
    }
  };

  // Custom Duration change with auto-end time sync
  const handleDurationChange = (val) => {
    setDuration(val);
    setErrorMsg("");
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (timeRegex.test(startTime)) {
      const durMins = durationToMinutes(val);
      if (durMins > 0) {
        const computedEndTime = minutesToTime(timeToMinutes(startTime) + durMins);
        setEndTime(computedEndTime);
      }
    }
  };

  // Real-time Slot Availability Calculation
  const slotAvailability = useMemo(() => {
    if (!startTime || !endTime) {
      return { status: "unknown", message: "" };
    }

    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
      return {
        status: "invalid",
        message: "Invalid time format (HH:mm required)",
      };
    }

    const sStart = timeToMinutes(startTime);
    const sEnd = timeToMinutes(endTime);

    if (sStart >= sEnd) {
      return {
        status: "invalid",
        message: "End time must be after start time",
      };
    }

    const todayStr = getDateString(0);
    if (commencingDate < todayStr) {
      return {
        status: "invalid",
        message: "Cannot select a past date",
      };
    }

    if (commencingDate === todayStr) {
      const now = new Date();
      const currentMins = now.getHours() * 60 + now.getMinutes();
      if (sStart <= currentMins) {
        return {
          status: "past",
          message: "Selected time is in the past",
        };
      }
    }

    // Check conflict with doctor's real booked slots
    const conflict = slots.find((s) => {
      if (!s.isBooked) return false;
      const bStart = timeToMinutes(s.startTime);
      const bEnd = timeToMinutes(s.endTime);
      return sStart < bEnd && sEnd > bStart;
    });

    if (conflict) {
      return {
        status: "booked",
        message: `Slot Booked! (${conflict.startTime} - ${conflict.endTime}) is already occupied`,
        conflictingSlot: conflict,
      };
    }

    return {
      status: "available",
      message: "Slot Available",
    };
  }, [startTime, endTime, commencingDate, slots]);

  // Dynamic slot counts (aligned with dashboard)
  const availableSlotsCount = useMemo(() => {
    return slots.filter((s) => !s.isBooked).length;
  }, [slots]);

  const bookedSlotsCount = useMemo(() => {
    return slots.filter((s) => s.isBooked).length;
  }, [slots]);

  // Debounced Patient Search
  useEffect(() => {
    if (!patientQuery.trim() || selectedPatient) {
      setPatientList([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingPatient(true);
      const list = await searchPatients(patientQuery);
      setPatientList(list);
      setIsSearchingPatient(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [patientQuery, selectedPatient]);

  const handleSelectPatient = (p) => {
    setSelectedPatient(p);
    setPatientList([]);
    setPatientQuery("");
    setErrorMsg("");
  };

  const handleCreateNewPatient = async () => {
    const trimmedName = (newPatientData.name || "").trim();
    const trimmedMobile = (newPatientData.mobile || "").trim();

    if (!trimmedName) {
      setErrorMsg("Patient Full Name is required!");
      return;
    }
    if (!trimmedMobile || !/^[0-9]{10}$/.test(trimmedMobile)) {
      setErrorMsg("Please enter a valid 10-digit mobile number!");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg("");
    const res = await registerQuickPatient({
      ...newPatientData,
      name: trimmedName,
      mobile: trimmedMobile,
    });
    setIsSubmitting(false);

    if (res.success && res.patient) {
      setSelectedPatient(res.patient);
      setShowNewPatientForm(false);
      setErrorMsg("");
    } else {
      setErrorMsg(res.message || "Could not register patient.");
    }
  };

  // ─── FINAL BOOKING SUBMISSION WITH FULL DYNAMIC VALIDATION ───
  const handleBookNow = async () => {
    // 1. Patient validation
    if (!selectedPatient) {
      setErrorMsg("Please select or search a patient!");
      return;
    }

    // 2. Doctor validation
    if (!selectedDoctorId) {
      setErrorMsg("Please select a doctor!");
      return;
    }

    // 3. Date validation
    const todayStr = getDateString(0);
    if (!commencingDate) {
      setErrorMsg("Please select a date!");
      return;
    }
    if (commencingDate < todayStr) {
      setErrorMsg("Cannot select a past date! Please select today or an upcoming date.");
      return;
    }

    // 4. Timing validation
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
      setErrorMsg("Please enter a valid time format (HH:mm, e.g. 10:30 or 15:45)!");
      return;
    }

    const sStart = timeToMinutes(startTime);
    const sEnd = timeToMinutes(endTime);
    if (sStart >= sEnd) {
      setErrorMsg("End time must be after start time!");
      return;
    }

    if (commencingDate === todayStr) {
      const now = new Date();
      const currentMins = now.getHours() * 60 + now.getMinutes();
      if (sStart <= currentMins) {
        setErrorMsg("Selected time is in the past! Please select an upcoming slot.");
        return;
      }
    }

    // 5. Client conflict validation
    if (slotAvailability.status === "booked") {
      setErrorMsg(
        `Selected slot (${startTime} - ${endTime}) is unavailable! Doctor is already booked.`
      );
      return;
    }

    // 6. Charge validation
    if (!selectedChargeId) {
      setErrorMsg("Please select a Consultation Charge!");
      return;
    }

    const docObj =
      doctors.find((d) => String(d.id) === String(selectedDoctorId)) || doctors[0];

    setIsSubmitting(true);
    setErrorMsg("");

    // 7. Real-time server-side verification against current diary
    const availCheck = await checkSlotAvailability(
      selectedDoctorId,
      commencingDate,
      startTime,
      endTime,
      selectedSlotId || null
    );

    if (!availCheck.available) {
      setIsSubmitting(false);
      setErrorMsg(
        availCheck.message ||
          "Selected slot was found already booked on the server! Please select another slot."
      );
      // Refresh slots from server to reflect latest state
      fetchDiarySlots(selectedDoctorId, commencingDate).then(setSlots);
      return;
    }

    // 8. 100% Dynamic OPD Booking Payload (Exact schema from NewOpdDashboard.js)
    const exactPayload = {
      apmslotid: Number(selectedSlotId) || 0,
      appointment_charge: String(chargeAmount || "0"),
      charge_id: String(selectedChargeId || "0"),
      charge_name: String(chargeName || ""),
      commencing: commencingDate,
      condition_id: String(docObj?.specializationId || "0"),
      duration: duration || "00:10",
      endtime: endTime,
      patient_id: Number(selectedPatient.patientId),
      patientname: selectedPatient.patientName,
      practitioner_id: Number(docObj.id),
      practitioner_name: docObj.name,
      starttime: startTime,
      whopay: whoPay || "Self",
      apmt_as: appointmentType || "Walk",
      casuality: isCasuality ? 1 : 0,
      seenByDrid: Number(seenByDrId) || 0,
    };

    console.log("Submitting 100% Dynamic OPD Payload:", exactPayload);

    const result = await bookOpdAppointment(exactPayload);
    setIsSubmitting(false);

    if (result.success) {
      setSuccessData({
        patientName: selectedPatient.patientName,
        doctorName: docObj.name,
        date: commencingDate,
        startTime: startTime,
        endTime: endTime,
        charge: chargeAmount,
        chargeName: chargeName,
      });
      if (onBookingSuccess) onBookingSuccess(exactPayload);
    } else if (result.alreadyBooked) {
      setErrorMsg("Appointment already booked for the selected slot. Please select another slot.");
      fetchDiarySlots(selectedDoctorId, commencingDate).then(setSlots);
    } else {
      setErrorMsg(result.message || "Booking request failed on server.");
    }
  };

  // If Booked Successfully
  if (successData) {
    return (
      <div className="sc-quick-success">
        <div className="sc-quick-success-header">
          <FiCheckCircle size={18} color="#16a34a" />
          <span>OPD Appointment Confirmed!</span>
        </div>
        <div className="sc-quick-success-details">
          <div><strong>Patient:</strong> {successData.patientName}</div>
          <div><strong>Doctor:</strong> {successData.doctorName}</div>
          <div><strong>Charge:</strong> {successData.chargeName} (₹{successData.charge})</div>
          <div><strong>Date & Time:</strong> {successData.date} at {successData.startTime} - {successData.endTime}</div>
        </div>
        <div className="sc-quick-actions">
          <button className="sc-quick-btn-primary" onClick={openQueue}>
            📋 Open OPD Queue
          </button>
          <button
            className="sc-quick-btn-secondary"
            onClick={() => {
              setSuccessData(null);
              setSelectedPatient(null);
            }}
          >
            📅 Book Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sc-modal-style-widget">
      {/* ─── Header: Speciality & Doctor Selection (Dynamic) ─── */}
      <div className="sc-modal-header-strip">
        <div className="sc-modal-title">
          <span>Appointment : </span>
          {specializations.length > 0 && (
            <select
              className="sc-modal-speciality-select"
              value={selectedSpecialityId}
              onChange={(e) => handleSpecialityChange(e.target.value)}
              title="Filter by Speciality"
            >
              <option value="">All Specialities</option>
              {specializations.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.name}
                </option>
              ))}
            </select>
          )}

          <select
            className="sc-modal-header-doc-select"
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            title="Select Consultant"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.specializationName || "Consultant"})
              </option>
            ))}
          </select>
        </div>
        {onCancel && (
          <button className="sc-modal-close-icon" onClick={onCancel} title="Close">
            ✕
          </button>
        )}
      </div>

      <div className="sc-modal-content-body">
        {errorMsg && <div className="sc-quick-error">{errorMsg}</div>}

        {/* 1. Patient Selection */}
        <div className="sc-form-group">
          <label className="sc-modal-label">
            Patient Name<span className="sc-req">*</span>
          </label>
          {selectedPatient ? (
            <div className="sc-quick-selected-pill">
              <span className="sc-pill-text">
                👤 <strong>{selectedPatient.patientName}</strong> ({selectedPatient.uhid})
              </span>
              <button
                type="button"
                className="sc-quick-change-btn"
                onClick={() => setSelectedPatient(null)}
              >
                Change
              </button>
            </div>
          ) : showNewPatientForm ? (
            <div className="sc-quick-new-patient-box">
              <input
                type="text"
                placeholder="Patient Full Name *"
                value={newPatientData.name}
                onChange={(e) => setNewPatientData({ ...newPatientData, name: e.target.value })}
                className="sc-quick-input"
              />
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <input
                  type="text"
                  placeholder="Mobile (10 digits) *"
                  value={newPatientData.mobile}
                  onChange={(e) => setNewPatientData({ ...newPatientData, mobile: e.target.value })}
                  className="sc-quick-input"
                  style={{ width: "60%" }}
                  maxLength={10}
                />
                <input
                  type="text"
                  placeholder="Age"
                  value={newPatientData.age}
                  onChange={(e) => setNewPatientData({ ...newPatientData, age: e.target.value })}
                  className="sc-quick-input"
                  style={{ width: "40%" }}
                />
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className="sc-quick-btn-small"
                  onClick={handleCreateNewPatient}
                  disabled={isSubmitting}
                >
                  Save Patient
                </button>
                <button
                  type="button"
                  className="sc-quick-btn-small-sec"
                  onClick={() => setShowNewPatientForm(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div style={{ position: "relative" }}>
              <div className="sc-quick-input-wrap">
                <FiSearch size={14} color="#64748b" />
                <input
                  type="text"
                  className="sc-quick-input"
                  placeholder="Search Patient Name, Mobile or UHID..."
                  value={patientQuery}
                  onChange={(e) => setPatientQuery(e.target.value)}
                />
              </div>
              {isSearchingPatient && <div className="sc-quick-searching">Searching database...</div>}
              {patientList.length > 0 && (
                <div className="sc-quick-dropdown">
                  {patientList.slice(0, 5).map((p) => (
                    <div
                      key={p.patientId}
                      className="sc-quick-dropdown-item"
                      onClick={() => handleSelectPatient(p)}
                    >
                      <strong>{p.patientName}</strong>
                      <span>UHID: {p.uhid} {p.mobile ? `• 📞 ${p.mobile}` : ""}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ textAlign: "right", marginTop: 2 }}>
                <button
                  type="button"
                  className="sc-quick-add-link"
                  onClick={() => setShowNewPatientForm(true)}
                >
                  + Register New Patient
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 2. Date & Available Slots from Doctor's Real Schedule */}
        <div className="sc-form-group">
          <div className="sc-field-header-row">
            <label className="sc-modal-label">
              Date & Slots <span style={{ color: "#64748b", fontWeight: 400 }}>({commencingDate})</span>
            </label>
            <div className="sc-quick-date-tabs" style={{ alignItems: "center" }}>
              <button
                type="button"
                className={`sc-quick-date-tab ${dateOffset === 0 ? "active" : ""}`}
                onClick={() => handleDateChange(getDateString(0))}
              >
                Today
              </button>
              <button
                type="button"
                className={`sc-quick-date-tab ${dateOffset === 1 ? "active" : ""}`}
                onClick={() => handleDateChange(getDateString(1))}
              >
                Tomorrow
              </button>
              <input
                type="date"
                className="sc-quick-date-picker"
                min={getDateString(0)}
                value={commencingDate}
                onChange={(e) => handleDateChange(e.target.value)}
                title="Select custom appointment date"
              />
            </div>
          </div>

          {/* Status summary capsule matching OPD Dashboard */}
          {slots.length > 0 && (
            <div className="sc-dash-stats-row">
              <span className="sc-stat-pill available">Available {availableSlotsCount}</span>
              <span className="sc-stat-pill booked">Booked {bookedSlotsCount}</span>
            </div>
          )}

          <div className="sc-quick-slots-grid">
            {isLoadingSlots ? (
              <span style={{ fontSize: 11, color: "#64748b" }}>Loading doctor diary slots...</span>
            ) : slots.length === 0 ? (
              <span style={{ fontSize: 11, color: "#94a3b8" }}>
                No predefined slots on doctor's diary for this date. Enter custom time below.
              </span>
            ) : (
              slots.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`sc-quick-slot-pill ${
                    s.isBooked
                      ? "booked"
                      : startTime === s.startTime
                      ? "selected"
                      : ""
                  }`}
                  onClick={() => handleSlotSelect(s)}
                  title={
                    s.isBooked
                      ? `Booked (${s.startTime} - ${s.endTime})`
                      : `Available (${s.startTime} - ${s.endTime})`
                  }
                  disabled={s.isBooked}
                >
                  {s.startTime} {s.isBooked && "✕"}
                </button>
              ))
            )}
          </div>
        </div>

        {/* 3. Start Time*, End Time*, Duration*, Is Casuality */}
        <div className="sc-time-row">
          <div className="sc-time-col">
            <label className="sc-modal-label">
              Start Time<span className="sc-req">*</span>
            </label>
            <input
              type="text"
              className="sc-modal-input"
              value={startTime}
              onChange={(e) => handleStartTimeChange(e.target.value)}
              placeholder="HH:mm"
            />
          </div>

          <div className="sc-time-col">
            <label className="sc-modal-label">
              End Time<span className="sc-req">*</span>
            </label>
            <input
              type="text"
              className="sc-modal-input"
              value={endTime}
              onChange={(e) => handleEndTimeChange(e.target.value)}
              placeholder="HH:mm"
            />
          </div>

          <div className="sc-time-col">
            <label className="sc-modal-label">
              Duration<span className="sc-req">*</span>
            </label>
            <input
              type="text"
              className="sc-modal-input"
              value={duration}
              onChange={(e) => handleDurationChange(e.target.value)}
              placeholder="00:10"
            />
          </div>

          <div className="sc-time-col sc-casuality-col">
            <label className="sc-checkbox-label">
              <input
                type="checkbox"
                checked={isCasuality}
                onChange={(e) => setIsCasuality(e.target.checked)}
              />
              <span>Is Casuality</span>
            </label>
          </div>
        </div>

        {/* Real-time Slot Availability Badge */}
        <div style={{ marginTop: -4, marginBottom: 8 }}>
          {slotAvailability.status === "available" && (
            <span className="sc-slot-status-badge available">
              ✓ Slot Available ({startTime} - {endTime})
            </span>
          )}
          {slotAvailability.status === "booked" && (
            <span className="sc-slot-status-badge unavailable">
              ✕ {slotAvailability.message}
            </span>
          )}
          {slotAvailability.status === "past" && (
            <span className="sc-slot-status-badge warning">
              ⚠️ {slotAvailability.message}
            </span>
          )}
          {slotAvailability.status === "invalid" && (
            <span className="sc-slot-status-badge unavailable">
              ⚠️ {slotAvailability.message}
            </span>
          )}
        </div>

        {/* 4. Charge Name* & Fee (Dynamic from Doctor) */}
        <div className="sc-form-group">
          <div className="sc-field-header-row">
            <label className="sc-modal-label">
              Charge Name<span className="sc-req">*</span>
            </label>
            {chargeAmount !== "" && (
              <span className="sc-charge-amount-badge">
                Fee: ₹{chargeAmount}
              </span>
            )}
          </div>
          <select
            className="sc-modal-select sc-charge-select"
            value={selectedChargeId}
            onChange={handleChargeChange}
          >
            <option value="">Select Charge</option>
            {doctorCharges.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name} — ₹{ch.amount}
              </option>
            ))}
          </select>
        </div>

        {/* 5. Who will Pay & Appointment Type */}
        <div className="sc-pay-row">
          <div className="sc-form-group-sub" style={{ flex: 1.2 }}>
            <label className="sc-modal-label">Who will Pay</label>
            <div className="sc-radio-inline">
              <label className="sc-radio-item">
                <input
                  type="radio"
                  name="whopay"
                  value="Self"
                  checked={whoPay === "Self" || whoPay === "Patient (Self)"}
                  onChange={() => setWhoPay("Self")}
                />
                <span>Patient (Self)</span>
              </label>
              <label className="sc-radio-item">
                <input
                  type="radio"
                  name="whopay"
                  value="Client"
                  checked={whoPay === "Client" || whoPay === "Third Party"}
                  onChange={() => setWhoPay("Client")}
                />
                <span>Third Party</span>
              </label>
            </div>
          </div>

          <div className="sc-form-group-sub" style={{ flex: 0.8 }}>
            <label className="sc-modal-label">Appointment Type</label>
            <select
              className="sc-modal-select"
              value={appointmentType}
              onChange={(e) => setAppointmentType(e.target.value)}
            >
              <option value="Walk">Walk</option>
              <option value="Followup">Followup</option>
              <option value="Emergency">Emergency</option>
              <option value="Phone">Phone</option>
              <option value="Video">Video</option>
            </select>
          </div>
        </div>

        {/* 6. Action Button */}
        <div className="sc-modal-footer-strip">
          <button
            type="button"
            className="sc-btn-book-primary-full"
            onClick={handleBookNow}
            disabled={isSubmitting || !selectedPatient || slotAvailability.status === "booked"}
          >
            {isSubmitting ? "Booking in progress..." : "Book without Payment"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuickBookingWidget;
