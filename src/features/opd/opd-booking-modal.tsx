/* These effects synchronize server-backed form state when a modal or appointment changes. */
/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { swal } from "../../components/ui";
import { fonts, colors as ThemeColors, type AppThemeName } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import {
  bookOpdAppointment,
  isOpdPatientAdmitted,
  loadOpdChargeMasters,
  loadOpdPractitioners,
  loadPatientTreatmentEpisodes,
  normalizeOpdPatient,
  searchOpdPatients,
} from "../../services/opd";
import { PatientRegistration } from "../ipd/patient-registration";
import type { OpdAppointmentSlot, OpdDoctorOption, OpdPatientInfo } from "./types";

interface OpdBookingModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialDate?: string;
  doctors: OpdDoctorOption[];
  preselectedPatient?: OpdPatientInfo | null;
  preselectedDoctorId?: string;
  preselectedSlotTime?: string;
  preselectedSlot?: OpdAppointmentSlot | null;
}

interface ChargeOption {
  id: string | number;
  name: string;
  amount: number;
}

const DEFAULT_CHARGES: ChargeOption[] = [
  { id: "c1", name: "OPD FOLLOWUP CHARGE", amount: 0 },
  { id: "c2", name: "OPD Consultant Charges", amount: 500 },
  { id: "c3", name: "OPD Consultant Charges (ekta)", amount: 500 },
  { id: "c4", name: "General Consultation", amount: 300 },
  { id: "c5", name: "Emergency OPD Charge", amount: 1000 },
];

const APPOINTMENT_TYPES = ["Walk", "Phone", "Video"] as const;

export function OpdBookingModal({
  visible,
  onClose,
  onSuccess,
  initialDate,
  doctors,
  preselectedPatient,
  preselectedDoctorId,
  preselectedSlotTime,
  preselectedSlot,
}: OpdBookingModalProps) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isCompact = screenWidth < 680;

  // Active Doctors
  const [loadedDoctors, setLoadedDoctors] = useState<OpdDoctorOption[]>([]);
  useEffect(() => {
    if (visible && doctors.length === 0) {
      loadOpdPractitioners()
        .then((docs) => {
          if (docs.length > 0) setLoadedDoctors(docs);
        })
        .catch(() => {});
    }
  }, [visible, doctors.length]);

  const activeDoctors = doctors.length > 0 ? doctors : loadedDoctors;

  // Consulting Doctor (for Appointment Header & Seen By default)
  const initialDoctorId =
    preselectedSlot?.practitionerId ||
    preselectedDoctorId ||
    activeDoctors[0]?.id ||
    "";
  const [consultingDoctorId, setConsultingDoctorId] = useState<string>(initialDoctorId);

  const consultingDoctorObj = useMemo(
    () => activeDoctors.find((d) => String(d.id) === String(consultingDoctorId)) || activeDoctors[0] || null,
    [activeDoctors, consultingDoctorId],
  );

  // Form Fields (Exact 1:1 match with web #bookAppointment modal)
  const [patient, setPatient] = useState<OpdPatientInfo | null>(preselectedPatient || null);
  const [startTime, setStartTime] = useState<string>("10:00");
  const [endTime, setEndTime] = useState<string>("10:10");
  const [duration, setDuration] = useState<string>("00:10");
  const [isCasuality, setIsCasuality] = useState<boolean>(false);
  const [whoPay, setWhoPay] = useState<"Patient (Self)" | "Third Party">("Patient (Self)");
  const [selectedCharge, setSelectedCharge] = useState<ChargeOption>(DEFAULT_CHARGES[0]);
  const [appointmentType, setAppointmentType] = useState<string>("Walk");
  const [seenByDoctorId, setSeenByDoctorId] = useState<string>(initialDoctorId);
  const [treatmentEpisode, setTreatmentEpisode] = useState<string>("");
  const [treatmentEpisodeId, setTreatmentEpisodeId] = useState<number | string>(0);
  const [treatmentEpisodesList, setTreatmentEpisodesList] = useState<{ id: number; treatmentEpisode: string }[]>([]);

  // Sub-Pickers / Modals
  const [patientSearchVisible, setPatientSearchVisible] = useState(false);
  const [chargePickerVisible, setChargePickerVisible] = useState(false);
  const [seenByPickerVisible, setSeenByPickerVisible] = useState(false);
  const [episodePickerVisible, setEpisodePickerVisible] = useState(false);
  const [typePickerVisible, setTypePickerVisible] = useState(false);

  // Charges Master List
  const [chargesList, setChargesList] = useState<ChargeOption[]>(DEFAULT_CHARGES);
  const [loadingCharges, setLoadingCharges] = useState(false);

  // Submission State
  const [submittingWithPayment, setSubmittingWithPayment] = useState(false);
  const [submittingWithoutPayment, setSubmittingWithoutPayment] = useState(false);

  // Take Payment Modal (1:1 Web #withPaymentBooking + #multiPaymodePaymentOPD)
  const [takePaymentVisible, setTakePaymentVisible] = useState(false);
  const [recordPaymentVisible, setRecordPaymentVisible] = useState(false);
  const [paymentMode, setPaymentMode] = useState<string>("Cash");
  const [discountType, setDiscountType] = useState<"None" | "Rupees" | "Percentage">("None");
  const [discountInput, setDiscountInput] = useState("0");
  const [paymentReceivedInput, setPaymentReceivedInput] = useState("0");
  const [payNoteInput, setPayNoteInput] = useState("");
  const [referralType, setReferralType] = useState("Doctor");
  const [referredBy, setReferredBy] = useState("");

  // Record Payment (Split / Multi-Paymode) state matching web multiPartPayment
  const [showAddPaymode, setShowAddPaymode] = useState(false);
  const [partPaymode, setPartPaymode] = useState<string>("");
  const [partPaymentNote, setPartPaymentNote] = useState("");
  const [partPaymentAmt, setPartPaymentAmt] = useState("");
  const [multiPartPayment, setMultiPartPayment] = useState<
    { id: string; paymode: string; payamount: string; defPayAmount: string; defPayNote: string }[]
  >([]);

  // Handler when a patient is selected from PatientsModal or preselected
  const handleSelectPatient = useCallback(
    async (selectedPatient: OpdPatientInfo) => {
      setPatient(selectedPatient);
      setPatientSearchVisible(false);

      const raw = selectedPatient.raw || {};
      const rawTpId =
        selectedPatient.thirdPartyId ??
        raw.third_party_name_id ??
        raw.third_party_type_id ??
        raw.tpid ??
        raw.thirdPartyId ??
        0;
      const tpId = Number(rawTpId) > 0 ? Number(rawTpId) : 0;
      const rawCampId = selectedPatient.campId ?? raw.campid ?? raw.campId ?? 0;
      const campId = Number(rawCampId) > 0 ? Number(rawCampId) : 0;

      // 1. Who will Pay logic matching web:
      // If patient has third party insurance/TPA, set to "Third Party"; otherwise "Patient (Self)"
      const isThirdParty = tpId > 0;
      const updatedWhoPay: "Patient (Self)" | "Third Party" = isThirdParty ? "Third Party" : "Patient (Self)";
      setWhoPay(updatedWhoPay);

      // 2. IPD Admit Check matching web selectPatientHandler
      const pId = selectedPatient.patientId || selectedPatient.uhid;
      if (pId) {
        try {
          const isAdmitted = await isOpdPatientAdmitted(pId);
          if (isAdmitted) {
            swal.warning("Patient Admitted", "Patient already admitted in IPD...!");
          }
        } catch {
          // continue
        }
      }

      // 3. Reload charges with patient's thirdPartyId, campId, and active doctor
      setLoadingCharges(true);
      const activeDocId = seenByDoctorId || consultingDoctorId || activeDoctors[0]?.id || 0;
      try {
        const items = await loadOpdChargeMasters(0, "", tpId, campId, activeDocId);
        if (items && items.length > 0) {
          const mapped: ChargeOption[] = items.map((item, idx) => ({
            id: String(item.id ?? item.chargeId ?? `c-${idx}`),
            name: String(item.name || item.chargeName || "Consultation Charge"),
            amount: Number(item.amount ?? item.rate ?? item.charge_amount ?? 0),
          }));
          setChargesList(mapped);
          const defaultCharge =
            mapped.find((c) => /appointment|consult/i.test(c.name)) || mapped[0];
          setSelectedCharge(defaultCharge);
        }
      } catch {
        // Fallback already handled
      } finally {
        setLoadingCharges(false);
      }

      // 4. Reload Treatment Episodes
      const payMode = isThirdParty ? "Third Party" : "Self";
      try {
        const eps = await loadPatientTreatmentEpisodes(pId, payMode);
        setTreatmentEpisodesList(eps);
        if (eps.length > 0) {
          setTreatmentEpisode(eps[0].treatmentEpisode);
          setTreatmentEpisodeId(eps[0].id);
        } else {
          setTreatmentEpisode("");
          setTreatmentEpisodeId(0);
        }
      } catch {
        setTreatmentEpisodesList([]);
        setTreatmentEpisode("");
        setTreatmentEpisodeId(0);
      }
    },
    [consultingDoctorId, seenByDoctorId, activeDoctors],
  );

  // Handler when user manually toggles "Who will Pay" radio buttons
  const handleWhoPayChange = useCallback(
    async (mode: "Patient (Self)" | "Third Party") => {
      setWhoPay(mode);
      const raw = patient?.raw || {};
      const rawTpId =
        patient?.thirdPartyId ??
        raw.third_party_name_id ??
        raw.third_party_type_id ??
        raw.tpid ??
        raw.thirdPartyId ??
        0;
      const tpId = mode === "Third Party" ? (Number(rawTpId) > 0 ? Number(rawTpId) : 1) : 0;
      const rawCampId = patient?.campId ?? raw.campid ?? raw.campId ?? 0;
      const campId = Number(rawCampId) > 0 ? Number(rawCampId) : 0;
      const activeDocId = seenByDoctorId || consultingDoctorId || activeDoctors[0]?.id || 0;

      // Re-fetch charges with updated tpId
      setLoadingCharges(true);
      try {
        const items = await loadOpdChargeMasters(0, "", tpId, campId, activeDocId);
        if (items && items.length > 0) {
          const mapped: ChargeOption[] = items.map((item, idx) => ({
            id: String(item.id ?? item.chargeId ?? `c-${idx}`),
            name: String(item.name || item.chargeName || "Consultation Charge"),
            amount: Number(item.amount ?? item.rate ?? item.charge_amount ?? 0),
          }));
          setChargesList(mapped);
          const defaultCharge =
            mapped.find((c) => /appointment|consult/i.test(c.name)) || mapped[0];
          setSelectedCharge(defaultCharge);
        }
      } catch {
        // Handled
      } finally {
        setLoadingCharges(false);
      }

      // Re-fetch episodes with updated payMode
      if (patient?.patientId) {
        const payMode = mode === "Third Party" ? "Third Party" : "Self";
        try {
          const eps = await loadPatientTreatmentEpisodes(patient.patientId, payMode);
          setTreatmentEpisodesList(eps);
          if (eps.length > 0) {
            setTreatmentEpisode(eps[0].treatmentEpisode);
            setTreatmentEpisodeId(eps[0].id);
          } else {
            setTreatmentEpisode("");
            setTreatmentEpisodeId(0);
          }
        } catch {
          setTreatmentEpisodesList([]);
          setTreatmentEpisode("");
          setTreatmentEpisodeId(0);
        }
      }
    },
    [patient, seenByDoctorId, consultingDoctorId, activeDoctors],
  );

  // Prefill times and doctor when modal becomes visible or slot changes
  useEffect(() => {
    if (!visible) return;

    if (preselectedPatient) {
      handleSelectPatient(preselectedPatient);
    }

    const docId = preselectedSlot?.practitionerId || preselectedDoctorId || activeDoctors[0]?.id || "";
    if (docId) {
      setConsultingDoctorId(docId);
      setSeenByDoctorId(docId);
    }

    if (preselectedSlot) {
      const sTime = preselectedSlot.startTime || "10:00";
      const eTime = preselectedSlot.endTime || "10:10";
      setStartTime(sTime);
      setEndTime(eTime);
      setDuration((preselectedSlot as any)?.duration || calculateDuration(sTime, eTime));
    } else if (preselectedSlotTime) {
      setStartTime(preselectedSlotTime);
      const computedEnd = addMinutesToTime(preselectedSlotTime, 10);
      setEndTime(computedEnd);
      setDuration("00:10");
    } else {
      const now = new Date();
      const curH = String(now.getHours()).padStart(2, "0");
      const curM = String(Math.floor(now.getMinutes() / 10) * 10).padStart(2, "0");
      const curTime = `${curH}:${curM}`;
      setStartTime(curTime);
      setEndTime(addMinutesToTime(curTime, 10));
      setDuration("00:10");
    }

    // Load available charges if patient not already selected
    if (!preselectedPatient) {
      setLoadingCharges(true);
      const activeDocId = docId || activeDoctors[0]?.id || 0;
      loadOpdChargeMasters(0, "", 0, 0, activeDocId)
        .then((items) => {
          if (items && items.length > 0) {
            const mapped: ChargeOption[] = items.map((item, idx) => ({
              id: String(item.id ?? item.chargeId ?? `c-${idx}`),
              name: String(item.name || item.chargeName || "Consultation Charge"),
              amount: Number(item.amount ?? item.rate ?? item.charge_amount ?? 0),
            }));
            setChargesList(mapped);
            setSelectedCharge(mapped[0]);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingCharges(false));
    }
  }, [visible, preselectedSlot, preselectedSlotTime, preselectedDoctorId, preselectedPatient, activeDoctors, handleSelectPatient]);

  function showInsideModalAlert(title: string, message: string, onOk?: () => void) {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && typeof window.alert === "function") {
        window.alert(`${title}\n\n${message}`);
      }
      onOk?.();
      return;
    }
    Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
  }

  const baseChargeAmt = Number(selectedCharge?.amount || 0);
  const rawDiscVal = Math.max(0, Number(discountInput || 0));
  const computedDiscountAmt =
    discountType === "Percentage"
      ? Math.min(baseChargeAmt, Number(((baseChargeAmt * Math.min(100, rawDiscVal)) / 100).toFixed(2)))
      : discountType === "Rupees"
      ? Math.min(baseChargeAmt, rawDiscVal)
      : 0;
  const computedBalanceToPay = Math.max(0, Number((baseChargeAmt - computedDiscountAmt).toFixed(2)));

  // Open Take Payment modal before booking with payment (matching web openBookWithPaymentModal)
  function handleOpenTakePayment() {
    if (!patient) {
      showInsideModalAlert("Patient Required", "Please Select Patient...!");
      return;
    }
    if (!selectedCharge?.name) {
      showInsideModalAlert("Charge Required", "Please Select Charge...!");
      return;
    }
    const docId = seenByDoctorId || consultingDoctorId || activeDoctors[0]?.id || "";
    const doctorObj = activeDoctors.find((d) => String(d.id) === String(docId)) || consultingDoctorObj;
    if (!doctorObj) {
      showInsideModalAlert("Practitioner Required", "Please Select Practitioner...!");
      return;
    }
    setPaymentMode("Cash");
    setDiscountType("None");
    setDiscountInput("0");
    setPaymentReceivedInput(String(Number(selectedCharge.amount || 0)));
    setPayNoteInput("");
    setReferralType("Doctor");
    setReferredBy(doctorObj.name || "");
    setMultiPartPayment([]);
    setShowAddPaymode(false);
    setPartPaymode("");
    setPartPaymentNote("");
    setPartPaymentAmt("");
    setRecordPaymentVisible(false);
    setTakePaymentVisible(true);
  }

  // Validate Take Payment inputs & open Record Payment modal (1:1 Web getPaymentInfo)
  function handleProceedToRecordPayment() {
    if (!paymentMode || paymentMode === "0") {
      showInsideModalAlert("Paymode Required", "Please Select Paymode...!");
      return;
    }
    const noteTrimmed = payNoteInput.trim();
    if (
      paymentMode === "DCard" ||
      paymentMode === "Cheque" ||
      paymentMode === "prepayment" ||
      paymentMode === "Credit"
    ) {
      if (!noteTrimmed) {
        const label =
          paymentMode === "DCard"
            ? "Card Number"
            : paymentMode === "Cheque"
            ? "Cheque Number"
            : "Paynote";
        showInsideModalAlert("Details Required", `Please Enter ${label}...!`);
        return;
      }
    } else if (paymentMode === "UPI" || paymentMode === "NEFT") {
      if (!noteTrimmed) {
        showInsideModalAlert("Transaction No. Required", "Please Enter Transaction No...!");
        return;
      }
    }

    const received =
      paymentMode === "Credit"
        ? 0
        : Math.max(0, Number.parseFloat(paymentReceivedInput || String(computedBalanceToPay)) || 0);
    const formattedAmt = received.toFixed(2);

    setMultiPartPayment([
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        paymode: paymentMode,
        payamount: formattedAmt,
        defPayAmount: formattedAmt,
        defPayNote: noteTrimmed,
      },
    ]);
    setShowAddPaymode(false);
    setPartPaymode("");
    setPartPaymentNote("");
    setPartPaymentAmt("");
    setTakePaymentVisible(false);
    setRecordPaymentVisible(true);
  }

  function handleAddPartPayment() {
    if (!partPaymode) {
      showInsideModalAlert("Paymode Required", "Please Select Paymode...!");
      return;
    }
    const amtNum = Number.parseFloat(partPaymentAmt || "0");
    if (!partPaymentAmt || Number.isNaN(amtNum) || amtNum <= 0) {
      showInsideModalAlert("Amount Required", "Please Enter Payamount...!");
      return;
    }
    if ((partPaymode === "Cheque" || partPaymode === "UPI") && !partPaymentNote.trim()) {
      showInsideModalAlert("Paynote Required", "Please Enter Paynote...!");
      return;
    }
    if (multiPartPayment.some((p) => p.paymode === partPaymode)) {
      showInsideModalAlert("Duplicate Paymode", "Please Select Diffrent Paymode...!");
      return;
    }
    const maxPayAmt =
      paymentMode === "Credit"
        ? 0
        : Math.max(0, Number.parseFloat(paymentReceivedInput || String(computedBalanceToPay)) || 0);
    const currentSum = multiPartPayment.reduce((acc, p) => acc + (Number(p.payamount) || 0), 0);
    if (currentSum + amtNum > maxPayAmt + 0.001) {
      showInsideModalAlert("Amount Exceeded", "Amount Exceeded Actual Payment Amount...!");
      setPartPaymentAmt("");
      return;
    }
    const formatted = amtNum.toFixed(2);
    setMultiPartPayment((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        paymode: partPaymode,
        payamount: formatted,
        defPayAmount: formatted,
        defPayNote: partPaymentNote.trim(),
      },
    ]);
    setPartPaymode("");
    setPartPaymentNote("");
    setPartPaymentAmt("");
  }

  function handleUpdatePartPayamount(itemId: string, newVal: string) {
    const maxPayAmt =
      paymentMode === "Credit"
        ? 0
        : Math.max(0, Number.parseFloat(paymentReceivedInput || String(computedBalanceToPay)) || 0);
    setMultiPartPayment((prev) => {
      const next = prev.map((p) => (p.id === itemId ? { ...p, payamount: newVal } : p));
      const gross = next.reduce((acc, p) => acc + (Number.parseFloat(p.payamount) || 0), 0);
      if (gross > maxPayAmt + 0.001) {
        showInsideModalAlert("Amount Exceeded", "Amount Exceeded Actual Payment Amount...!");
        return prev.map((p) => ({ ...p, payamount: p.defPayAmount }));
      }
      return next;
    });
  }

  function handleDeletePartPayment(idx: number) {
    Alert.alert("Delete Payment Entry", "Do you really want to delete this payment entry?", [
      { text: "No", style: "cancel" },
      {
        text: "Yes",
        style: "destructive",
        onPress: () => {
          setMultiPartPayment((prev) => {
            const next = prev.filter((_, i) => i !== idx);
            if (next.length === 0) return [];
            const maxPayAmt =
              paymentMode === "Credit"
                ? 0
                : Math.max(0, Number.parseFloat(paymentReceivedInput || String(computedBalanceToPay)) || 0);
            const splitAmt = (maxPayAmt / next.length).toFixed(2);
            return next.map((p) => ({
              ...p,
              payamount: splitAmt,
              defPayAmount: splitAmt,
            }));
          });
        },
      },
    ]);
  }

  // Handler for booking submission
  async function handleBook(
    withPayment: boolean,
    paymentDetails?: {
      paymentMode: string;
      payNote: string;
      discountAmount: number;
      discountType?: "NONE" | "PERCENT" | "AMOUNT";
      discountValue?: number;
      partPayments?: {
        paymentType: string;
        amount: number;
        payNote: string;
        chequeno?: string;
      }[];
    },
  ) {
    if (!patient) {
      showInsideModalAlert("Patient Required", "Please Select Patient...!");
      return;
    }

    if (!selectedCharge?.name) {
      showInsideModalAlert("Charge Required", "Please Select Charge...!");
      return;
    }

    const docId = seenByDoctorId || consultingDoctorId || activeDoctors[0]?.id || "";
    const doctorObj = activeDoctors.find((d) => String(d.id) === String(docId)) || consultingDoctorObj;
    if (!doctorObj) {
      showInsideModalAlert("Practitioner Required", "Please Select Practitioner...!");
      return;
    }

    const appDate = initialDate || new Date().toISOString().split("T")[0];

    if (withPayment) {
      setSubmittingWithPayment(true);
    } else {
      setSubmittingWithoutPayment(true);
    }

    try {
      const tpId =
        whoPay === "Third Party"
          ? Number(patient.thirdPartyId || patient.raw?.third_party_name_id || 0)
          : 0;
      const result = await bookOpdAppointment({
        patientId: patient.patientId || patient.uhid,
        patientName: patient.name,
        practitionerId: doctorObj.id,
        practitionerName: doctorObj.name,
        appointmentDate: appDate,
        startTime,
        endTime,
        duration: duration || "00:10",
        slotId:
          Number(
            preselectedSlot?.raw?.slot_id ??
              (preselectedSlot as any)?.slotId ??
              preselectedSlot?.raw?.apmslotid ??
              preselectedSlot?.raw?.slotid ??
              preselectedSlot?.raw?.id ??
              preselectedSlot?.appointmentId ??
              0,
          ) || 0,
        appointmentType,
        whopay: whoPay === "Third Party" ? "Third Party" : "Client",
        chargeAmount: selectedCharge.amount,
        chargeId: selectedCharge.id,
        chargeName: selectedCharge.name,
        isCasuality,
        seenByDoctorId: docId,
        conditionId: doctorObj.specializationId || "0",
        treatmentEpisodeId: treatmentEpisodeId || 0,
        withPayment,
        paymentMode: paymentDetails?.paymentMode,
        payNote: paymentDetails?.payNote,
        discountAmount: paymentDetails?.discountAmount,
        discountType: paymentDetails?.discountType,
        discountValue: paymentDetails?.discountValue,
        partPayments: paymentDetails?.partPayments,
        thirdPartyId: tpId,
      });

      if (result.success) {
        setTakePaymentVisible(false);
        setRecordPaymentVisible(false);
        onSuccess();
        onClose();
        setTimeout(() => {
          swal.success(
            "Appointment Booked",
            `Appointment booked successfully for ${patient.name} with ${doctorObj.name} (${withPayment ? "With Payment" : "Without Payment"}).`,
          );
        }, 120);
      } else {
        showInsideModalAlert("Booking Failed", result.message || "Failed to book appointment.");
      }
    } catch (err: any) {
      showInsideModalAlert(
        "Booking Error",
        err?.message || "Something went wrong while booking appointment.",
      );
    } finally {
      setSubmittingWithPayment(false);
      setSubmittingWithoutPayment(false);
    }
  }

  const seenByDoctorName = useMemo(() => {
    const doc = activeDoctors.find((d) => String(d.id) === String(seenByDoctorId));
    return doc?.name || consultingDoctorObj?.name || "Select Seen By Practitioner";
  }, [activeDoctors, seenByDoctorId, consultingDoctorObj]);

  const doctorHeaderName = consultingDoctorObj?.name || "Dr. A meghna";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={s.modalOverlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            s.modalCard,
            isCompact ? s.modalCardCompact : s.modalCardWide,
            { height: isCompact ? Math.min(screenHeight * 0.88, 620) : 600 },
          ]}
        >
          {/* Web-matching Modal Header */}
          <View style={s.modalHeader}>
            <Text style={s.modalTitle} numberOfLines={1}>
              Appointment : {doctorHeaderName}
            </Text>
            <Pressable
              onPress={onClose}
              style={s.closeButton}
              accessibilityLabel="Close Modal"
              hitSlop={10}
            >
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          {/* Fully Scrollable Form Container */}
          <ScrollView
            style={s.modalScrollView}
            contentContainerStyle={s.modalScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            bounces={false}
          >
            {/* Top Tab: Book Appointment (matches active pill tab on web) */}
            <View style={s.tabBarContainer}>
              <View style={s.activeTabBadge}>
                <Text style={s.activeTabBadgeText}>Book Appointment</Text>
              </View>
            </View>

            {/* Form Fields: EXACT WEB 1:1 REPLICA */}
            <View style={s.formContainer}>
              {/* Field 1: Patient Name* */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>
                  Patient Name<Text style={s.requiredStar}>*</Text>
                </Text>
                <Pressable
                  onPress={() => setPatientSearchVisible(true)}
                  style={[s.inputBox, patient ? s.inputBoxSelected : null]}
                >
                  <View style={s.inputBoxInner}>
                    <Text
                      style={[s.inputText, !patient && s.inputPlaceholder]}
                      numberOfLines={1}
                    >
                      {patient ? `${patient.name} (${patient.uhid || patient.patientId})` : "Select Patient"}
                    </Text>
                    <Ionicons name="search" size={17} color={patient ? c.primary : c.muted} />
                  </View>
                </Pressable>
              </View>

              {/* Field 2, 3, 4: Start Time*, End Time*, Duration* (In ONE clean 3-col row on BOTH mobile & desktop) */}
              <View style={s.timeRow}>
                {/* Start Time* */}
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>
                    Start Time<Text style={s.requiredStar}>*</Text>
                  </Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>{startTime}</Text>
                  </View>
                </View>

                {/* End Time* */}
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>
                    End Time<Text style={s.requiredStar}>*</Text>
                  </Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>{endTime}</Text>
                  </View>
                </View>

                {/* Duration* */}
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>
                    Duration<Text style={s.requiredStar}>*</Text>
                  </Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>{duration}</Text>
                  </View>
                </View>
              </View>

              {/* Field 5: Is Casuality Checkbox */}
              <Pressable
                onPress={() => setIsCasuality(!isCasuality)}
                style={s.checkboxRow}
              >
                <View style={[s.checkboxBox, isCasuality && s.checkboxBoxChecked]}>
                  {isCasuality && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                </View>
                <Text style={s.checkboxLabel}>Is Casuality</Text>
              </Pressable>

              {/* Field 6: Who will Pay (Radio buttons) */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>Who will Pay</Text>
                <View style={s.radioRow}>
                  <Pressable
                    onPress={() => handleWhoPayChange("Patient (Self)")}
                    style={s.radioOption}
                  >
                    <View style={[s.radioOuter, whoPay === "Patient (Self)" && s.radioOuterActive]}>
                      {whoPay === "Patient (Self)" && <View style={s.radioInner} />}
                    </View>
                    <Text style={s.radioText}>Patient (Self)</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => handleWhoPayChange("Third Party")}
                    style={[s.radioOption, { marginLeft: 20 }]}
                  >
                    <View style={[s.radioOuter, whoPay === "Third Party" && s.radioOuterActive]}>
                      {whoPay === "Third Party" && <View style={s.radioInner} />}
                    </View>
                    <Text style={s.radioText} numberOfLines={1}>
                      Third Party{patient?.thirdPartyCompanyName ? ` (${patient.thirdPartyCompanyName})` : ""}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* Field 7: Charge Name* */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>
                  Charge Name<Text style={s.requiredStar}>*</Text>
                </Text>
                <Pressable
                  onPress={() => setChargePickerVisible(true)}
                  style={s.inputBox}
                >
                  <View style={s.inputBoxInner}>
                    <Text style={s.inputText} numberOfLines={1}>
                      {selectedCharge?.name
                        ? `${selectedCharge.name} ${selectedCharge.amount > 0 ? `(₹${selectedCharge.amount})` : ""}`
                        : "Select Charge"}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={c.muted} />
                  </View>
                </Pressable>
              </View>

              {/* Field 8: Appointment Type */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>Appointment Type</Text>
                <Pressable
                  onPress={() => setTypePickerVisible(true)}
                  style={s.inputBox}
                >
                  <View style={s.inputBoxInner}>
                    <Text style={s.inputText}>{appointmentType}</Text>
                    <Ionicons name="chevron-down" size={16} color={c.muted} />
                  </View>
                </Pressable>
              </View>

              {/* Field 9: Seen By */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>Seen By</Text>
                <Pressable
                  onPress={() => setSeenByPickerVisible(true)}
                  style={s.inputBox}
                >
                  <View style={s.inputBoxInner}>
                    <Text style={s.inputText} numberOfLines={1}>
                      {seenByDoctorName}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={c.muted} />
                  </View>
                </Pressable>
              </View>

              {/* Field 10: Treatment Episode */}
              <View style={s.formFieldCol}>
                <Text style={s.fieldLabel}>Treatment Episode</Text>
                <Pressable
                  onPress={() => setEpisodePickerVisible(true)}
                  style={s.inputBox}
                >
                  <View style={s.inputBoxInner}>
                    <Text
                      style={[s.inputText, !treatmentEpisode && s.inputPlaceholder]}
                      numberOfLines={1}
                    >
                      {treatmentEpisode || "Select Treatment Episode"}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={c.muted} />
                  </View>
                </Pressable>
              </View>
            </View>
          </ScrollView>

          {/* Web-matching Bottom Action Buttons - Guaranteed responsive without cutoff */}
          <View style={s.modalFooter}>
            <Pressable
              onPress={handleOpenTakePayment}
              disabled={submittingWithPayment || submittingWithoutPayment}
              style={[s.footerGreenButton, submittingWithPayment && s.buttonDisabled]}
            >
              {submittingWithPayment ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={s.footerButtonText} numberOfLines={1}>
                  Book with payment
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => handleBook(false)}
              disabled={submittingWithPayment || submittingWithoutPayment}
              style={[s.footerGreenButton, submittingWithoutPayment && s.buttonDisabled]}
            >
              {submittingWithoutPayment ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={s.footerButtonText} numberOfLines={1}>
                  Book without Payment
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Web-matching Patients Modal (Patient List + Add New Patient Tabs) */}
      <PatientsModal
        visible={patientSearchVisible}
        onClose={() => setPatientSearchVisible(false)}
        onSelect={handleSelectPatient}
      />

      {/* Charge Picker Sub-Modal */}
      <ChargePickerDialog
        visible={chargePickerVisible}
        charges={chargesList}
        loading={loadingCharges}
        selectedCharge={selectedCharge}
        onClose={() => setChargePickerVisible(false)}
        onSelect={(ch) => {
          setSelectedCharge(ch);
          setChargePickerVisible(false);
        }}
      />

      {/* Seen By Doctor Picker Sub-Modal */}
      <DoctorPickerDialog
        visible={seenByPickerVisible}
        doctors={activeDoctors}
        selectedDoctorId={seenByDoctorId}
        onClose={() => setSeenByPickerVisible(false)}
        onSelect={(doc) => {
          const docId = String(doc.id);
          setSeenByDoctorId(docId);
          setSeenByPickerVisible(false);
          const tpId = whoPay === "Third Party" ? Number(patient?.thirdPartyId || patient?.raw?.third_party_name_id || 0) : 0;
          const campId = Number(patient?.campId || patient?.raw?.campid || 0);
          setLoadingCharges(true);
          loadOpdChargeMasters(0, "", tpId, campId, docId)
            .then((items) => {
              if (items && items.length > 0) {
                const mapped: ChargeOption[] = items.map((item, idx) => ({
                  id: String(item.id ?? item.chargeId ?? `c-${idx}`),
                  name: String(item.name || item.chargeName || "Consultation Charge"),
                  amount: Number(item.amount ?? item.rate ?? item.charge_amount ?? 0),
                }));
                setChargesList(mapped);
                const defaultCharge =
                  mapped.find((c) => /appointment|consult/i.test(c.name)) || mapped[0];
                setSelectedCharge(defaultCharge);
              }
            })
            .catch(() => {})
            .finally(() => setLoadingCharges(false));
        }}
      />

      {/* Appointment Type Picker Sub-Modal */}
      <TypePickerDialog
        visible={typePickerVisible}
        selectedType={appointmentType}
        onClose={() => setTypePickerVisible(false)}
        onSelect={(t) => {
          setAppointmentType(t);
          setTypePickerVisible(false);
        }}
      />

      {/* Treatment Episode Picker Sub-Modal */}
      <EpisodePickerDialog
        visible={episodePickerVisible}
        episodes={treatmentEpisodesList}
        selectedEpisodeId={treatmentEpisodeId}
        onClose={() => setEpisodePickerVisible(false)}
        onSelect={(ep) => {
          setTreatmentEpisode(ep.treatmentEpisode);
          setTreatmentEpisodeId(ep.id);
          setEpisodePickerVisible(false);
        }}
      />

      {/* Take Payment Sub-Modal (1:1 Web #withPaymentBooking) */}
      <Modal
        visible={takePaymentVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTakePaymentVisible(false)}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setTakePaymentVisible(false)}
          />
          <View
            style={[
              s.modalCard,
              {
                width: isCompact ? "96%" : "92%",
                maxWidth: 500,
                height: isCompact ? Math.min(screenHeight * 0.88, 620) : 580,
              },
            ]}
          >
            <View style={s.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={s.modalTitle}>Take Payment</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: c.muted }} numberOfLines={1}>
                  {patient?.name} • {selectedCharge.name}
                </Text>
              </View>
              <Pressable onPress={() => setTakePaymentVisible(false)} style={s.closeButton}>
                <Ionicons name="close" size={20} color={c.muted} />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }} keyboardShouldPersistTaps="handled">
              {/* Row 1: Payment Type, Charge, OPD Registration Charge */}
              <View style={s.timeRow}>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Payment Type</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>OPD</Text>
                  </View>
                </View>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Charge</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>₹{baseChargeAmt}</Text>
                  </View>
                </View>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Reg. Charge</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>0</Text>
                  </View>
                </View>
              </View>

              {/* Row 2: Screening Charge, Balance To Pay, Credit Balance */}
              <View style={s.timeRow}>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Screening</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>0</Text>
                  </View>
                </View>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Balance To Pay</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={[s.inputDisabledText, { color: "#15803D", fontFamily: fonts.bold }]}>
                      ₹{computedBalanceToPay}
                    </Text>
                  </View>
                </View>
                <View style={s.timeCol}>
                  <Text style={s.fieldLabel}>Credit Balance</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText}>0</Text>
                  </View>
                </View>
              </View>

              {/* Payment Mode (1:1 Web #paymentPaymode) */}
              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>Payment Mode</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {(
                    [
                      { value: "Cash", label: "Cash" },
                      { value: "DCard", label: "DCard" },
                      { value: "UPI", label: "UPI Payment" },
                      { value: "Cheque", label: "Cheque" },
                      { value: "NEFT", label: "NEFT/RTGS" },
                      { value: "Hospital", label: "Hospital" },
                      { value: "prepayment", label: "Pre-Payment" },
                      { value: "Credit", label: "Credit" },
                      { value: "Other", label: "Other" },
                    ] as const
                  ).map((m) => {
                    const active = paymentMode === m.value;
                    return (
                      <Pressable
                        key={m.value}
                        onPress={() => {
                          setPaymentMode(m.value);
                          setPayNoteInput("");
                          if (m.value === "Credit") {
                            setPaymentReceivedInput("0");
                          } else {
                            setPaymentReceivedInput(String(computedBalanceToPay));
                          }
                        }}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: active ? c.primary : c.line,
                          backgroundColor: active ? c.primary : c.background,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: fonts.medium,
                            fontSize: 12,
                            color: active ? "#FFFFFF" : c.ink,
                          }}
                        >
                          {m.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Dynamic Mode-Specific Field (1:1 Web OPDAppointmentPaymentBooking.js lines 1380-1448) */}
              {(paymentMode === "DCard" ||
                paymentMode === "UPI" ||
                paymentMode === "Cheque" ||
                paymentMode === "NEFT" ||
                paymentMode === "prepayment" ||
                paymentMode === "Credit") && (
                <View style={{ gap: 4 }}>
                  <Text style={s.fieldLabel}>
                    {paymentMode === "DCard"
                      ? "Card Number *"
                      : paymentMode === "UPI" || paymentMode === "NEFT"
                      ? "Transaction Number *"
                      : paymentMode === "Cheque"
                      ? "Cheque Number *"
                      : "Paynote *"}
                  </Text>
                  <TextInput
                    style={[
                      s.inputBox,
                      {
                        paddingHorizontal: 10,
                        fontFamily: fonts.regular,
                        color: c.ink,
                        borderColor: payNoteInput.trim() ? c.primary : c.line,
                      },
                    ]}
                    value={payNoteInput}
                    onChangeText={setPayNoteInput}
                    placeholder={
                      paymentMode === "DCard"
                        ? "Card Number"
                        : paymentMode === "UPI" || paymentMode === "NEFT"
                        ? "Transaction Number"
                        : paymentMode === "Cheque"
                        ? "Cheque Number"
                        : "Paynote"
                    }
                    placeholderTextColor={c.muted}
                  />
                </View>
              )}

              {/* Discount Type & Discount Amount */}
              <View style={{ gap: 6 }}>
                <Text style={s.fieldLabel}>Discount Type</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(["None", "Rupees", "Percentage"] as const).map((dt) => {
                    const active = discountType === dt;
                    return (
                      <Pressable
                        key={dt}
                        onPress={() => {
                          setDiscountType(dt);
                          if (dt === "None") {
                            setDiscountInput("0");
                            setPaymentReceivedInput(String(baseChargeAmt));
                          }
                        }}
                        style={{
                          flex: 1,
                          height: 36,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: active ? c.primary : c.line,
                          backgroundColor: active ? c.soft : c.background,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: active ? fonts.semibold : fonts.medium,
                            fontSize: 12,
                            color: active ? c.primary : c.ink,
                          }}
                        >
                          {dt === "Rupees" ? "Rupees (₹)" : dt === "Percentage" ? "Percent (%)" : "None"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.fieldLabel}>
                    Discount {discountType === "Percentage" ? "(%)" : "(₹)"}
                  </Text>
                  <TextInput
                    style={[
                      s.inputBox,
                      discountType === "None" && s.inputBoxDisabled,
                      { paddingHorizontal: 10, fontFamily: fonts.regular, color: c.ink },
                    ]}
                    editable={discountType !== "None"}
                    keyboardType="decimal-pad"
                    value={discountInput}
                    onChangeText={(val) => {
                      setDiscountInput(val);
                      const num = Math.max(0, Number(val || 0));
                      const d =
                        discountType === "Percentage"
                          ? Math.min(baseChargeAmt, (baseChargeAmt * Math.min(100, num)) / 100)
                          : discountType === "Rupees"
                          ? Math.min(baseChargeAmt, num)
                          : 0;
                      setPaymentReceivedInput(String(Math.max(0, Number((baseChargeAmt - d).toFixed(2)))));
                    }}
                    placeholder="0"
                    placeholderTextColor={c.muted}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.fieldLabel}>Payment Received</Text>
                  <TextInput
                    style={[s.inputBox, { paddingHorizontal: 10, fontFamily: fonts.semibold, color: c.ink }]}
                    keyboardType="decimal-pad"
                    value={paymentReceivedInput}
                    onChangeText={setPaymentReceivedInput}
                    placeholder={String(computedBalanceToPay)}
                    placeholderTextColor={c.muted}
                  />
                </View>
              </View>

              {/* Referral Type & Referred By */}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.fieldLabel}>Referral Type</Text>
                  <TextInput
                    style={[s.inputBox, { paddingHorizontal: 10, fontFamily: fonts.regular, color: c.ink }]}
                    value={referralType}
                    onChangeText={setReferralType}
                    placeholder="Doctor"
                    placeholderTextColor={c.muted}
                  />
                </View>
                <View style={{ flex: 1.4, gap: 4 }}>
                  <Text style={s.fieldLabel}>Referred By</Text>
                  <TextInput
                    style={[s.inputBox, { paddingHorizontal: 10, fontFamily: fonts.regular, color: c.ink }]}
                    value={referredBy}
                    onChangeText={setReferredBy}
                    placeholder="Doctor name"
                    placeholderTextColor={c.muted}
                  />
                </View>
              </View>
            </ScrollView>

            {/* Bottom Actions matching Web: Accept Advance & Book Appointment (opens Record Payment) */}
            <View style={s.modalFooter}>
              <Pressable
                onPress={() =>
                  handleBook(true, {
                    paymentMode,
                    payNote: payNoteInput ? `${payNoteInput} (Advance)` : "Advance",
                    discountAmount: computedDiscountAmt,
                    discountType:
                      discountType === "Percentage"
                        ? "PERCENT"
                        : discountType === "Rupees"
                        ? "AMOUNT"
                        : "NONE",
                    discountValue: Number(discountInput || 0),
                  })
                }
                disabled={submittingWithPayment}
                style={[s.footerGreenButton, submittingWithPayment && s.buttonDisabled]}
              >
                <Text style={s.footerButtonText} numberOfLines={1}>
                  Accept Advance
                </Text>
              </Pressable>

              <Pressable
                onPress={handleProceedToRecordPayment}
                disabled={submittingWithPayment}
                style={[s.footerGreenButton, submittingWithPayment && s.buttonDisabled]}
              >
                <Text style={s.footerButtonText} numberOfLines={1}>
                  Book Appointment
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Record Payment Sub-Modal (1:1 Web #multiPaymodePaymentOPD) */}
      <Modal
        visible={recordPaymentVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setRecordPaymentVisible(false);
          setTakePaymentVisible(true);
        }}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setRecordPaymentVisible(false);
              setTakePaymentVisible(true);
            }}
          />
          <View
            style={[
              s.modalCard,
              {
                width: isCompact ? "96%" : "92%",
                maxWidth: 500,
                height: isCompact ? Math.min(screenHeight * 0.9, 640) : 600,
              },
            ]}
          >
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Record Payment</Text>
              <Pressable
                onPress={() => {
                  setRecordPaymentVisible(false);
                  setTakePaymentVisible(true);
                }}
                style={s.closeButton}
              >
                <Ionicons name="close" size={20} color={c.muted} />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
              {/* Amount */}
              <View style={{ gap: 4 }}>
                <Text style={s.fieldLabel}>Amount</Text>
                <View style={[s.inputBox, s.inputBoxDisabled]}>
                  <Text style={s.inputDisabledText}>
                    {(paymentMode === "Credit"
                      ? 0
                      : Math.max(0, Number.parseFloat(paymentReceivedInput || String(computedBalanceToPay)) || 0)
                    ).toFixed(2)}
                  </Text>
                </View>
              </View>

              {/* Discount */}
              <View style={{ gap: 4 }}>
                <Text style={s.fieldLabel}>Discount</Text>
                <View style={[s.inputBox, s.inputBoxDisabled]}>
                  <Text style={s.inputDisabledText}>{discountInput || "0"}</Text>
                </View>
              </View>

              {/* Credit Amount */}
              <View style={{ gap: 4 }}>
                <Text style={s.fieldLabel}>Credit Amount</Text>
                <View style={[s.inputBox, s.inputBoxDisabled]}>
                  <Text style={s.inputDisabledText}>0</Text>
                </View>
              </View>

              {/* Discount Type */}
              <View style={{ gap: 4 }}>
                <Text style={s.fieldLabel}>Discount Type</Text>
                <View style={[s.inputBox, s.inputBoxDisabled]}>
                  <Text style={s.inputDisabledText}>
                    {discountType === "Percentage"
                      ? "Percent"
                      : discountType === "Rupees"
                      ? "Amount"
                      : "Select Discount Type"}
                  </Text>
                </View>
              </View>

              {/* Payment Mode + Add Another Paymode button */}
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text style={s.fieldLabel}>Payment Mode</Text>
                  <View style={[s.inputBox, s.inputBoxDisabled]}>
                    <Text style={s.inputDisabledText} numberOfLines={1}>{paymentMode}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => setShowAddPaymode((v) => !v)}
                  style={{
                    flexShrink: 0,
                    height: 40,
                    paddingHorizontal: 14,
                    borderRadius: 8,
                    backgroundColor: "#15803D",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: "#FFFFFF" }} numberOfLines={1}>
                    Add Another Paymode
                  </Text>
                </Pressable>
              </View>

              {/* Collapsible Part Payment Form (1:1 Web #otherPArtPayMode) */}
              {showAddPaymode && (
                <View
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: c.line,
                    backgroundColor: c.soft,
                    gap: 10,
                  }}
                >
                  <View style={{ gap: 4 }}>
                    <Text style={s.fieldLabel}>Part Payment Mode</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {["Cash", "DCard", "Cheque", "UPI", "NEFT", "Hospital", "prepayment", "Credit"].map((pm) => {
                        const active = partPaymode === pm;
                        return (
                          <Pressable
                            key={pm}
                            onPress={() => setPartPaymode(pm)}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: active ? c.primary : c.line,
                              backgroundColor: active ? c.primary : c.background,
                            }}
                          >
                            <Text
                              style={{
                                fontFamily: fonts.medium,
                                fontSize: 11,
                                color: active ? "#FFFFFF" : c.ink,
                              }}
                            >
                              {pm === "UPI" ? "UPI Payment" : pm === "NEFT" ? "NEFT/RTGS" : pm === "prepayment" ? "Pre-Payment" : pm}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={{ gap: 4 }}>
                    <Text style={s.fieldLabel}>Part Payment Note</Text>
                    <TextInput
                      style={[s.inputBox, { paddingHorizontal: 10, fontFamily: fonts.regular, color: c.ink, backgroundColor: c.background }]}
                      value={partPaymentNote}
                      onChangeText={setPartPaymentNote}
                      placeholder="Note / Transaction No. / Cheque No."
                      placeholderTextColor={c.muted}
                    />
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={s.fieldLabel}>Part Payment Amount</Text>
                      <TextInput
                        style={[s.inputBox, { paddingHorizontal: 10, fontFamily: fonts.regular, color: c.ink, backgroundColor: c.background }]}
                        keyboardType="decimal-pad"
                        value={partPaymentAmt}
                        onChangeText={setPartPaymentAmt}
                        placeholder="0.00"
                        placeholderTextColor={c.muted}
                      />
                    </View>
                    <Pressable
                      onPress={handleAddPartPayment}
                      style={{
                        flexShrink: 0,
                        height: 40,
                        paddingHorizontal: 14,
                        borderRadius: 8,
                        backgroundColor: "#15803D",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                      }}
                    >
                      <Ionicons name="add" size={18} color="#FFFFFF" />
                      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: "#FFFFFF" }}>Add</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Payment Breakdown Table (1:1 Web multiPartPayment table) */}
              <View
                style={{
                  borderWidth: 1,
                  borderColor: c.line,
                  borderRadius: 8,
                  overflow: "hidden",
                  marginTop: 4,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    backgroundColor: c.soft,
                    borderBottomWidth: 1,
                    borderBottomColor: c.line,
                    gap: 6,
                  }}
                >
                  <Text style={{ width: 22, fontFamily: fonts.bold, fontSize: 11, color: c.ink }} numberOfLines={1}>Sr</Text>
                  <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 11, color: c.ink }} numberOfLines={1}>Mode</Text>
                  <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 11, color: c.ink }} numberOfLines={1}>Note</Text>
                  <Text style={{ width: 88, fontFamily: fonts.bold, fontSize: 11, color: c.ink }} numberOfLines={1}>Amount</Text>
                  <View style={{ width: 26, alignItems: "center" }}>
                    <Ionicons name="trash-outline" size={14} color={c.ink} />
                  </View>
                </View>

                {multiPartPayment.map((item, idx) => (
                  <View
                    key={item.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderBottomWidth: idx < multiPartPayment.length - 1 ? StyleSheet.hairlineWidth : 0,
                      borderBottomColor: c.line,
                      gap: 6,
                    }}
                  >
                    <Text style={{ width: 22, fontFamily: fonts.regular, fontSize: 12, color: c.ink }}>
                      {idx + 1}
                    </Text>
                    <Text style={{ flex: 1, fontFamily: fonts.medium, fontSize: 12, color: c.ink }} numberOfLines={1}>
                      {item.paymode}
                    </Text>
                    <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 12, color: c.muted }} numberOfLines={1}>
                      {item.defPayNote || "-"}
                    </Text>
                    <TextInput
                      style={{
                        width: 88,
                        height: 38,
                        borderWidth: 1,
                        borderColor: c.line,
                        borderRadius: 6,
                        paddingHorizontal: 8,
                        paddingVertical: 0,
                        textAlignVertical: "center",
                        includeFontPadding: false,
                        fontFamily: fonts.medium,
                        fontSize: 13,
                        color: c.ink,
                        backgroundColor: c.background,
                      }}
                      keyboardType="decimal-pad"
                      value={item.payamount}
                      onChangeText={(v) => handleUpdatePartPayamount(item.id, v)}
                    />
                    <Pressable
                      onPress={() => handleDeletePartPayment(idx)}
                      style={{ width: 26, alignItems: "center", justifyContent: "center" }}
                    >
                      <Ionicons name="trash-outline" size={16} color="#DC2626" />
                    </Pressable>
                  </View>
                ))}
              </View>
            </ScrollView>

            <View style={s.modalFooter}>
              <Pressable
                onPress={() => {
                  if (multiPartPayment.length === 0) {
                    showInsideModalAlert("Paymode Required", "Please add at least one payment mode.");
                    return;
                  }
                  const partPaymentsPayload = multiPartPayment.map((p) => ({
                    paymentType: p.paymode,
                    amount: Number.parseFloat(p.payamount || "0") || 0,
                    payNote: p.defPayNote || "",
                    chequeno: p.paymode === "Cheque" ? p.defPayNote || "" : "",
                  }));
                  handleBook(true, {
                    paymentMode: multiPartPayment[0].paymode,
                    payNote: multiPartPayment[0].defPayNote || "",
                    discountAmount: computedDiscountAmt,
                    discountType:
                      discountType === "Percentage"
                        ? "PERCENT"
                        : discountType === "Rupees"
                        ? "AMOUNT"
                        : "NONE",
                    discountValue: Number(discountInput || 0),
                    partPayments: partPaymentsPayload,
                  });
                }}
                disabled={submittingWithPayment}
                style={[s.footerGreenButton, submittingWithPayment && s.buttonDisabled]}
              >
                {submittingWithPayment ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={s.footerButtonText} numberOfLines={1}>
                    Accept Payment
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Modal>
  );
}

// -------------------------------------------------------------
// Patients Modal: 100% Web Replica with [Patient List] & [Add New Patient]
// -------------------------------------------------------------

function PatientsModal({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (p: OpdPatientInfo) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isCompact = screenWidth < 680;

  const [activeTab, setActiveTab] = useState<"list" | "add">("list");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OpdPatientInfo[]>([]);
  const [loading, setLoading] = useState(false);

  // Load patients function
  const loadPatients = async (searchTerm: string) => {
    setLoading(true);
    try {
      const res = await searchOpdPatients(searchTerm);
      setResults(res);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  // Initial load when modal opens
  useEffect(() => {
    if (visible && activeTab === "list") {
      loadPatients("");
    }
  }, [visible, activeTab]);

  // Live search when typing 3+ characters
  useEffect(() => {
    if (query.trim().length >= 3) {
      let active = true;
      const timer = setTimeout(async () => {
        setLoading(true);
        try {
          const res = await searchOpdPatients(query.trim());
          if (active) setResults(res);
        } catch {
          if (active) setResults([]);
        } finally {
          if (active) setLoading(false);
        }
      }, 350);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    } else if (query.trim().length === 0 && visible) {
      loadPatients("");
    }
  }, [query, visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={s.subModalOverlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[
            s.patientsModalCard,
            isCompact ? s.patientsModalCardCompact : s.patientsModalCardWide,
            { height: isCompact ? Math.min(screenHeight * 0.9, 650) : 620 },
          ]}
        >
          {/* Header */}
          <View style={s.subModalHeader}>
            <Text style={s.subModalTitle}>Patients</Text>
            <Pressable onPress={onClose} style={s.closeButton} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          {/* Web-matching Navigation Tabs: [Patient List] & [Add New Patient] */}
          <View style={s.patientsTabBar}>
            <Pressable
              onPress={() => setActiveTab("list")}
              style={[s.patientNavTab, activeTab === "list" && s.patientNavTabActive]}
            >
              <Text
                style={[s.patientNavTabText, activeTab === "list" && s.patientNavTabTextActive]}
              >
                Patient List
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("add")}
              style={[s.patientNavTab, activeTab === "add" && s.patientNavTabActive]}
            >
              <Text
                style={[s.patientNavTabText, activeTab === "add" && s.patientNavTabTextActive]}
              >
                Add New Patient
              </Text>
            </Pressable>
          </View>

          {/* Tab 1: Patient List */}
          {activeTab === "list" ? (
            <View style={{ flex: 1 }}>
              {/* Search Patient Row matching Web */}
              <View style={s.searchBarContainer}>
                <TextInput
                  style={s.searchTextInput}
                  placeholder="Enter Patient Name , Mobile No , ABHA No"
                  placeholderTextColor={c.muted}
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={() => loadPatients(query)}
                  returnKeyType="search"
                />
                <Pressable
                  onPress={() => loadPatients(query)}
                  style={s.searchActionButton}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="search" size={18} color="#FFFFFF" />
                  )}
                </Pressable>
                <Pressable
                  onPress={() => {
                    setQuery("");
                    loadPatients("");
                  }}
                  style={s.refreshActionButton}
                >
                  <Ionicons name="refresh" size={18} color="#FFFFFF" />
                </Pressable>
              </View>

              {/* Patient List Results */}
              <FlatList
                data={results}
                keyExtractor={(item) => String(item.patientId || item.uhid)}
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingVertical: 4 }}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => onSelect(item)}
                    style={({ pressed }) => [s.patientResultItem, pressed && s.itemPressed]}
                  >
                    <View style={s.patientAvatar}>
                      <Ionicons name="person" size={16} color={c.primary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 4 }}>
                        <Text style={[s.patientResultName, { flexShrink: 1 }]} numberOfLines={2}>
                          {item.name}
                        </Text>
                        {item.uhid ? (
                          <View style={s.uhidBadge}>
                            <Text style={s.uhidBadgeText}>{item.uhid}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={s.patientResultMeta} numberOfLines={1}>
                        {item.gender} | {item.age} {item.contactNumber ? `| Mobile: ${item.contactNumber}` : ""}
                      </Text>
                    </View>
                    <View style={[s.selectPill, { flexShrink: 0 }]}>
                      <Text style={s.selectPillText}>Select</Text>
                      <Ionicons name="chevron-forward" size={14} color={c.primary} />
                    </View>
                  </Pressable>
                )}
                ListEmptyComponent={
                  !loading ? (
                    <View style={s.emptyList}>
                      <Text style={s.emptyListText}>
                        {query.trim()
                          ? `No patients found matching "${query}"`
                          : "No patients available. Try searching above."}
                      </Text>
                    </View>
                  ) : undefined
                }
              />
            </View>
          ) : (
            /* Tab 2: Add New Patient (Full Registration Form) */
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 12, paddingBottom: 30 }}
              keyboardShouldPersistTaps="handled"
            >
              <PatientRegistration
                workflowLabel="OPD booking"
                onCancel={() => setActiveTab("list")}
                onLookup={() => {}}
                onSelected={(rec) => {
                  const normalized = normalizeOpdPatient(rec);
                  onSelect(normalized);
                }}
              />
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// -------------------------------------------------------------
// Other Sub-Pickers: Charge, Doctor, Type, Episode
// -------------------------------------------------------------

function ChargePickerDialog({
  visible,
  charges,
  loading,
  selectedCharge,
  onClose,
  onSelect,
}: {
  visible: boolean;
  charges: ChargeOption[];
  loading: boolean;
  selectedCharge?: ChargeOption;
  onClose: () => void;
  onSelect: (c: ChargeOption) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);
  const [filter, setFilter] = useState("");

  const filtered = useMemo(() => {
    if (!filter.trim()) return charges;
    const q = filter.toLowerCase().trim();
    return charges.filter((ch) => ch.name.toLowerCase().includes(q));
  }, [charges, filter]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.subModalOverlay}>
        <View style={s.subModalCard}>
          <View style={s.subModalHeader}>
            <Text style={s.subModalTitle}>Select Charge</Text>
            <Pressable onPress={onClose} style={s.closeButton} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          <View style={s.searchBarContainer}>
            <TextInput
              style={s.searchTextInput}
              placeholder="Search charges..."
              placeholderTextColor={c.muted}
              value={filter}
              onChangeText={setFilter}
            />
          </View>

          {loading ? (
            <ActivityIndicator style={{ padding: 24 }} size="small" color={c.primary} />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => String(item.id)}
              style={{ maxHeight: 340 }}
              renderItem={({ item }) => {
                const isSelected = selectedCharge?.id === item.id;
                return (
                  <Pressable
                    onPress={() => onSelect(item)}
                    style={[s.pickerItem, isSelected && s.pickerItemSelected]}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={[s.pickerItemText, isSelected && s.pickerItemTextSelected]}>
                        {item.name}
                      </Text>
                    </View>
                    <Text style={[s.chargeAmountBadge, isSelected && s.chargeAmountBadgeSelected]}>
                      ₹{item.amount}
                    </Text>
                    {isSelected && <Ionicons name="checkmark" size={16} color={c.primary} style={{ marginLeft: 8 }} />}
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function DoctorPickerDialog({
  visible,
  doctors,
  selectedDoctorId,
  onClose,
  onSelect,
}: {
  visible: boolean;
  doctors: OpdDoctorOption[];
  selectedDoctorId: string;
  onClose: () => void;
  onSelect: (doc: OpdDoctorOption) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);
  const [filter, setFilter] = useState("");

  const filtered = useMemo(() => {
    if (!filter.trim()) return doctors;
    const q = filter.toLowerCase().trim();
    return doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.specialization && d.specialization.toLowerCase().includes(q)),
    );
  }, [doctors, filter]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.subModalOverlay}>
        <View style={s.subModalCard}>
          <View style={s.subModalHeader}>
            <Text style={s.subModalTitle}>Select Seen By Practitioner</Text>
            <Pressable onPress={onClose} style={s.closeButton} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          <View style={s.searchBarContainer}>
            <TextInput
              style={s.searchTextInput}
              placeholder="Search doctors..."
              placeholderTextColor={c.muted}
              value={filter}
              onChangeText={setFilter}
            />
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            style={{ maxHeight: 340 }}
            renderItem={({ item }) => {
              const isSelected = String(item.id) === String(selectedDoctorId);
              return (
                <Pressable
                  onPress={() => onSelect(item)}
                  style={[s.pickerItem, isSelected && s.pickerItemSelected]}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[s.pickerItemText, isSelected && s.pickerItemTextSelected]}>
                      {item.name}
                    </Text>
                    {item.specialization ? (
                      <Text style={s.pickerItemSubText}>{item.specialization}</Text>
                    ) : null}
                  </View>
                  {isSelected && <Ionicons name="checkmark" size={16} color={c.primary} />}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

function TypePickerDialog({
  visible,
  selectedType,
  onClose,
  onSelect,
}: {
  visible: boolean;
  selectedType: string;
  onClose: () => void;
  onSelect: (t: string) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.subModalOverlay}>
        <View style={s.subModalCard}>
          <View style={s.subModalHeader}>
            <Text style={s.subModalTitle}>Select Appointment Type</Text>
            <Pressable onPress={onClose} style={s.closeButton} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          <View style={{ paddingVertical: 8 }}>
            {APPOINTMENT_TYPES.map((type) => {
              const isSelected = selectedType === type;
              return (
                <Pressable
                  key={type}
                  onPress={() => onSelect(type)}
                  style={[s.pickerItem, isSelected && s.pickerItemSelected]}
                >
                  <Text style={[s.pickerItemText, isSelected && s.pickerItemTextSelected]}>
                    {type}
                  </Text>
                  {isSelected && <Ionicons name="checkmark" size={16} color={c.primary} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function EpisodePickerDialog({
  visible,
  episodes,
  selectedEpisodeId,
  onClose,
  onSelect,
}: {
  visible: boolean;
  episodes: { id: number; treatmentEpisode: string }[];
  selectedEpisodeId: number | string;
  onClose: () => void;
  onSelect: (ep: { id: number; treatmentEpisode: string }) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createModalStyles(c, isDark, theme), [c, isDark, theme]);

  const items = useMemo(() => {
    return [
      { id: 0, treatmentEpisode: "None / General Consultation" },
      ...episodes,
    ];
  }, [episodes]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.subModalOverlay}>
        <View style={s.subModalCard}>
          <View style={s.subModalHeader}>
            <Text style={s.subModalTitle}>Select Treatment Episode</Text>
            <Pressable onPress={onClose} style={s.closeButton} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            style={{ maxHeight: 300 }}
            renderItem={({ item }) => {
              const isSelected = String(item.id) === String(selectedEpisodeId);
              return (
                <Pressable
                  onPress={() => onSelect(item)}
                  style={[s.pickerItem, isSelected && s.pickerItemSelected]}
                >
                  <Text style={[s.pickerItemText, isSelected && s.pickerItemTextSelected]}>
                    {item.treatmentEpisode}
                  </Text>
                  {isSelected && <Ionicons name="checkmark" size={16} color={c.primary} />}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

// -------------------------------------------------------------
// Time Helpers
// -------------------------------------------------------------

function addMinutesToTime(timeStr: string, mins: number): string {
  try {
    const [h, m] = timeStr.split(":").map(Number);
    const total = (h || 0) * 60 + (m || 0) + mins;
    const newH = Math.floor(total / 60) % 24;
    const newM = total % 60;
    return `${String(newH).padStart(2, "0")}:${String(newM).padStart(2, "0")}`;
  } catch {
    return timeStr;
  }
}

function calculateDuration(start: string, end: string): string {
  try {
    const [h1, m1] = start.split(":").map(Number);
    const [h2, m2] = end.split(":").map(Number);
    const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff > 0) {
      const hh = String(Math.floor(diff / 60)).padStart(2, "0");
      const mm = String(diff % 60).padStart(2, "0");
      return `${hh}:${mm}`;
    }
  } catch {}
  return "00:10";
}

// -------------------------------------------------------------
// Component Styles matching App Theme & Web Reference
// -------------------------------------------------------------

function createModalStyles(c: typeof ThemeColors, isDark: boolean, _theme: AppThemeName) {
  const radiusSm = 6;
  const radiusMd = 8;
  const radiusLg = 14;

  const surfaceBg = isDark ? "#1E293B" : "#FFFFFF";
  const surfaceAltBg = isDark ? "#0F172A" : c.soft;

  return StyleSheet.create({
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.6)",
      justifyContent: "center",
      alignItems: "center",
      padding: 12,
    },
    modalCard: {
      backgroundColor: surfaceBg,
      borderRadius: radiusLg,
      borderWidth: 1,
      borderColor: c.line,
      overflow: "hidden",
      display: "flex",
      flexDirection: "column",
      ...Platform.select({
        ios: {
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.22,
          shadowRadius: 16,
        },
        android: { elevation: 10 },
        default: {},
      }),
    },
    modalCardWide: {
      width: "92%",
      maxWidth: 720,
    },
    modalCardCompact: {
      width: "98%",
      maxWidth: 480,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      backgroundColor: surfaceAltBg,
    },
    modalTitle: {
      fontSize: 15,
      fontFamily: fonts.semibold,
      color: c.ink,
      flex: 1,
      marginRight: 8,
    },
    closeButton: {
      padding: 4,
      borderRadius: radiusSm,
    },
    modalScrollView: {
      flex: 1,
    },
    modalScrollContent: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 24,
    },
    tabBarContainer: {
      flexDirection: "row",
      marginBottom: 14,
    },
    activeTabBadge: {
      backgroundColor: c.primary,
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: radiusSm,
    },
    activeTabBadgeText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 13,
    },
    formContainer: {
      gap: 12,
    },
    formFieldCol: {
      width: "100%",
    },
    timeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      width: "100%",
    },
    timeCol: {
      flex: 1,
    },
    fieldLabel: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.ink,
      marginBottom: 5,
    },
    requiredStar: {
      color: c.error,
      fontWeight: "700",
    },
    inputBox: {
      minHeight: 38,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radiusSm,
      backgroundColor: isDark ? surfaceAltBg : "#FFFFFF",
      paddingHorizontal: 10,
      justifyContent: "center",
    },
    inputBoxSelected: {
      borderColor: c.primary,
    },
    inputBoxDisabled: {
      backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#F3F4F6",
      borderColor: c.line,
    },
    inputBoxInner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    inputText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
      flex: 1,
    },
    inputDisabledText: {
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.muted,
      textAlign: "center",
    },
    inputPlaceholder: {
      color: c.muted,
    },
    checkboxRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 4,
    },
    checkboxBox: {
      width: 18,
      height: 18,
      borderRadius: 3,
      borderWidth: 1.5,
      borderColor: c.muted,
      backgroundColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxBoxChecked: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    checkboxLabel: {
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    radioRow: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 36,
    },
    radioOption: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    radioOuter: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: c.muted,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOuterActive: {
      borderColor: c.primary,
    },
    radioInner: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.primary,
    },
    radioText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
    },
    modalFooter: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: c.line,
      backgroundColor: surfaceAltBg,
    },
    footerGreenButton: {
      flex: 1,
      backgroundColor: "#059669",
      paddingVertical: 10,
      paddingHorizontal: 6,
      borderRadius: radiusSm,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 40,
    },
    buttonDisabled: {
      opacity: 0.6,
    },
    footerButtonText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 12.5,
      textAlign: "center",
    },

    // Patients Modal Specific Styles
    patientsModalCard: {
      backgroundColor: surfaceBg,
      borderRadius: radiusLg,
      borderWidth: 1,
      borderColor: c.line,
      overflow: "hidden",
      display: "flex",
      flexDirection: "column",
      ...Platform.select({
        ios: {
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.22,
          shadowRadius: 16,
        },
        android: { elevation: 10 },
        default: {},
      }),
    },
    patientsModalCardWide: {
      width: "92%",
      maxWidth: 760,
    },
    patientsModalCardCompact: {
      width: "98%",
      maxWidth: 520,
    },
    patientsTabBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      backgroundColor: isDark ? "rgba(255,255,255,0.02)" : "#FAFAFA",
    },
    patientNavTab: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: radiusSm,
      backgroundColor: isDark ? surfaceAltBg : "#E5E7EB",
    },
    patientNavTabActive: {
      backgroundColor: c.primary,
    },
    patientNavTabText: {
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    patientNavTabTextActive: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
    },
    refreshActionButton: {
      backgroundColor: "#059669",
      width: 38,
      height: 38,
      borderRadius: radiusSm,
      alignItems: "center",
      justifyContent: "center",
    },
    uhidBadge: {
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#EFF6FF",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    uhidBadgeText: {
      fontSize: 11,
      fontFamily: fonts.semibold,
      color: c.primary,
    },
    selectPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radiusSm,
      backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#EFF6FF",
      borderWidth: 1,
      borderColor: isDark ? "transparent" : "#DBEAFE",
    },
    selectPillText: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.primary,
    },

    // Sub-modal shared styles
    subModalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.6)",
      justifyContent: "center",
      alignItems: "center",
      padding: 12,
    },
    subModalCard: {
      width: "100%",
      maxWidth: 480,
      backgroundColor: surfaceBg,
      borderRadius: radiusMd,
      borderWidth: 1,
      borderColor: c.line,
      overflow: "hidden",
    },
    subModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      backgroundColor: surfaceAltBg,
    },
    subModalTitle: {
      fontSize: 15,
      fontFamily: fonts.semibold,
      color: c.ink,
    },
    searchBarContainer: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      gap: 8,
    },
    searchTextInput: {
      flex: 1,
      height: 38,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radiusSm,
      paddingHorizontal: 10,
      fontSize: 13,
      color: c.ink,
      backgroundColor: isDark ? surfaceAltBg : "#FFFFFF",
    },
    searchActionButton: {
      backgroundColor: "#059669",
      width: 38,
      height: 38,
      borderRadius: radiusSm,
      alignItems: "center",
      justifyContent: "center",
    },
    patientResultItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
      gap: 10,
    },
    itemPressed: {
      backgroundColor: isDark ? "rgba(255,255,255,0.05)" : "#F3F4F6",
    },
    patientAvatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#EFF6FF",
      alignItems: "center",
      justifyContent: "center",
    },
    patientResultName: {
      fontSize: 13.5,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    patientResultMeta: {
      fontSize: 11.5,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 2,
    },
    emptyList: {
      padding: 24,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyListText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.muted,
    },
    pickerItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
    },
    pickerItemSelected: {
      backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#F0FDF4",
    },
    pickerItemText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
    },
    pickerItemTextSelected: {
      fontFamily: fonts.semibold,
      color: "#059669",
    },
    pickerItemSubText: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 2,
    },
    chargeAmountBadge: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.muted,
      backgroundColor: isDark ? surfaceAltBg : "#F3F4F6",
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radiusSm,
    },
    chargeAmountBadgeSelected: {
      color: "#059669",
      backgroundColor: isDark ? "rgba(5, 150, 105, 0.15)" : "#D1FAE5",
    },
  });
}
